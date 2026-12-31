"use strict";

const C = require("./birthdays.js");
const {createHash}=require("node:crypto");
const MAX_EVENTS = 20000;
const KEYWORDS = ["birthday", "verjaardag", "jarig", "geburtstag", "anniversaire"];

function unescapeText(text) {
    return text.replace(/\\([nN,;\\])/g, (_, ch) => /[nN]/.test(ch) ? " " : ch)
        .replace(/[\u0000-\u001f\u007f]+/g, " ").trim();
}

function property(line) {
    let quoted = false, colon = -1;
    for (let i = 0; i < line.length; i++) {
        const char = line[i];
        if (char === '"') quoted = !quoted;
        if (!quoted && char === ":") { colon = i; break; }
    }
    if (colon < 1) return null;
    const left = line.slice(0, colon);
    const name = left.split(";")[0].toUpperCase();
    return { name, params: left.slice(name.length), value: line.slice(colon + 1) };
}

function parseICS(input) {
    if (typeof input !== "string") throw new Error("INVALID_ICAL");
    const text = input.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").replace(/\n[ \t]/g, "");
    const lines = text.split("\n");
    if (lines.length > 300000) throw new Error("ICAL_TOO_LARGE");
    const stack = [];
    let rootSeen = false, rootEnded = false, current = null;
    const events = [];
    for (const line of lines) {
        if (!line.trim()) continue;
        const p = property(line);
        if (!p) {
            if (!rootSeen || rootEnded) throw new Error("INVALID_ICAL");
            continue;
        }
        if (p.name === "BEGIN") {
            const component = p.value.toUpperCase();
            if (!stack.length) {
                if (rootSeen || component !== "VCALENDAR") throw new Error("INVALID_ICAL");
                rootSeen = true;
            }
            if (component === "VEVENT" && stack.length === 1 && stack[0] === "VCALENDAR") {
                if (events.length >= MAX_EVENTS) throw new Error("TOO_MANY_EVENTS");
                current = new Map();
            }
            stack.push(component);
        } else if (p.name === "END") {
            const component = p.value.toUpperCase();
            if (stack.pop() !== component) throw new Error("INVALID_ICAL");
            if (component === "VEVENT" && current && stack.length === 1) {
                events.push(current);
                current = null;
            }
            if (component === "VCALENDAR") rootEnded = true;
        } else if (current && stack.length === 2 && stack[1] === "VEVENT") {
            if (!current.has(p.name)) current.set(p.name, []);
            current.get(p.name).push(p);
        } else if (!stack.length) {
            throw new Error("INVALID_ICAL");
        }
    }
    if (!rootSeen || !rootEnded || stack.length) throw new Error("INVALID_ICAL");
    return events;
}

