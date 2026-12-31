"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const vm=require("node:vm");
const C=require("../lib/birthdays.js");
const root=path.join(__dirname,"..");
function element(tag) {
    return {tag,children:[],textContent:"",attrs:{},style:{properties:{},setProperty(k,v){this.properties[k]=v;}},classList:{names:[],add(v){this.names.push(v);}},setAttribute(k,v){this.attrs[k]=v;},appendChild(el){this.children.push(el);}};
}
function mirror(overrides={}) {
    let mod,callback,date=new Date(2026,11,31,12),requests=[],notifications=[];
    vm.runInNewContext(fs.readFileSync(path.join(root,"MMM-MyBirthdays.js"),"utf8"),{
        Module:{register(name,def){mod=def;}},MyBirthdaysCalendar:{...C,todayParts:()=>C.todayParts(date)},config:{language:"nl"},
        window:{},document:{createElement:element},setInterval(fn){callback=fn;return 1;},clearInterval(){},console
    });
    mod.config={...mod.defaults,...overrides};
    mod.sendSocketNotification=(name,payload)=>requests.push([name,payload]);
    mod.sendNotification=(name,payload)=>notifications.push([name,payload]);
    mod.updateDom=()=>mod.dom=mod.getDom();
    mod.start();
    const send=(birthdays,status="ready",daysAhead=366)=>mod.socketNotificationReceived("BIRTHDAYS_LOADED",{birthdays,status,daysAhead,translations:{nl:require("../translations/nl.json")}});
    return {mod,send,requests,notifications,tick:()=>callback(),setDate:newDate=>date=newDate};
}
function rows(mod) {
    const table=mod.dom.children.find(x=>x.tag==="table");
    const body=table.children.find(x=>x.tag==="tbody");
    return body.children.map(row=>row.children.map(cell=>cell.textContent));
}
test("MagicMirror shows dates, countdown, unknown age, cake and safe names",()=>{
    const {mod,send,requests}=mirror();
    assert.deepEqual(requests[0],["LOAD_BIRTHDAYS",undefined]);
    send([{name:"<b>Anne</b>",date:"2026-12-31",birthYear:null},{name:"Peter",date:"2027-01-01",birthYear:1980}]);
    assert.deepEqual(rows(mod),[["<b>Anne</b>","—","31 december","🎂"],["Peter","47","01 januari","1"]]);
    mod.config.showAge=false;
    mod.config.maxItems=1;
    mod.updateDom();
    assert.deepEqual(rows(mod),[["<b>Anne</b>","31 december","🎂"]]);
});
test("display re-requests and updates on rollover",()=>{
    const {mod,send,requests,tick,setDate}=mirror();
    send([{name:"Peter",date:"2027-01-01",birthYear:1980}]);
    setDate(new Date(2027,0,1,0,0));tick();
    assert.equal(rows(mod)[0][3],"🎂");
    assert.equal(requests.length,2);
});
test("missing config and temporary feed errors have translated status; partial data remains visible",()=>{
    const {mod,send}=mirror();
    send([],"notConfigured");
    assert.equal(mod.dom.children[0].textContent,"Geen verjaardagsbronnen ingesteld");
    send([],"feedError");
    assert.equal(mod.dom.children[0].textContent,"Verjaardagsbronnen laden mislukt");
    send([{name:"A",date:"2027-01-01",birthYear:null}],"partialError");
    assert.match(mod.dom.children[0].textContent,/Niet alle bronnen/);
    assert.equal(rows(mod).length,1);
});
test("translation keys are consistent",()=>{
    const base=Object.keys(require("../translations/en.json")).sort();
    for(const lang of C.LANGUAGES) assert.deepEqual(Object.keys(require("../translations/"+lang+".json")).sort(),base);
});
test("node helper reads only server configuration; socket sends data, not feed URLs", async()=>{
    const {createRequire}=require("node:module");
    const filename=path.join(root,"node_helper.js");
    const req=createRequire(filename);
    const secret="https://example.invalid/secret-ics-token";
    let refreshes=0;
    class FakeManager {
        constructor(settings){assert.equal(settings.calendars[0].url,secret);this.states=[];}
        async refresh(){refreshes++;}
        snapshot(){return {birthdays:[{name:"A",date:"2027-01-01",birthYear:null}],daysAhead:366,status:"ready",unsupported:0};}
    }
    const context={
        require(name){
            if(name==="node_helper")return {create:object=>object};
            if(name==="./lib/config.js")return {readMirrorConfig:()=>({calendars:[{url:secret}],refreshInterval:3600000})};
            if(name==="./lib/feeds.js")return {FeedManager:FakeManager};
            return req(name);
        },
        module:{exports:{}}, global:{}, process:{env:{}}, __dirname:root, console:{log(){},warn(){},error(){}},setInterval:()=>1,clearInterval(){}
    };
    vm.runInNewContext(fs.readFileSync(filename,"utf8"),context);
    const helper=context.module.exports;
    const sent=[];
    helper.sendSocketNotification=(name,payload)=>sent.push([name,payload]);
    helper.start();
    await new Promise(resolve=>setImmediate(resolve));
    helper.socketNotificationReceived("LOAD_BIRTHDAYS",{url:"http://malicious.invalid/"});
    assert.equal(refreshes,1);
    assert.ok(sent.length>=1);
    assert.equal(JSON.stringify(sent).includes("secret-ics-token"),false);
    assert.equal(JSON.stringify(sent).includes("malicious.invalid"),false);
    helper.stop();
});
test("node helper starts contact-only source without iCal URLs and never sends credential paths", async()=>{
    const {createRequire}=require("node:module");
    const filename=path.join(root,"node_helper.js");
    const req=createRequire(filename);
    const credentialsFile="/private/icloud.json";
    let refreshes=0, intervals=0;
    class FakeManager {
        constructor(settings){assert.deepEqual(settings.calendars,[]);assert.equal(settings.icloudContacts.credentialsFile,credentialsFile);this.states=[];this.contacts={error:null};}
        async refresh(){refreshes++;}
        snapshot(){return {birthdays:[{name:"A",date:"2027-01-01",birthYear:2014}],daysAhead:366,status:"ready",unsupported:0};}
    }
    const context={
        require(name){
            if(name==="node_helper")return {create:object=>object};
            if(name==="./lib/config.js")return {readMirrorConfig:()=>({calendars:[],icloudContacts:{enabled:true,credentialsFile},refreshInterval:3600000})};
            if(name==="./lib/feeds.js")return {FeedManager:FakeManager};
            return req(name);
        },
        module:{exports:{}},global:{},process:{env:{}},__dirname:root,console:{log(){},warn(){},error(){}},setInterval:()=>++intervals,clearInterval(){}
    };
    vm.runInNewContext(fs.readFileSync(filename,"utf8"),context);
    const helper=context.module.exports;
    const sent=[];
    helper.sendSocketNotification=(name,payload)=>sent.push([name,payload]);
    helper.start();
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(refreshes,1);
    assert.equal(intervals,1);
    assert.equal(sent[0][1].birthdays[0].birthYear,2014);
    assert.equal(JSON.stringify(sent).includes(credentialsFile),false);
    helper.stop();
});
test("calendar broadcast is opt-in and not limited by maxItems",()=>{
    const input=[{name:"A",date:"2026-12-31",birthYear:2000},{name:"B",date:"2027-01-01",birthYear:null}];
    const off=mirror();
    off.send(input);
    assert.equal(off.notifications.length,0);
    const on=mirror({broadcastCalendarEvents:true,maxItems:1});
    on.send(input);
    assert.equal(rows(on.mod).length,1);
    assert.equal(on.notifications.length,1);
    assert.equal(on.notifications[0][0],"CALENDAR_EVENTS");
    assert.deepEqual(on.notifications[0][1].map(e=>e.title),["A (26)","B"]);
    assert.ok(on.notifications[0][1].every(e=>e.calendarName==="Verjaardagen"&&e.fullDayEvent));
});
test("ready snapshot is replayed after DOM creation; stale events are cleared on empty snapshot",()=>{
    const {mod,send,notifications}=mirror({broadcastCalendarEvents:true});
    send([{name:"A",date:"2026-12-31",birthYear:null}]);
    mod.notificationReceived("DOM_OBJECTS_CREATED");
    assert.equal(notifications.length,2);
    assert.deepEqual(notifications[0][1],notifications[1][1]);
    send([]);
    assert.equal(notifications[2][1].length,0);
    send([{name:"B",date:"2027-01-01",birthYear:null}],"partialError");
    assert.equal(notifications[3][1][0].title,"B");
    send([],"feedError");
    assert.equal(notifications[4][1].length,0);
});
test("suspended or headless module continues publishing; rollover removes yesterday",()=>{
    const {mod,send,notifications,requests,tick,setDate}=mirror({broadcastCalendarEvents:true,maxItems:0});
    mod.suspend();
    send([{name:"A",date:"2026-12-31",birthYear:2000},{name:"B",date:"2027-01-01",birthYear:null}]);
    assert.equal(notifications[0][1].length,2);
    setDate(new Date(2027,0,1,1));
    tick();
    assert.equal(notifications[1][1].length,1);
    assert.equal(notifications[1][1][0].title,"B");
    assert.equal(notifications[1][1][0].today,true);
    assert.equal(requests.length,2);
    mod.resume();
    assert.equal(notifications[2][1][0].title,"B");
    send([{name:"Next",date:"2027-01-02",birthYear:2014}]);
    assert.equal(notifications[3][1][0].title,"Next (13)");
});
test("a runtime setting change clears an already-published source; other senders stay separate",()=>{
    const {mod,send,notifications}=mirror({broadcastCalendarEvents:true,calendarName:"Family"});
    // Model CX3A's documented per-sender snapshots and calendarSet selection.
    const pool=new Map([["calendar",[{title:"Work",calendarName:"Work"}]]]);
    mod.sendNotification=(name,payload)=>{if(name==="CALENDAR_EVENTS")pool.set("MMM-MyBirthdays",payload);};
    send([{name:"A",date:"2027-01-01",birthYear:2000}]);
    const select=()=>[...pool.values()].flat().filter(e=>["Work","Family"].includes(e.calendarName)).map(e=>e.title);
    assert.deepEqual(select(),["Work","A (27)"]);
    mod.config.broadcastCalendarEvents=false;
    send([{name:"B",date:"2027-01-02",birthYear:2000}]);
    assert.deepEqual(select(),["Work"]);
    assert.equal(notifications.length,0);
});

