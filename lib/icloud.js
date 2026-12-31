"use strict";

const fs=require("node:fs");
const path=require("node:path");
const os=require("node:os");
const {DAV,CARD,parseXML,children,responses,prop,assertNoFailures}=require("./dav-xml.js");
const {parseVCards}=require("./vcard.js");

const START_URL="https://contacts.icloud.com/.well-known/carddav";
const MAX_BYTES=16*1024*1024;
const MAX_BOOKS=20;
const MAX_CONTACTS=20000;
const validPolicy=new Set(["feb28","mar1","calendar"]);

function validateICloudConfig(value){
    if(value===undefined||value===false||value===null)return {enabled:false};
    if(!value||typeof value!=="object"||Array.isArray(value))throw new Error("INVALID_CONTACTS_CONFIG");
    // Prevent accidentally exposing credentials in MagicMirror's browser config.
    if(["username","email","password","appSpecificPassword"].some(k=>Object.hasOwn(value,k)))throw new Error("CONTACTS_USE_PRIVATE_CREDENTIALS");
    if(value.enabled!==true)return {enabled:false};
    const credentialsFile=value.credentialsFile===undefined?path.join(os.homedir(),".config","MMM-MyBirthdays","icloud.json"):value.credentialsFile;
    if(typeof credentialsFile!=="string"||!path.isAbsolute(credentialsFile))throw new Error("INVALID_CREDENTIALS_PATH");
    const nameFormat=value.nameFormat??"full";
    if(!["full","given"].includes(nameFormat))throw new Error("INVALID_NAME_FORMAT");
    const leapDayPolicy=value.leapDayPolicy??"feb28";
    if(!validPolicy.has(leapDayPolicy))throw new Error("INVALID_LEAP_POLICY");
    const addressBooks=value.addressBooks??[];
    if(!Array.isArray(addressBooks)||addressBooks.length>MAX_BOOKS||addressBooks.some(v=>typeof v!=="string"||!v.trim()))throw new Error("INVALID_ADDRESSBOOKS");
    return {enabled:true,credentialsFile,nameFormat,leapDayPolicy,addressBooks:addressBooks.map(s=>s.trim())};
}

function readCredentials(file){
    let fd;
    try {
        fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
        const info=fs.fstatSync(fd);
        if(!info.isFile()||info.size>16384||(info.mode&0o077)!==0||(typeof process.getuid==="function"&&info.uid!==process.getuid()))throw new Error("UNSAFE_CREDENTIALS_FILE");
        let data;
        try {data=JSON.parse(fs.readFileSync(fd,"utf8"));}
        catch(_){throw new Error("INVALID_CREDENTIALS_FILE");}
        const username=typeof data?.username==="string"?data.username.trim():"";
        const password=typeof data?.appSpecificPassword==="string"?data.appSpecificPassword.trim():"";
        if(!username||username.length>320||/[:\x00-\x1f\x7f]/.test(username)||!password||password.length>128||/[\x00-\x1f\x7f]/.test(password))throw new Error("INVALID_CREDENTIALS_FILE");
        return {username,password};
    } catch(e) {
        if(["UNSAFE_CREDENTIALS_FILE","INVALID_CREDENTIALS_FILE"].includes(e.message))throw e;
        throw new Error("CONTACTS_CREDENTIALS_UNAVAILABLE");
    } finally {if(fd!==undefined)fs.closeSync(fd);}
}

function safeAppleURL(value,base){
    let url;
    try {url=new URL(value,base);}catch(_){throw new Error("DAV_UNSAFE_URL");}
    if(url.protocol!=="https:"||url.username||url.password||url.port||!(/^(?:contacts|p\d+-contacts)\.icloud\.com$/i.test(url.hostname)))throw new Error("DAV_UNSAFE_URL");
    url.hash="";
    return url;
}
async function limitedBody(response){
    if(Number(response.headers.get("content-length"))>MAX_BYTES){
        if(response.body)await response.body.cancel().catch(()=>{});
        throw new Error("DAV_TOO_LARGE");
    }
    if(!response.body)throw new Error("DAV_EMPTY_RESPONSE");
    const reader=response.body.getReader(), chunks=[];
    let size=0;
    try{
        while(true){
            const {done,value}=await reader.read();
            if(done)break;
            size+=value.byteLength;
            if(size>MAX_BYTES)throw new Error("DAV_TOO_LARGE");
            chunks.push(Buffer.from(value));
        }
    } catch(e){
        await reader.cancel().catch(()=>{});
        throw new Error(e.message==="DAV_TOO_LARGE"?"DAV_TOO_LARGE":"DAV_FETCH_FAILED");
    } finally {reader.releaseLock();}
    return Buffer.concat(chunks).toString("utf8");
}