const first = (event, name) => event && event.get(name)?.[0]?.value;
const values = (event, name) => (event?.get(name) || []).map(p => p.value);
const isCancelled = event => (first(event, "STATUS") || "").toUpperCase() === "CANCELLED";
function dateValue(value) {
    // All-day dates are date-only; optional timed events use the date written in DTSTART.
    if (typeof value !== "string") return null;
    const match = /^(\d{4})(\d{2})(\d{2})(?:T(?:[01]\d|2[0-3])[0-5]\d(?:[0-5]\d|60)Z?)?$/.exec(value);
    return match ? C.parseDate(match.slice(1,4).join("-")) : null;
}
function allDay(value) { return typeof value === "string" && /^\d{8}$/.test(value); }
function cleanName(value) {
    return String(value || "").replace(/\s+/gu," ").trim().slice(0,250);
}
function birthdayName(summary, clean = true) {
    const name = cleanName(summary);
    if (!clean) return name;
    return cleanName(name
        .replace(/^(?:verjaardag(?:\s+van)?|birthday(?:\s+of)?|geburtstag(?:\s+von)?|anniversaire(?:\s+de)?)\s*[:\-–]?\s+/iu,"")
        .replace(/(?:['’]s)?\s+birthday!?$/iu,"")
        .replace(/\s+(?:is jarig!?|verjaardag!?|geburtstag!?|anniversaire!?)$/iu,"")) || name;
}
function isBirthday(event, summary, settings) {
    if (settings.mode === "all") return true;
    const text = [summary, ...values(event,"CATEGORIES").map(unescapeText), first(event,"X-GOOGLE-EVENTTYPE"), first(event,"X-EVENT-TYPE")].filter(Boolean).join(" ").toLowerCase();
    return settings.keywords.some(keyword => text.includes(keyword.toLowerCase()));
}
function readBirthYear(event, start, settings) {
    // DTSTART is normally a calendar event start, not a birth date.
    const explicit = first(event,"X-BIRTHDATE");
    const parsed = explicit && (dateValue(explicit) || C.parseDate(explicit));
    if (parsed && parsed.month === start.month && parsed.day === start.day && parsed.year <= start.year) return parsed.year;
    const year = first(event,"X-BIRTHYEAR");
    if (/^\d{4}$/.test(year || "") && Number(year) > 0 && Number(year) <= start.year) return Number(year);
    return settings.useStartYearAsBirthYear === true ? start.year : null;
}
function recurrenceRule(raw) {
    if (!raw) return null;
    const result = {};
    for (const part of raw.toUpperCase().split(";")) {
        const [key, value, ...rest] = part.split("=");
        if (!key || !value || rest.length || Object.hasOwn(result,key)) return { unsupported:true };
        result[key] = value;
    }
    const allowed = new Set(["FREQ","INTERVAL","BYMONTH","BYMONTHDAY","COUNT","UNTIL","WKST"]);
    if (result.FREQ !== "YEARLY" || Object.keys(result).some(k => !allowed.has(k))) return { unsupported:true };
    for (const k of ["INTERVAL","COUNT","BYMONTH"]) {
        if (result[k] && (!/^\d+$/.test(result[k]) || !Number.isSafeInteger(Number(result[k])) || Number(result[k]) < 1)) return { unsupported:true };
    }
    if (result.BYMONTH && Number(result.BYMONTH) > 12) return { unsupported:true };
    if (result.BYMONTHDAY && (!/^-?\d+$/.test(result.BYMONTHDAY) || Number(result.BYMONTHDAY) === 0 || Math.abs(Number(result.BYMONTHDAY)) > 31)) return { unsupported:true };
    if (result.UNTIL && !dateValue(result.UNTIL)) return { unsupported:true };
    if (result.COUNT && result.UNTIL) return { unsupported:true };
    return result;
}

function occurrenceDates(event, start, settings, from, to) {
    const rule = recurrenceRule(first(event,"RRULE"));
    const dates = new Set();
    const exclusions = new Set(values(event,"EXDATE").flatMap(v=>v.split(",")).map(dateValue).filter(Boolean).map(C.iso));
    const add = date => {
        if (date && C.serial(date) >= from && C.serial(date) <= to && !exclusions.has(C.iso(date))) dates.add(C.iso(date));
    };
    if (rule?.unsupported || values(event,"RRULE").length>1 || values(event,"EXRULE").length
        || values(event,"RDATE").some(v=>v.includes("/"))) return { dates:[], unsupported:true };
    if (!rule) add(start);
    else {
        const interval = Number(rule.INTERVAL || 1);
        const count = Number(rule.COUNT || Infinity);
        const until = rule.UNTIL ? C.serial(dateValue(rule.UNTIL)) : Infinity;
        let occurrences = 0;
        const endYear = C.fromSerial(to).year;
        const month = Number(rule.BYMONTH || start.month);
        const requestedDay = Number(rule.BYMONTHDAY || start.day);
        const fromYear=C.fromSerial(from).year;
        const firstYear=rule.COUNT ? start.year : start.year + Math.max(0,Math.floor((fromYear-start.year)/interval))*interval;
        for (let year = firstYear; year <= endYear; year += interval) {
            const max = C.daysInMonth(year, month);
            let day = requestedDay < 0 ? max + requestedDay + 1 : requestedDay;
            let date = null;
            if (day >= 1 && day <= max) date = {year,month,day};
            else if (month === 2 && day === 29 && settings.leapDayPolicy !== "calendar") {
                date = settings.leapDayPolicy === "mar1" ? {year,month:3,day:1} : {year,month:2,day:28};
            }
            if (!date) continue;
            const current = C.serial(date);
            if (current < C.serial(start)) continue;
            if (current > until || ++occurrences > count) break;
            add(date);
        }
        // DTSTART belongs to the event's recurrence set. Nonconforming DTSTART/RRULE
        // combinations are unusual for birthdays, but the explicit start is still usable.
        add(start);
    }
    for (const raw of values(event,"RDATE").flatMap(v=>v.split(","))) add(dateValue(raw));
    return { dates:[...dates].sort(), unsupported:false };
}

function extractBirthdays(events, options = {}, today = C.todayParts(), daysAhead = 366, sourceId = "") {
    const settings = { mode:"birthdays",keywords:KEYWORDS,allDayOnly:true,cleanNames:true,leapDayPolicy:"calendar",useStartYearAsBirthYear:false,...options };
    const from = C.serial(today), to = from + daysAhead;
    const groups = new Map();
    const result = [];
    let unsupported = 0;
    for (let i=0;i<events.length;i++) {
        const event=events[i];
        const uid=first(event,"UID") || ("missing-" + i);
        const group=groups.get(uid) || { master:null, overrides:new Map() };
        const recurrence=dateValue(first(event,"RECURRENCE-ID"));
        const newest=(prior)=> !prior || Number(first(event,"SEQUENCE") || 0) >= Number(first(prior,"SEQUENCE") || 0);
        if (recurrence) {
            const date=C.iso(recurrence);
            if (newest(group.overrides.get(date))) group.overrides.set(date,event);
        } else if (newest(group.master)) group.master=event;
        groups.set(uid,group);
    }
    function push(name, date, birthYear, series) {
        if (!name || !date) return;
        const parsed=C.parseDate(date), day=parsed && C.serial(parsed);
        if (!parsed || day<from || day>to) return;
        result.push({name,date,birthYear,series});
    }
    for (const [uid,group] of groups) {
        const master=group.master;
        if (master && isCancelled(master)) continue;
        const rawStart=first(master,"DTSTART");
        const start=dateValue(rawStart);
        const masterSummary=unescapeText(first(master,"SUMMARY") || "");
        const series=createHash("sha256").update(sourceId+"|"+uid).digest("hex").slice(0,24);
        const masterEligible=!!start && (!settings.allDayOnly || allDay(rawStart)) && isBirthday(master,masterSummary,settings) && !!masterSummary;
        if (masterEligible && [...group.overrides.values()].some(event=>event.get("RECURRENCE-ID")?.some(p=>/;RANGE="?THISANDFUTURE"?/i.test(p.params)))) {
            unsupported++;
            continue;
        }
        let masterBirthYear=null;
        if (masterEligible) {
            masterBirthYear=readBirthYear(master,start,settings);
            const dates=occurrenceDates(master,start,settings,from,to);
            if (dates.unsupported) unsupported++;
            else {
                for (const date of dates.dates) {
                    if (!group.overrides.has(date)) push(birthdayName(masterSummary,settings.cleanNames),date,masterBirthYear,series);
                }
            }
        }
        for (const [original,event] of group.overrides) {
            if (isCancelled(event)) continue;
            const raw=first(event,"DTSTART");
            const date=dateValue(raw);
            const summary=unescapeText(first(event,"SUMMARY") || masterSummary);
            if (!date || (settings.allDayOnly && !allDay(raw)) || !summary) continue;
            if (!masterEligible && !isBirthday(event,summary,settings)) continue;
            push(birthdayName(summary,settings.cleanNames),C.iso(date),masterBirthYear ?? readBirthYear(event,date,{...settings,useStartYearAsBirthYear:false}),series);
        }
    }
    return { birthdays:result,unsupported };
}
module.exports={parseICS,extractBirthdays,KEYWORDS,dateValue,recurrenceRule};
