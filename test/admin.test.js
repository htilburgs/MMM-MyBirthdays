"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const C = require("../lib/birthdays.js");
const {revision} = require("../lib/store.js");
const root = path.join(__dirname,"..");

function element(tag) {
    return {
        tag, value:"", textContent:"", children:[], dataset:{}, hidden:false, disabled:false, listeners:{},
        classList:{toggle(){},add(){}},
        appendChild(el){this.children.push(el);},
        replaceChildren(){this.children=[];},
        addEventListener(name,fn){this.listeners[name]=fn;},
        focus(){},
        querySelectorAll(tag){return this.children.flatMap(child=>[...(child.tag===tag?[child]:[]),...child.querySelectorAll(tag)]);}
    };
}
async function createPage() {
    const html = fs.readFileSync(path.join(root,"public","index.html"),"utf8");
    const elements = Object.fromEntries([...html.matchAll(/<([a-z0-9]+)[^>]*\sid="([^"]+)"/g)].map(m=>[m[2],element(m[1])]));
    elements["birthday-form"].reset=()=>{elements.name.value="";elements.birthdate.value="";};
    const doc = {documentElement:{},getElementById:id=>elements[id],createElement:element,
        querySelectorAll:()=>[...Object.values(elements).filter(e=>e.tag==="button"||e.tag==="input"),...elements.list.querySelectorAll("button")]};
    let records=Array.from({length:8},(_,i)=>({name:"Persoon "+(i+1),date:"1990-01-"+String(i+1).padStart(2,"0")}));
    const token="test-token";
    const json = (body,status=200)=>({ok:status<400,json:async()=>JSON.parse(JSON.stringify(body))});
    const fetch = async(url,options)=>{
        if(url==="api/settings")return json({language:"nl",translations:require("../translations/nl.json"),showUpcomingAge:true,leapDayPolicy:"feb28"});
        if(options.headers.Authorization!=="Bearer "+token)return json({error:"UNAUTHORIZED"},401);
        if(options.method==="POST"){
            const body=JSON.parse(options.body);
            if(body.revision!==revision(records))return json({error:"STALE"},409);
            records=C.validateList(body.birthdays);
        }
        return json({birthdays:records,revision:revision(records)});
    };
    const context=vm.createContext({document:doc,window:{confirm:()=>true},navigator:{language:"nl-NL"},MyBirthdaysCalendar:C,fetch,setInterval(){},console});
    vm.runInContext(fs.readFileSync(path.join(root,"public","script.js"),"utf8"),context);
    await new Promise(resolve=>setImmediate(resolve));
    const submit=async id=>elements[id].listeners.submit({preventDefault(){}});
    const click=async id=>elements[id].listeners.click();
    return {elements,token,submit,click,records:()=>records,externalChange:()=>records.push({name:"Extern",date:"2000-02-29"})};
}

test("administration handles >5 entries, search, correct edit, safe names, deletion, stale edits, and locking", async()=>{
    const page=await createPage(), e=page.elements;
    assert.equal(e["page-title"].textContent,"Verjaardagen beheren");
    e.key.value="wrong";
    await page.submit("login-form");
    assert.equal(e.status.textContent,"Ongeldige beheersleutel.");
    e.key.value=page.token;
    await page.submit("login-form");
    assert.equal(e.list.children.length,8);
    e.search.value="Persoon 8"; e.search.listeners.input();
    assert.equal(e.list.children.length,1);
    e.list.querySelectorAll("button")[0].listeners.click();
    assert.equal(e.name.value,"Persoon 8");
    e.name.value="Gewijzigd";
    await page.submit("birthday-form");
    assert.equal(page.records().find(x=>x.name==="Gewijzigd").date,"1990-01-08");
    e.search.value="";e.search.listeners.input();
    e.name.value="<b>Literal</b>";e.birthdate.value="2000-01-01";
    await page.submit("birthday-form");
    assert.equal(e.list.children.length,9);
    assert.ok(e.list.children.some(row=>row.children[0].textContent==="<b>Literal</b>"));
    e.search.value="Literal";e.search.listeners.input();
    await e.list.querySelectorAll("button")[1].listeners.click();
    assert.equal(page.records().length,8);
    e.search.value="";e.search.listeners.input();
    page.externalChange();
    e.name.value="Nieuw";e.birthdate.value="2000-01-01";
    await page.submit("birthday-form");
    assert.match(e.status.textContent,/ander apparaat/);
    assert.equal(e["save-button"].disabled,true);
    await page.click("reload");
    assert.equal(e.list.children.length,9);
    assert.equal(e["save-button"].disabled,false);
    await page.click("logout");
    assert.equal(e.list.children.length,0);
    assert.equal(e["editor-panel"].hidden,true);
});