class ICloudDAV {
    constructor(credentials,fetchImpl=fetch){
        this.authorization="Basic "+Buffer.from(credentials.username+":"+credentials.password).toString("base64");
        this.fetchImpl=fetchImpl;
    }
    async request(address,method,depth,body){
        if(!["PROPFIND","REPORT"].includes(method))throw new Error("DAV_METHOD_REJECTED");
        let current=safeAppleURL(address);
        const signal=AbortSignal.timeout(20000);
        for(let i=0;i<=4;i++){
            let response;
            try{
                response=await this.fetchImpl(current.toString(),{
                    method,redirect:"manual",signal,body,
                    headers:{Authorization:this.authorization,Depth:String(depth),"Content-Type":"application/xml; charset=utf-8",Accept:"application/xml, text/xml;q=0.9"}
                });
            }catch(_){throw new Error("DAV_FETCH_FAILED");}
            if([301,302,303,307,308].includes(response.status)){
                const location=response.headers.get("location");
                if(response.body)await response.body.cancel().catch(()=>{});
                if(!location||i===4)throw new Error("DAV_REDIRECT_REJECTED");
                // Forward the app-specific password only to Apple's HTTPS CardDAV hosts.
                current=safeAppleURL(location,current);
                continue;
            }
            if(response.status!==207){
                if(response.body)await response.body.cancel().catch(()=>{});
                throw new Error("DAV_HTTP_"+response.status);
            }
            return {url:current.toString(),root:parseXML(await limitedBody(response))};
        }
        throw new Error("DAV_REDIRECT_REJECTED");
    }
    async discover(){
        const body='<?xml version="1.0" encoding="UTF-8"?><d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:carddav"><d:prop><d:current-user-principal/><c:addressbook-home-set/></d:prop></d:propfind>';
        let initial;
        try {initial=await this.request(START_URL,"PROPFIND",0,body);}
        catch(e){
            if(!["DAV_HTTP_404","DAV_HTTP_405"].includes(e.message))throw e;
            initial=await this.request("https://contacts.icloud.com/","PROPFIND",0,body);
        }
        const extract=(result,namespace,local)=>{
            const entries=responses(result.root);
            assertNoFailures(entries);
            return entries.flatMap(r=>children(prop(r,namespace,local),DAV,"href")).map(n=>n.text.trim()).filter(Boolean).map(href=>safeAppleURL(href,result.url).toString());
        };
        let homes=extract(initial,CARD,"addressbook-home-set");
        if(!homes.length){
            const principals=extract(initial,DAV,"current-user-principal");
            if(!principals.length)throw new Error("DAV_NO_PRINCIPAL");
            const principal=await this.request(principals[0],"PROPFIND",0,body);
            homes=extract(principal,CARD,"addressbook-home-set");
        }
        homes=[...new Set(homes)];
        if(!homes.length||homes.length>MAX_BOOKS)throw new Error("DAV_NO_ADDRESSBOOK_HOME");
        const listBody='<?xml version="1.0" encoding="UTF-8"?><d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:carddav"><d:prop><d:resourcetype/><d:displayname/></d:prop></d:propfind>';
        const books=new Map();
        for(const home of homes){
            const result=await this.request(home,"PROPFIND",1,listBody);
            const entries=responses(result.root);
            assertNoFailures(entries);
            for(const r of entries){
                const types=prop(r,DAV,"resourcetype");
                if(!r.href||!children(types,CARD,"addressbook").length)continue;
                const url=safeAppleURL(r.href,result.url).toString();
                books.set(url,{url,name:prop(r,DAV,"displayname")?.text.trim()||""});
                if(books.size>MAX_BOOKS)throw new Error("DAV_TOO_MANY_ADDRESSBOOKS");
            }
        }
        if(!books.size)throw new Error("DAV_NO_ADDRESSBOOKS");
        return [...books.values()];
    }
    async readBook(book){
        const body=(partial)=>'<?xml version="1.0" encoding="UTF-8"?><c:addressbook-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:carddav"><d:prop>'+
            (partial?'<c:address-data><c:prop name="VERSION"/><c:prop name="FN"/><c:prop name="N"/><c:prop name="UID"/><c:prop name="BDAY"/></c:address-data>':'<c:address-data/>')+
            '</d:prop><c:filter/></c:addressbook-query>';
        const extract=result=>{
            const entries=responses(result.root);
            assertNoFailures(entries);
            const contacts=[];
            for(const r of entries){
                const data=prop(r,CARD,"address-data");
                if(!data){
                    // Ignore a resource deleted during the query; do not silently
                    // accept a partially unsuccessful address-data report.
                    if(r.status===404)continue;
                    throw new Error("DAV_ADDRESS_DATA_MISSING");
                }
                if(data.children.length)throw new Error("DAV_UNSUPPORTED_ADDRESS_DATA");
                contacts.push(...parseVCards(data.text));
                if(contacts.length>MAX_CONTACTS)throw new Error("DAV_LIMIT");
            }
            return contacts;
        };
        try{return extract(await this.request(book.url,"REPORT",1,body(true)));}
        catch(e){
            // A server may not support selecting partial address-data properties.
            // In that case retry once; parseVCards discards all other fields.
            if(!["DAV_HTTP_400","DAV_HTTP_403","DAV_HTTP_405","DAV_HTTP_415","DAV_HTTP_422","DAV_HTTP_501","DAV_ADDRESS_DATA_MISSING"].includes(e.message))throw e;
            return extract(await this.request(book.url,"REPORT",1,body(false)));
        }
    }
    async readContacts(settings){
        const books=await this.discover();
        const selected=settings.addressBooks?.length?books.filter(book=>settings.addressBooks.includes(book.name)):books;
        if(!selected.length)throw new Error("DAV_ADDRESSBOOK_NOT_FOUND");
        const records=[];
        for(const book of selected){
            records.push(...await this.readBook(book));
            if(records.length>MAX_CONTACTS)throw new Error("DAV_LIMIT");
        }
        return records;
    }
}

async function loadICloudContacts(settings,fetchImpl=fetch){
    const credentials=readCredentials(settings.credentialsFile);
    return new ICloudDAV(credentials,fetchImpl).readContacts(settings);
}
module.exports={validateICloudConfig,readCredentials,safeAppleURL,ICloudDAV,loadICloudContacts,MAX_BYTES};
