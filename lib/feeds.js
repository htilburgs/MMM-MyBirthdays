"use strict";

const {parseICS,extractBirthdays,KEYWORDS}=require("./ical.js");
const {validateICloudConfig,loadICloudContacts}=require("./icloud.js");
const {contactEvents,mergeContacts}=require("./vcard.js");
const MAX_BYTES=5*1024*1024;
const MAX_FEEDS=10;
const MIN_REFRESH=5*60*1000;
const DEFAULT_REFRESH=60*60*1000;

function normalizeUrl(value) {
    if (typeof value !== "string" || value.length > 8192) throw new Error("INVALID_URL");
    let url;
    try { url=new URL(value.trim().replace(/^webcal:\/\//i,"https://")); } catch (_) { throw new Error("INVALID_URL"); }
    if (!["https:","http:"].includes(url.protocol) || url.username || url.password || !url.hostname) throw new Error("INVALID_URL");
    url.hash="";
    return url.toString();
}
function bounded(value, fallback,min,max) {
    return Number.isSafeInteger(value) ? Math.min(Math.max(value,min),max) : fallback;
}
function validateConfig(config) {
    if (!config || typeof config !== "object" || !Array.isArray(config.calendars) || config.calendars.length>MAX_FEEDS) throw new Error("INVALID_CONFIG");
    const icloudContacts=validateICloudConfig(config.icloudContacts);
    const calendars=config.calendars.map((entry,i)=>{
        if (!entry || typeof entry!=="object") throw new Error("INVALID_CONFIG");
        const url=normalizeUrl(entry.url);
        const mode=entry.mode ?? "birthdays";
        if (!["all","birthdays"].includes(mode)) throw new Error("INVALID_MODE");
        if (entry.keywords!==undefined && (!Array.isArray(entry.keywords)||!entry.keywords.length||entry.keywords.some(v=>typeof v!=="string"||!v.trim()))) throw new Error("INVALID_KEYWORDS");
        const leapDayPolicy=entry.leapDayPolicy ?? "calendar";
        if (!["calendar","feb28","mar1"].includes(leapDayPolicy)) throw new Error("INVALID_LEAP_POLICY");
        return {
            id:"calendar-"+i,
            name:typeof entry.name==="string"&&entry.name.trim() ? entry.name.trim().replace(/[\r\n]/g," ").slice(0,80) : "Calendar "+(i+1),
            url,mode,keywords:(entry.keywords||KEYWORDS).map(v=>v.trim()),
            allDayOnly:entry.allDayOnly!==false,cleanNames:entry.cleanNames!==false,
            useStartYearAsBirthYear:!icloudContacts.enabled && entry.useStartYearAsBirthYear===true,leapDayPolicy
        };
    });
    return {calendars,icloudContacts,refreshInterval:bounded(config.refreshInterval,DEFAULT_REFRESH,MIN_REFRESH,24*60*60*1000),daysAhead:bounded(config.daysAhead,366,1,1827)};
}
async function fetchCalendar(url, fetchImpl=fetch) {
    const initial=new URL(url);
    const signal=AbortSignal.timeout(20000);
    let current=initial;
    for (let redirects=0;redirects<=3;redirects++) {
        let response;
        try {
            response=await fetchImpl(current.toString(),{signal,redirect:"manual",headers:{Accept:"text/calendar, text/plain;q=0.8, */*;q=0.1"}});
        } catch (_) { throw new Error("FETCH_FAILED"); }
        if ([301,302,303,307,308].includes(response.status)) {
            const location=response.headers.get("location");
            if (response.body) await response.body.cancel().catch(()=>{});
            if (!location || redirects===3) throw new Error("REDIRECT_REJECTED");
            let next;
            try { next=new URL(location,current); } catch (_) { throw new Error("REDIRECT_REJECTED"); }
            // URLs are configured only by the Pi owner. Do not follow a remote
            // redirect to a new host, credentials, or a less secure protocol.
            const upgrade=initial.protocol==="http:" && next.protocol==="https:" && next.hostname===initial.hostname && !initial.port && !next.port;
            if (next.username || next.password || (current.protocol==="https:" && next.protocol!=="https:") || !(next.origin===initial.origin || upgrade)) throw new Error("REDIRECT_REJECTED");
            current=next;
            continue;
        }
        if (!response.ok) {
            if (response.body) await response.body.cancel().catch(()=>{});
            throw new Error("HTTP_"+response.status);
        }
        if (Number(response.headers.get("content-length"))>MAX_BYTES) {
            if (response.body) await response.body.cancel().catch(()=>{});
            throw new Error("ICAL_TOO_LARGE");
        }
        if (!response.body) throw new Error("EMPTY_RESPONSE");
        const reader=response.body.getReader();
        const chunks=[];
        let size=0;
        try {
            while (true) {
                const {done,value}=await reader.read();
                if (done) break;
                size+=value.byteLength;
                if (size>MAX_BYTES) throw new Error("ICAL_TOO_LARGE");
                chunks.push(Buffer.from(value));
            }
        } catch (error) {
            await reader.cancel().catch(()=>{});
            throw new Error(error.message==="ICAL_TOO_LARGE"?"ICAL_TOO_LARGE":"FETCH_FAILED");
        } finally { reader.releaseLock(); }
        return Buffer.concat(chunks).toString("utf8");
    }
    throw new Error("REDIRECT_REJECTED");
}

class FeedManager {
    constructor(config,fetchImpl=fetch,options={}) {
        this.config=config;
        this.fetchImpl=fetchImpl;
        this.loadContacts=options.loadContacts||loadICloudContacts;
        this.states=config.calendars.map(settings=>({settings,events:null,error:null}));
        this.contacts=config.icloudContacts?.enabled?{settings:config.icloudContacts,records:null,error:null}:null;
        this.pending=null;
    }
    async refresh() {
        if (this.pending) return this.pending;
        const tasks=this.states.map(async state=>{
            try {
                const raw=await fetchCalendar(state.settings.url,this.fetchImpl);
                const events=parseICS(raw);
                state.events=events;
                state.error=null;
            } catch (error) {
                // Keep last successfully parsed calendar in memory if a later request fails.
                state.error=/^(?:[A-Z_]+|HTTP_\d{3})$/.test(error.message)?error.message:"FETCH_FAILED";
            }
        });
        if(this.contacts) tasks.push((async()=>{
            try{
                this.contacts.records=await this.loadContacts(this.contacts.settings,this.fetchImpl);
                this.contacts.error=null;
            }catch(error){
                this.contacts.error=/^(?:[A-Z_]+|DAV_HTTP_\d{3})$/.test(error.message)?error.message:"CONTACTS_FETCH_FAILED";
            }
        })());
        const task=Promise.all(tasks);
        this.pending=task;
        try { await task; }
        finally { if (this.pending===task) this.pending=null; }
    }
    snapshot(today) {
        const result=[];
        let unsupported=0, successful=0, failed=0;
        for (const state of this.states) {
            if (state.error) failed++;
            if (!state.events) continue;
            successful++;
            const extracted=extractBirthdays(state.events,state.settings,today,this.config.daysAhead,state.settings.id);
            result.push(...extracted.birthdays);
            unsupported+=extracted.unsupported;
        }
        let birthdays=result;
        if(this.contacts){
            if(this.contacts.error)failed++;
            if(this.contacts.records!==null){
                successful++;
                const events=contactEvents(this.contacts.records,today,this.config.daysAhead,this.contacts.settings);
                birthdays=mergeContacts(result,events);
            }
        }
        const total=this.states.length+(this.contacts?1:0);
        return {
            birthdays,
            daysAhead:this.config.daysAhead,
            status:!total?"notConfigured":failed?(successful?"partialError":"feedError"):successful?"ready":"loading",
            unsupported
        };
    }
}
module.exports={normalizeUrl,validateConfig,fetchCalendar,FeedManager,MAX_BYTES};