function modernRows(mod) {
    const list=mod.dom.children.find(x=>x.tag==="ul");
    assert.ok(list);
    return list.children;
}
function modernText(row, className) {
    if(row.className===className)return row.textContent;
    for(const child of row.children||[]) {
        const value=modernText(child,className);
        if(value!==undefined)return value;
    }
}
test("modern layout is compact by default and shows date, actual age and countdown",()=>{
    const {mod,send}=mirror({layout:"modern"});
    send([{name:"Joop",date:"2027-09-06",birthYear:null},{name:"Dunya",date:"2027-09-16",birthYear:2014}]);
    const [joop,dunya]=modernRows(mod);
    assert.equal(mod.dom.children.find(x=>x.tag==="ul").style.properties["--mybirthdays-row-padding"],"2px");
    assert.equal(modernText(joop,"mybirthdays-modern-name"),"Joop");
    assert.equal(modernText(joop,"mybirthdays-modern-meta"),"6 september · —");
    assert.equal(modernText(joop,"mybirthdays-modern-count-value"),"249");
    assert.equal(modernText(joop,"mybirthdays-modern-count-unit"),"dagen");
    assert.equal(modernText(dunya,"mybirthdays-modern-meta"),"16 september · 13 jaar");
    assert.equal(joop.classList.names.includes("mybirthdays-modern-nearest"),true);
    assert.equal(dunya.classList.names.includes("mybirthdays-modern-nearest"),false);
    assert.equal(joop.children[0].attrs["aria-hidden"],"true");
});
test("modern today is green-styled, localised and safe; subsequent countdown singular",()=>{
    const {mod,send}=mirror({layout:"modern",modernTodayColor:"lime"});
    send([{name:"<b>Harm</b>",date:"2026-12-31",birthYear:null},{name:"A",date:"2027-01-01",birthYear:2026}]);
    const [today,next]=modernRows(mod);
    assert.equal(modernText(today,"mybirthdays-modern-name"),"<b>Harm</b>");
    assert.ok(today.classList.names.includes("mybirthdays-modern-is-today"));
    assert.equal(modernText(today,"mybirthdays-modern-today-text"),"Vandaag!");
    assert.equal(modernText(next,"mybirthdays-modern-count-unit"),"dag");
    assert.equal(modernText(next,"mybirthdays-modern-meta"),"1 januari · 1 jaar");
    assert.equal(mod.dom.children.find(x=>x.tag==="ul").style.properties["--mybirthdays-modern-today"],"lime");
});
test("modern layout honours all visibility and density options, preserving the table fallback",()=>{
    const {mod,send}=mirror({layout:"modern",modernRowPadding:0,modernShowIcon:false,modernShowDividers:false,showAge:false,showDate:false,showDays:false});
    const input=[{name:"A",date:"2027-01-01",birthYear:2000}];
    send(input);
    const list=mod.dom.children.find(x=>x.tag==="ul");
    assert.equal(list.style.properties["--mybirthdays-row-padding"],"0px");
    assert.ok(list.classList.names.includes("mybirthdays-modern-no-dividers"));
    const [row]=modernRows(mod);
    assert.equal(row.children.length,1);
    assert.equal(modernText(row,"mybirthdays-modern-meta"),undefined);
    assert.equal(modernText(row,"mybirthdays-modern-count-value"),undefined);
    mod.config.layout="table";
    send(input);
    assert.deepEqual(rows(mod),[["A"]]);
});
test("modern layout uses current age if chosen; calendar broadcasts are unaffected",()=>{
    const {mod,send,notifications}=mirror({layout:"modern",showUpcomingAge:false,broadcastCalendarEvents:true,maxItems:1,modernRowPadding:999});
    send([{name:"A",date:"2027-01-01",birthYear:2000},{name:"B",date:"2027-01-02",birthYear:2000}]);
    const list=mod.dom.children.find(x=>x.tag==="ul");
    assert.equal(list.style.properties["--mybirthdays-row-padding"],"16px");
    assert.equal(list.children.length,1);
    assert.equal(modernText(list.children[0],"mybirthdays-modern-meta"),"1 januari · 26 jaar");
    assert.deepEqual(notifications[0][1].map(e=>e.title),["A (27)","B (27)"]);
});
