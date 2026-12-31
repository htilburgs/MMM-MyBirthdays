"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const http=require("node:http");
const C=require("../lib/birthdays.js");
const {validateConfig,normalizeUrl,fetchCalendar,FeedManager,MAX_BYTES}=require("../lib/feeds.js");

const feed=name=>["BEGIN:VCALENDAR","VERSION:2.0","BEGIN:VEVENT","UID:person","SUMMARY:"+name+" birthday","DTSTART;VALUE=DATE:20000101","RRULE:FREQ=YEARLY","END:VEVENT","END:VCALENDAR"].join("\r\n");
const today=C.parseDate("2026-12-31");

test("webcal URLs become HTTPS; local HTTP is supported; credentials and unsupported schemes are rejected",()=>{
    assert.equal(normalizeUrl("webcal://example.invalid/calendar.ics"),"https://example.invalid/calendar.ics");
    assert.equal(normalizeUrl("http://192.168.1.1/calendar.ics"),"http://192.168.1.1/calendar.ics");
    for(const url of ["file:///etc/passwd","ftp://example.invalid","https://user:pass@example.invalid/calendar","javascript:alert(1)","missing"]) assert.throws(()=>normalizeUrl(url),/INVALID_URL/);
    assert.equal(validateConfig({refreshInterval:10,calendars:[]}).refreshInterval,300000);
    assert.throws(()=>validateConfig({calendars:[{url:"https://example.invalid/a",mode:"invalid"}]}),/INVALID_MODE/);
});
test("fetch follows same-origin redirects but refuses cross-host redirects and HTTP errors",async()=>{
    let calls=0;
    const mock=async()=>{
        calls++;
        return calls===1?new Response(null,{status:302,headers:{location:"/other.ics"}}):new Response(feed("One"));
    };
    assert.match(await fetchCalendar("https://example.invalid/start",mock),/One birthday/);
    assert.equal(calls,2);
    await assert.rejects(fetchCalendar("https://example.invalid/start",async()=>new Response(null,{status:302,headers:{location:"http://127.0.0.1"}})),/REDIRECT_REJECTED/);
    await assert.rejects(fetchCalendar("https://example.invalid/start",async()=>new Response(null,{status:404})),/HTTP_404/);
});
test("fetch limits both advertised and actual response size",async()=>{
    await assert.rejects(fetchCalendar("https://example.invalid/a",async()=>new Response("x",{headers:{"content-length":MAX_BYTES+1}})),/ICAL_TOO_LARGE/);
    await assert.rejects(fetchCalendar("https://example.invalid/a",async()=>new Response("x".repeat(MAX_BYTES+1))),/ICAL_TOO_LARGE/);
});
test("real HTTP fetching from a local iCal server",async t=>{
    const server=http.createServer((req,res)=>{
        res.writeHead(200,{"content-type":"text/calendar; charset=utf-8"});
        res.end(feed("Local"));
    });
    await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",resolve);});
    t.after(()=>new Promise(resolve=>server.close(resolve)));
    const address=server.address();
    const text=await fetchCalendar("http://127.0.0.1:"+address.port+"/ical.ics");
    assert.match(text,/Local birthday/);
});
test("multiple calendars refresh, temporary errors preserve good data and recovery replaces it",async()=>{
    const config=validateConfig({calendars:[{url:"https://one.invalid/secret-1.ics"},{url:"https://two.invalid/secret-2.ics"}]});
    let stage=0,calls=0;
    const mock=async url=>{
        calls++;
        if (stage===1 && url.includes("one.invalid")) return new Response("<html>sign in</html>");
        if (stage===2 && url.includes("two.invalid")) throw new Error("secret-2.ics");
        return new Response(feed((url.includes("one.invalid")?"One":"Two")+(stage===2?" new":"")));
    };
    const manager=new FeedManager(config,mock);
    assert.equal(manager.snapshot(today).status,"loading");
    await Promise.all([manager.refresh(),manager.refresh()]);
    assert.equal(calls,2);
    const first=manager.snapshot(today);
    assert.equal(first.status,"ready");
    assert.deepEqual(C.upcoming(first.birthdays,today).map(x=>x.record.name),["One","Two"]);
    stage=1;
    await manager.refresh();
    const fallback=manager.snapshot(today);
    assert.equal(fallback.status,"partialError");
    assert.deepEqual(C.upcoming(fallback.birthdays,today).map(x=>x.record.name),["One","Two"]);
    stage=2;
    await manager.refresh();
    const recovered=manager.snapshot(today);
    assert.deepEqual(C.upcoming(recovered.birthdays,today).map(x=>x.record.name),["One new","Two"]);
    assert.equal(JSON.stringify(recovered).includes("secret-"),false);
    assert.equal(manager.states[1].error,"FETCH_FAILED");
});
test("initial failure, empty feed and no feed are distinguished",async()=>{
    const noFeeds=new FeedManager(validateConfig({calendars:[]}));
    assert.equal(noFeeds.snapshot(today).status,"notConfigured");
    const config=validateConfig({calendars:[{url:"https://example.invalid/a"}]});
    const failed=new FeedManager(config,async()=>new Response("<html>login</html>"));
    await failed.refresh();
    assert.equal(failed.snapshot(today).status,"feedError");
    const empty=new FeedManager(config,async()=>new Response("BEGIN:VCALENDAR\nVERSION:2.0\nEND:VCALENDAR"));
    await empty.refresh();
    assert.equal(empty.snapshot(today).status,"ready");
    assert.deepEqual(empty.snapshot(today).birthdays,[]);
});
