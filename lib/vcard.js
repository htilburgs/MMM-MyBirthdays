"use strict";

const C=require("./birthdays.js");
const {createHash}=require("node:crypto");

function decodeText(value) {
    return String(value || "").replace(/\\([nN,;\\])/g,(_,ch)=>/[nN]/.test(ch)?" ":ch)
        .replace(/[\u0000-\u001f\u007f]+/g," ").replace(/\s+/gu," ").trim().slice(0,250);
}
function splitComponents(text) {
    const values=[];
    let current="", escaped=false;
    for (const char of String(text || "")) {
        if (escaped) { current+="\\"+char; escaped=false; }
        else if (char==="\\") escaped=true;
        else if (char===";") { values.push(decodeText(current)); current=""; }
        else current+=char;
    }
    if (escaped) current+="\\";
    values.push(decodeText(current));
    return values;
}
function property(line) {
    let quote=false, colon=-1;
    for(let i=0;i<line.length;i++){
        if(line[i]==='"')quote=!quote;
        if(!quote&&line[i]===":"){colon=i;break;}
    }
    if(colon<1)return null;
    const left=line.slice(0,colon);
    const raw=left.split(";")[0];
    const name=raw.split(".").at(-1).toUpperCase();
    return {name,params:left.slice(raw.length),value:line.slice(colon+1)};
}
function birthday(p) {
    if(!p||typeof p.value!=="string")return null;
    const value=p.value.trim();
    const full=/^(\d{4})-?(\d{2})-?(\d{2})(?:T\d{2}:?\d{2}:?\d{2}(?:Z|[+-]\d{2}:?\d{2})?)?$/.exec(value);
    const partial=/^--(\d{2})-?(\d{2})$/.exec(value);
    if(!full&&!partial)return null;
    const rawYear=full?Number(full[1]):null;
    const month=Number(full?full[2]:partial[1]),day=Number(full?full[3]:partial[2]);
    // Apple vCards may mark an omitted year with X-APPLE-OMIT-YEAR and the
    // placeholder 1604. A yearless ISO date or 0000 is also not a birth year.
    const omit=!!p.params&&/(?:^|;)X-APPLE-OMIT-YEAR(?:=|;|$)/i.test(p.params);
    const year=omit||rawYear===1604||rawYear===0?null:rawYear;
    const validationYear=year===null?2000:year;
    if(month<1||month>12||day<1||day>C.daysInMonth(validationYear,month))return null;
    return {year,month,day};
}

function parseVCards(raw) {
    if(typeof raw!=="string")throw new Error("INVALID_VCARD");
    const text=raw.replace(/^\uFEFF/,"").replace(/\r\n?/g,"\n").replace(/\n[ \t]/g,"");
    const result=[];
    let card=null;
    for(const line of text.split("\n")){
        if(/^BEGIN:VCARD$/i.test(line.trim())) { if(card)throw new Error("INVALID_VCARD"); card=[];continue; }
        if(/^END:VCARD$/i.test(line.trim())) {
            if(!card)throw new Error("INVALID_VCARD");
            const get=name=>card.filter(p=>p.name===name);
            const fn=decodeText(get("FN")[0]?.value);
            const n=splitComponents(get("N")[0]?.value);
            const given=n[1]||"";
            const fullName=fn||[n[1],n[2],n[0]].filter(Boolean).join(" ");
            const birthdays=get("BDAY").map(birthday).filter(Boolean);
            if(fullName&&birthdays.length){
                const first=birthdays[0];
                if(birthdays.every(b=>b.month===first.month&&b.day===first.day)){
                    const years=[...new Set(birthdays.map(b=>b.year).filter(y=>y!==null))];
                    const birthYear=years.length===1?years[0]:null;
                    const uid=get("UID")[0]?.value||fullName+"|"+first.month+"|"+first.day;
                    // Do not retain complete contact objects or unneeded vCard fields.
                    result.push({fullName,givenName:given,month:first.month,day:first.day,birthYear,
                        series:"contacts-"+createHash("sha256").update(uid).digest("hex").slice(0,24)});
                }
            }
            card=null;
            continue;
        }
        if(!card||!line.trim())continue;
        const p=property(line);
        // Keep only the fields used for birthdays, even if the server returned a full vCard.
        if(p&&["FN","N","UID","BDAY"].includes(p.name))card.push(p);
    }
    if(card)throw new Error("INVALID_VCARD");
    if(text.trim()&&!/BEGIN:VCARD/i.test(text))throw new Error("INVALID_VCARD");
    return result;
}

function contactEvents(contacts,today,daysAhead,settings={}) {
    const from=C.serial(today),to=from+daysAhead,endYear=C.fromSerial(to).year;
    const result=[];
    const policy=settings.leapDayPolicy||"feb28";
    for(const person of contacts){
        const name=settings.nameFormat==="given"?(person.givenName||person.fullName):person.fullName;
        const aliases=[...new Set([person.fullName,person.givenName,name].filter(Boolean))];
        for(let year=today.year;year<=endYear;year++){
            if(person.birthYear!==null&&person.birthYear>year)continue;
            let month=person.month,day=person.day;
            if(month===2&&day===29&&!C.leap(year)){
                if(policy==="calendar")continue;
                if(policy==="mar1"){month=3;day=1;}else day=28;
            }
            const next={year,month,day};
            const serial=C.serial(next);
            if(serial>=from&&serial<=to)result.push({name,date:C.iso(next),birthYear:person.birthYear,series:person.series,aliases});
        }
    }
    return result;
}

function nameKey(value){return String(value||"").normalize("NFKC").trim().replace(/\s+/gu," ").toLocaleLowerCase("nl");}
function mergeContacts(calendarEvents,contacts){
    // Suppress iCal duplicates only for an unambiguous exact name/date match.
    // Contacts' explicitly unknown age must override an inferred iCal age.
    const byAlias=new Map();
    for(const contact of contacts){
        for(const alias of contact.aliases||[contact.name]){
            const key=nameKey(alias)+"|"+contact.date;
            if(!byAlias.has(key))byAlias.set(key,new Set());
            byAlias.get(key).add(contact.series);
        }
    }
    const filtered=calendarEvents.filter(event=>{
        const matches=byAlias.get(nameKey(event.name)+"|"+event.date);
        return !matches||matches.size!==1;
    });
    const clean=contacts.map(({name,date,birthYear,series})=>({name,date,birthYear,series}));
    return [...clean,...filtered];
}
module.exports={parseVCards,birthday,contactEvents,mergeContacts};
