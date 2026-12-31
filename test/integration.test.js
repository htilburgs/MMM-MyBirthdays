"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const vm = require("node:vm");
const {createRequire} = require("node:module");
const C = require("../lib/birthdays.js");
const root = path.join(__dirname,"..");
const plain = value => JSON.parse(JSON.stringify(value));

function fakeNodeHelper(t) {
    const home = fs.mkdtempSync(path.join(os.tmpdir(),"birthdays-api-"));
    t.after(() => fs.rmSync(home,{recursive:true,force:true}));
    const routes = new Map(), appRoutes = new Map(), sent = [];
    const router = {
        use() {},
        get(p,...handlers) { routes.set("GET "+p,handlers); },
        post(p,...handlers) { routes.set("POST "+p,handlers); }
    };
    const express = {Router:()=>router, static:()=>()=>{}, json:()=> (req,res,next)=>next()};
    const filename = path.join(root,"node_helper.js");
    const realRequire = createRequire(filename);
    const context = {
        require(name) {
            if (name === "node_helper") return {create:object=>object};
            if (name === "express") return express;
            if (name === "node:os") return {...os,homedir:()=>home};
            return realRequire(name);
        },
        module:{exports:{}}, __dirname:root, console:{log(){},error(){}}, global:{config:{language:"nl"}}
    };
    vm.runInNewContext(fs.readFileSync(filename,"utf8"),context);
    const helper = context.module.exports;
    helper.expressApp = {get(p,handler){appRoutes.set(p,handler)},use(){}};
    helper.sendSocketNotification = (name,payload)=>sent.push({name,payload});
    helper.start();
    assert.equal(helper.ready,true);
    function request(method, url, body, token, contentType = "application/json") {
        const handlers = routes.get(method+" "+url);
        const req = {
            body,
            get(name){return name==="authorization" && token ? "Bearer "+token : undefined;},
            is(type){return contentType===type;},
            acceptsLanguages(){return "fr";}
        };
        const res = {code:200, body:undefined, status(code){this.code=code;return this;},json(body){this.body=plain(body);return this;}};
        let index = 0;
        const next = ()=>handlers[index++](req,res,next);
        next();
        return res;
    }
    return {helper, request, sent, appRoutes};
}

test("API routes reject unauthenticated access, save validated data, broadcast update and reject conflicts", t => {
    const {helper,request,sent} = fakeNodeHelper(t);
    const api = "/api/birthdays";
    assert.equal(request("GET",api).code,401);
    assert.equal(request("POST",api,{birthdays:[]}).code,401);
    assert.equal(request("GET","/api/settings").body.language,"nl");
    const initial = request("GET",api,undefined,helper.token).body;
    const person = {name:"<b>Literal name</b>",birthdate:"1990-01-01"};
    const saved = request("POST",api,{birthdays:[person],revision:initial.revision},helper.token);
    assert.equal(saved.code,200);
    assert.deepEqual(saved.body.birthdays,[{name:person.name,date:person.birthdate}]);
    assert.deepEqual(plain(sent[0].payload.birthdays),saved.body.birthdays);
    assert.equal(request("POST",api,{birthdays:[],revision:initial.revision},helper.token).code,409);
    assert.equal(request("POST",api,{birthdays:[{name:"A",date:1}],revision:saved.body.revision},helper.token).code,400);
    assert.deepEqual(request("GET",api,undefined,helper.token).body,saved.body);
    assert.equal(request("POST",api,{},helper.token,"text/plain").code,400);
});

test("socket loads have shared data but do not change per-instance language or permit arbitrary paths", t => {
    const {helper,sent,request} = fakeNodeHelper(t);
    helper.socketNotificationReceived("LOAD_BIRTHDAYS",{mirrorLanguage:"nl-NL",leapDayPolicy:"mar1",showUpcomingAge:false,language:"../../private"});
    const settings = request("GET","/api/settings").body;
    assert.equal(settings.language,"nl");
    assert.equal(settings.leapDayPolicy,"mar1");
    assert.equal(settings.showUpcomingAge,false);
    assert.equal(sent[0].name,"BIRTHDAYS_LOADED");
    assert.deepEqual(Object.keys(sent[0].payload.translations).sort(),["de","en","fr","nl"]);
    helper.socketNotificationReceived("LOAD_BIRTHDAYS",{mirrorLanguage:"de"});
    assert.equal(request("GET","/api/settings").body.language,"nl");
});

function fakeElement(tag) {
    return {
        tag, children:[], textContent:"", style:{setProperty(){}},
        classList:{names:[],add(name){this.names.push(name);}},
        appendChild(el){this.children.push(el);}
    };
}
function mirror() {
    let instance;
    let now = new Date(2026,11,31,12);
    let timer;
    const notices=[];
    const context={
        Module:{register(name,def){instance=def;}},
        MyBirthdaysCalendar:{...C,todayParts:()=>C.todayParts(now)},
        document:{createElement:fakeElement}, config:{language:"nl-NL"},
        window:{}, console,
        setInterval(fn){timer=fn;return 1;},clearInterval(){timer=undefined;}
    };
    vm.runInNewContext(fs.readFileSync(path.join(root,"MMM-MyBirthdays.js"),"utf8"),context);
    instance.config={...instance.defaults};
    instance.sendSocketNotification=(name,payload)=>notices.push({name,payload});
    instance.updateDom=()=>{instance.dom=instance.getDom();};
    instance.start();
    return {instance,notices,tick:()=>timer(),setDate:d=>{now=d;}};
}
function rows(mod) {
    const table = mod.dom.children.find(x=>x.tag==="table");
    const body = table.children.find(x=>x.tag==="tbody");
    return body.children.map(row=>row.children.map(cell=>cell.textContent));
}

test("mirror renders safe literal names in correct order, configured age, Dutch dates and today's cake", () => {
    const {instance,notices}=mirror();
    assert.equal(notices[0].name,"LOAD_BIRTHDAYS");
    instance.socketNotificationReceived("BIRTHDAYS_LOADED",{
        birthdays:[{name:"<img src=x>",date:"1990-01-01"},{name:"Today",date:"1995-12-31"}],
        translations:{nl:require("../translations/nl.json")}
    });
    assert.deepEqual(rows(instance),[["Today","31","31 december","🎂"],["<img src=x>","37","01 januari","1"]]);
    instance.config.showAge=false;
    instance.config.showColumnHeaders=false;
    instance.config.maxItems=1;
    instance.updateDom();
    assert.deepEqual(rows(instance),[["Today","31 december","🎂"]]);
    instance.config.maxItems=0;
    instance.updateDom();
    assert.equal(instance.dom.children.length,0);
    instance.suspend();
});

test("mirror updates automatically on the next day without editing the data", () => {
    const {instance,tick,setDate}=mirror();
    instance.socketNotificationReceived("BIRTHDAYS_LOADED",{birthdays:[{name:"A",date:"1990-01-01"}],translations:{nl:require("../translations/nl.json")}});
    assert.equal(rows(instance)[0][3],"1");
    setDate(new Date(2027,0,1,0,0));
    tick();
    assert.equal(rows(instance)[0][3],"🎂");
    instance.suspend();
});

test("all translation files have identical keys", () => {
    const base=Object.keys(require("../translations/en.json")).sort();
    for (const language of C.LANGUAGES) assert.deepEqual(Object.keys(require("../translations/"+language+".json")).sort(),base);
});
