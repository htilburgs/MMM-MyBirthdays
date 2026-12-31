"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const os=require("node:os");
const C=require("../lib/birthdays.js");
const {parseVCards,contactEvents,mergeContacts}=require("../lib/vcard.js");
const {readCredentials,validateICloudConfig,safeAppleURL,ICloudDAV,MAX_BYTES}=require("../lib/icloud.js");
const {parseXML}=require("../lib/dav-xml.js");
const {validateConfig,FeedManager}=require("../lib/feeds.js");

const card=(...lines)=>["BEGIN:VCARD","VERSION:3.0",...lines,"END:VCARD"].join("\r\n");
const today=C.parseDate("2026-12-31");
const original=card("FN:Alex Example","N:Example;Alex;;;","UID:abc","BDAY:2014-09-16","EMAIL:secret@example.invalid","TEL:12345")+
    "\r\n"+card("FN:Sam Example","N:Example;Sam;;;","UID:def","BDAY;X-APPLE-OMIT-YEAR=1604:1604-09-06");
const records=()=>parseVCards(original);

test("vCards retain only name birthday and hashed identifier; Apple omitted year is null",()=>{
    const [alex,sam]=records();
    assert.equal(alex.birthYear,2014);
    assert.equal(alex.givenName,"Alex");
    assert.equal(sam.birthYear,null);
    assert.equal(JSON.stringify([alex,sam]).includes("secret@example.invalid"),false);
    assert.equal(JSON.stringify([alex,sam]).includes("12345"),false);
    assert.equal(alex.series.startsWith("contacts-"),true);
});
test("date variants, yearless birthdays, leap dates and malformed dates",()=>{
    const feed=[
        card("FN:One","BDAY;VALUE=date:--09-06"),
        card("FN:Two","BDAY:--0906"),
        card("FN:Three","item1.BDAY:00000906"),
        card("FN:Four","BDAY:1604-09-06"),
        card("FN:Five","BDAY:20140916"),
        card("FN:Six","BDAY:2014-09-16T00:00:00Z"),
        card("FN:Leap","BDAY:--02-29"),
        card("FN:Impossible","BDAY:2014-02-29")
    ].join("\r\n");
    assert.deepEqual(parseVCards(feed).map(r=>[r.fullName,r.birthYear]),[
        ["One",null],["Two",null],["Three",null],["Four",null],["Five",2014],["Six",2014],["Leap",null]
    ]);
});
test("folded Unicode, escaped names and N fallback work; conflicting years stay unknown",()=>{
    const feed=[card("FN:Él"," ise\\, Jr.","BDAY:1990-01-01"),card("N:van Dijk;Jan;;;","BDAY:20000102"),
        card("FN:Conflict","BDAY:1980-01-02","BDAY:1981-01-02"),card("FN:Invalid","BDAY:1980-01-02","BDAY:1980-01-03")].join("\r\n");
    assert.deepEqual(parseVCards(feed).map(r=>[r.fullName,r.birthYear]),[["Élise, Jr.",1990],["Jan van Dijk",2000],["Conflict",null]]);
});
test("contacts generate correct next birthdays, actual age and unknown age",()=>{
    const result=C.upcoming(contactEvents(records(),today,366,{nameFormat:"given"}),today);
    assert.deepEqual(result.map(r=>[r.record.name,C.iso(r.next),r.upcomingAge]),[["Sam","2027-09-06",null],["Alex","2027-09-16",13]]);
    assert.equal(result[1].currentAge,12);
});
test("leap day policies apply when a contacts birthday does not exist in current year",()=>{
    const leap=parseVCards(card("FN:Leap","BDAY:2000-02-29"));
    assert.deepEqual(contactEvents(leap,C.parseDate("2027-02-27"),3,{leapDayPolicy:"feb28"}).map(r=>r.date),["2027-02-28"]);
    assert.deepEqual(contactEvents(leap,C.parseDate("2027-02-27"),3,{leapDayPolicy:"mar1"}).map(r=>r.date),["2027-03-01"]);
    assert.deepEqual(contactEvents(leap,C.parseDate("2027-02-27"),3,{leapDayPolicy:"calendar"}),[]);
});
test("contact data wins even with missing year; unrelated iCal birthdays remain; aliases hidden",()=>{
    const contact=contactEvents(records(),today,366,{nameFormat:"full"});
    const ical=[{name:"Alex",date:"2027-09-16",birthYear:2023,series:"ical-a"},{name:"Sam",date:"2027-09-06",birthYear:2011,series:"ical-b"},{name:"Other",date:"2027-10-01",birthYear:1990,series:"ical-c"}];
    const merged=mergeContacts(ical,contact);
    const rows=C.upcoming(merged,today);
    assert.deepEqual(rows.map(r=>[r.record.name,r.upcomingAge]),[["Sam Example",null],["Alex Example",13],["Other",37]]);
    assert.equal(JSON.stringify(merged).includes("aliases"),false);
});
test("ambiguous first names are not used to suppress distinct calendar events",()=>{
    const contacts=contactEvents(parseVCards(card("FN:Alex A","N:A;Alex;;;","UID:x","BDAY:1990-01-01")+"\r\n"+card("FN:Alex B","N:B;Alex;;;","UID:y","BDAY:1992-01-01")),today,365,{});
    const result=mergeContacts([{name:"Alex",date:"2027-01-01",birthYear:null}],contacts);
    assert.equal(result.length,3);
});
test("credentials require private regular file and reject embedding in config",t=>{
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),"mmm-icloud-"));
    t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
    const file=path.join(dir,"icloud.json");
    fs.writeFileSync(file,JSON.stringify({username:"mock@example.invalid",appSpecificPassword:"mock-token"}),{mode:0o600});
    assert.deepEqual(readCredentials(file),{username:"mock@example.invalid",password:"mock-token"});
    fs.chmodSync(file,0o644);
    assert.throws(()=>readCredentials(file),/UNSAFE_CREDENTIALS_FILE/);
    const link=path.join(dir,"link.json");fs.symlinkSync(file,link);
    assert.throws(()=>readCredentials(link),/CONTACTS_CREDENTIALS_UNAVAILABLE/);
    assert.throws(()=>validateICloudConfig({enabled:true,password:"secret"}),/CONTACTS_USE_PRIVATE_CREDENTIALS/);
    assert.throws(()=>validateICloudConfig({enabled:true,credentialsFile:"relative.json"}),/INVALID_CREDENTIALS_PATH/);
    assert.equal(validateICloudConfig({enabled:true}).enabled,true);
});
test("reject non-Apple, insecure, credentials, alternate ports and lookalike domains",()=>{
    for(const url of ["https://evil.invalid","http://contacts.icloud.com","https://contacts.icloud.com.evil.invalid","https://user@contacts.icloud.com","https://contacts.icloud.com:444","https://p03-contacts.icloud.com.evil.invalid"]){
        assert.throws(()=>safeAppleURL(url),/DAV_UNSAFE_URL/);
    }
    assert.equal(safeAppleURL("https://p03-contacts.icloud.com:443/principal/").hostname,"p03-contacts.icloud.com");
    assert.equal(safeAppleURL("/home/","https://contacts.icloud.com/start").pathname,"/home/");
});
const xml=(inside)=>`<?xml version="1.0"?><d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:carddav">${inside}</d:multistatus>`;
const resp=(href,properties,status="200 OK")=>`<d:response><d:href>${href}</d:href><d:propstat><d:prop>${properties}</d:prop><d:status>HTTP/1.1 ${status}</d:status></d:propstat></d:response>`;
const ok=inside=>new Response(xml(inside),{status:207,headers:{"Content-Type":"application/xml"}});
const mockCredentials={username:"mock@example.invalid",password:"test-token"};
test("CardDAV full read-only discovery follows only Apple HTTPS redirect, obtains BDAY and FN",async()=>{
    const calls=[];
    const mock=async(url,options)=>{
        const u=new URL(url); calls.push({url,method:options.method,depth:options.headers.Depth,body:options.body,auth:options.headers.Authorization});
        if(u.pathname==="/.well-known/carddav")return new Response(null,{status:301,headers:{location:"https://p03-contacts.icloud.com/principal/"}});
        if(u.pathname==="/principal/"&&options.method==="PROPFIND"){
            return ok(resp("/principal/","<d:current-user-principal><d:href>/principal/</d:href></d:current-user-principal><c:addressbook-home-set><d:href>/home/</d:href></c:addressbook-home-set>"));
        }
        if(u.pathname==="/home/")return ok(resp("/home/","<d:resourcetype><d:collection/></d:resourcetype>")+resp("/home/card/","<d:resourcetype><d:collection/><c:addressbook/></d:resourcetype><d:displayname>Contacts</d:displayname>"));
        if(u.pathname==="/home/card/"&&options.method==="REPORT")return ok(resp("/home/card/a.vcf","<c:address-data><![CDATA["+original+"]]></c:address-data>"));
        throw Error("Unexpected request");
    };
    const results=await new ICloudDAV(mockCredentials,mock).readContacts({addressBooks:[]});
    assert.equal(results.length,2);
    assert.equal(results[0].birthYear,2014);
    assert.equal(results[1].birthYear,null);
    assert.equal(calls.length,4);
    assert.ok(calls.every(c=>["REPORT","PROPFIND"].includes(c.method)));
    assert.ok(calls.every(c=>c.auth==="Basic "+Buffer.from("mock@example.invalid:test-token").toString("base64")));
    assert.match(calls[3].body,/name="BDAY"/);
    assert.match(calls[3].body,/name="FN"/);
    assert.doesNotMatch(calls[3].body,/EMAIL|TEL|PHOTO/);
});
test("principal href discovery and XML namespaces support default/mixed prefixes and escaped vCards",async()=>{
    const mock=async(url,options)=>{
        const p=new URL(url).pathname;
        if(p==="/.well-known/carddav")return ok(resp("/","<d:current-user-principal><d:href>/principal</d:href></d:current-user-principal>"));
        if(p==="/principal")return ok(resp(p,"<c:addressbook-home-set><d:href>/home/</d:href></c:addressbook-home-set>"));
        if(p==="/home/")return ok(resp("/home/a/","<d:resourcetype><c:addressbook/></d:resourcetype><d:displayname>Selected</d:displayname>")+resp("/home/b/","<d:resourcetype><c:addressbook/></d:resourcetype><d:displayname>Other</d:displayname>"));
        if(p==="/home/a/")return new Response('<multistatus xmlns="DAV:"><response><href>/x</href><propstat><prop><address-data xmlns="urn:ietf:params:xml:ns:carddav">BEGIN:VCARD\nVERSION:3.0\nFN:Jan &amp; Marie\nBDAY:19900101\nEND:VCARD</address-data></prop><status>HTTP/1.1 200 OK</status></propstat></response></multistatus>',{status:207});
        throw Error("Unexpected request");
    };
    const records=await new ICloudDAV(mockCredentials,mock).readContacts({addressBooks:["Selected"]});
    assert.equal(records[0].fullName,"Jan & Marie");
});
test("credential redirects and server-provided non-Apple principal URLs are blocked before fetch",async()=>{
    let calls=0;
    const redirect=async()=>{calls++;return new Response(null,{status:302,headers:{location:"https://not-apple.invalid/"}});};
    await assert.rejects(new ICloudDAV(mockCredentials,redirect).discover(),/DAV_UNSAFE_URL/);
    assert.equal(calls,1);
    const malicious=async()=>{calls++;return ok(resp("/","<d:current-user-principal><d:href>https://not-apple.invalid/steal</d:href></d:current-user-principal>"));};
    await assert.rejects(new ICloudDAV(mockCredentials,malicious).discover(),/DAV_UNSAFE_URL/);
    assert.equal(calls,2);
});
test("reject DTD, malformed XML and response limits",async()=>{
    assert.throws(()=>parseXML('<!DOCTYPE x [<!ENTITY ext SYSTEM "file:///etc/passwd">]><multistatus xmlns="DAV:">&ext;</multistatus>'),/INVALID_DAV_XML/);
    assert.throws(()=>parseXML('<d:multistatus xmlns:d="DAV:"><wrong></d:multistatus>'),/INVALID_DAV_XML/);
    await assert.rejects(new ICloudDAV(mockCredentials,async()=>new Response("x",{status:207,headers:{"content-length":MAX_BYTES+1}})).discover(),/DAV_TOO_LARGE/);
});
test("unsupported partial REPORT retries once with full address data; failed auth does not retry",async()=>{
    let calls=0;
    const client=new ICloudDAV(mockCredentials,async(url,options)=>{
        calls++;
        if(calls===1)return new Response(null,{status:400});
        assert.match(options.body,/<c:address-data\/>/);
        return ok(resp("/card/a.vcf","<c:address-data><![CDATA["+original+"]]></c:address-data>"));
    });
    const data=await client.readBook({url:"https://contacts.icloud.com/card/"});
    assert.equal(data.length,2);
    assert.equal(calls,2);
    const bad=new ICloudDAV(mockCredentials,async()=>{calls++;return new Response(null,{status:401});});
    await assert.rejects(bad.readBook({url:"https://contacts.icloud.com/card/"}),/DAV_HTTP_401/);
    assert.equal(calls,3);
});
test("contact-only source refresh works and stale snapshot stays visible after temporary failure",async()=>{
    const config=validateConfig({calendars:[],icloudContacts:{enabled:true,nameFormat:"given"}});
    let failure=false, count=0;
    const manager=new FeedManager(config,fetch,{loadContacts:async()=>{
        count++;
        if(failure)throw new Error("DAV_HTTP_401");
        return records();
    }});
    assert.equal(manager.snapshot(today).status,"loading");
    await Promise.all([manager.refresh(),manager.refresh()]);
    assert.equal(count,1);
    assert.equal(manager.snapshot(today).status,"ready");
    assert.deepEqual(C.upcoming(manager.snapshot(today).birthdays,today).map(r=>r.upcomingAge),[null,13]);
    failure=true;await manager.refresh();
    assert.equal(manager.snapshot(today).status,"partialError");
    assert.equal(manager.snapshot(today).birthdays.length,2);
});
test("mixed sources discard unsafe DTSTART inference even before iCloud successfully connects",async()=>{
    const config=validateConfig({calendars:[{url:"https://example.invalid/a.ics",mode:"all",useStartYearAsBirthYear:true}],icloudContacts:{enabled:true}});
    assert.equal(config.calendars[0].useStartYearAsBirthYear,false);
    const raw=["BEGIN:VCALENDAR","VERSION:2.0","BEGIN:VEVENT","UID:fake","SUMMARY:Sam","DTSTART;VALUE=DATE:20110906","RRULE:FREQ=YEARLY","END:VEVENT","END:VCALENDAR"].join("\r\n");
    const manager=new FeedManager(config,async()=>new Response(raw),{loadContacts:async()=>{throw new Error("DAV_HTTP_401");}});
    await manager.refresh();
    const snapshot=manager.snapshot(today);
    assert.equal(snapshot.status,"partialError");
    assert.equal(C.upcoming(snapshot.birthdays,today)[0].upcomingAge,null);
    assert.equal(JSON.stringify(snapshot).includes("credentialsFile"),false);
});
