"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const C=require("../lib/birthdays.js");
const {parseICS,extractBirthdays}=require("../lib/ical.js");
const d=C.parseDate;

function ics(...events) {
    return ["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Test//Birthdays//EN",...events.flatMap((lines,i)=>["BEGIN:VEVENT","UID:"+i,...lines,"END:VEVENT"]),"END:VCALENDAR"].join("\r\n");
}
function extract(text, today="2026-12-31", options={},daysAhead=366) {
    return extractBirthdays(parseICS(text),options,d(today),daysAhead,"test");
}
function upcoming(text,today="2026-12-31",options={},daysAhead=366) {
    return C.upcoming(extract(text,today,options,daysAhead).birthdays,d(today),{daysAhead,language:"nl"});
}
test("Apple-style yearly DATE events, folded UTF-8 titles and today-first sorting",()=>{
    const feed=ics(
        ["SUMMARY:Verjaardag: André","DTSTART;VALUE=DATE:19801231","RRULE:FREQ=YEARLY"],
        ["SUMMARY:Verjaardag van Mari"," anne","DTSTART;VALUE=DATE:20000101","RRULE:FREQ=YEARLY;BYMONTH=1;BYMONTHDAY=1"]
    );
    const rows=upcoming(feed);
    assert.deepEqual(rows.map(i=>[i.record.name,i.daysLeft,i.upcomingAge]),[["André",0,null],["Marianne",1,null]]);
    assert.equal(C.formatDate(rows[1].next,"nl"),"01 januari");
});
test("Google-style annual events: never infer a birth year from calendar start by default",()=>{
    const feed=ics(["SUMMARY:Jane's Birthday","DTSTART;VALUE=DATE:20200102","RRULE:FREQ=YEARLY"]);
    assert.equal(upcoming(feed)[0].upcomingAge,null);
    assert.equal(upcoming(feed,"2026-12-31",{useStartYearAsBirthYear:true})[0].upcomingAge,7);
    assert.equal(upcoming(feed,"2026-12-31",{useStartYearAsBirthYear:true})[0].currentAge,6);
});
test("explicit birthdate or year is used only when valid",()=>{
    const feed=ics(
        ["SUMMARY:Jan birthday","DTSTART;VALUE=DATE:20200101","X-BIRTHDATE:19800101","RRULE:FREQ=YEARLY"],
        ["SUMMARY:Sam birthday","DTSTART;VALUE=DATE:20200102","X-BIRTHYEAR:1990","RRULE:FREQ=YEARLY"],
        ["SUMMARY:Other birthday","DTSTART;VALUE=DATE:20200103","X-BIRTHDATE:19800104","RRULE:FREQ=YEARLY"]
    );
    assert.deepEqual(upcoming(feed).map(r=>r.upcomingAge),[47,37,null]);
});
test("dedicated calendar includes plain names; mixed mode skips unrelated appointments",()=>{
    const feed=ics(
        ["SUMMARY:Peter","DTSTART;VALUE=DATE:20270101"],
        ["SUMMARY:Dentist","DTSTART;VALUE=DATE:20270102"],
        ["SUMMARY:Annie","CATEGORIES:Verjaardag","DTSTART;VALUE=DATE:20270103"],
        ["SUMMARY:Meeting birthday committee","DTSTART:20270101T120000Z"]
    );
    assert.deepEqual(upcoming(feed).map(r=>r.record.name),["Annie"]);
    assert.deepEqual(upcoming(feed,"2026-12-31",{mode:"all"}).map(r=>r.record.name),["Peter","Dentist","Annie"]);
    assert.equal(upcoming(feed,"2026-12-31",{allDayOnly:false}).length,2);
});
test("non-recurring events are not invented again, invalid or cancelled events are skipped",()=>{
    const feed=ics(
        ["SUMMARY:Old birthday","DTSTART;VALUE=DATE:20200101"],
        ["SUMMARY:Cancelled birthday","DTSTART;VALUE=DATE:20270101","STATUS:CANCELLED"],
        ["SUMMARY:Impossible birthday","DTSTART;VALUE=DATE:20270231"],
        ["SUMMARY:Next birthday","DTSTART;VALUE=DATE:20270103"]
    );
    assert.deepEqual(upcoming(feed).map(x=>x.record.name),["Next"]);
});
test("yearly rules respect INTERVAL, UNTIL and COUNT",()=>{
    const feed=ics(
        ["SUMMARY:Every other birthday","DTSTART;VALUE=DATE:20250101","RRULE:FREQ=YEARLY;INTERVAL=2"],
        ["SUMMARY:Ended birthday","DTSTART;VALUE=DATE:20240102","RRULE:FREQ=YEARLY;UNTIL=20260102"],
        ["SUMMARY:Count birthday","DTSTART;VALUE=DATE:20240103","RRULE:FREQ=YEARLY;COUNT=3"],
        ["SUMMARY:Still birthday","DTSTART;VALUE=DATE:20250104","RRULE:FREQ=YEARLY;COUNT=3"]
    );
    assert.deepEqual(upcoming(feed).map(x=>x.record.name),["Every other","Still"]);
});
test("excluded and extra dates and cancelled or moved RECURRENCE-ID are respected",()=>{
    const feed=[
        "BEGIN:VCALENDAR","VERSION:2.0",
        "BEGIN:VEVENT","UID:a","SUMMARY:Jan birthday","DTSTART;VALUE=DATE:20000101","RRULE:FREQ=YEARLY","EXDATE;VALUE=DATE:20270101","RDATE;VALUE=DATE:20270105","END:VEVENT",
        "BEGIN:VEVENT","UID:b","SUMMARY:Ben birthday","DTSTART;VALUE=DATE:20000102","RRULE:FREQ=YEARLY","END:VEVENT",
        "BEGIN:VEVENT","UID:b","RECURRENCE-ID;VALUE=DATE:20270102","DTSTART;VALUE=DATE:20270106","SEQUENCE:2","END:VEVENT",
        "BEGIN:VEVENT","UID:c","SUMMARY:Cat birthday","DTSTART;VALUE=DATE:20000103","RRULE:FREQ=YEARLY","END:VEVENT",
        "BEGIN:VEVENT","UID:c","RECURRENCE-ID;VALUE=DATE:20270103","STATUS:CANCELLED","END:VEVENT",
        "END:VCALENDAR"
    ].join("\n");
    assert.deepEqual(upcoming(feed,"2026-12-31",{},30).map(r=>[r.record.name,C.iso(r.next)]),[["Jan","2027-01-05"],["Ben","2027-01-06"]]);
});
test("leap day is determined by the calendar unless explicitly configured",()=>{
    const feed=ics(["SUMMARY:Leap birthday","DTSTART;VALUE=DATE:20000229","RRULE:FREQ=YEARLY","X-BIRTHYEAR:2000"]);
    assert.equal(upcoming(feed,"2027-02-27",{},365).length,0);
    assert.equal(upcoming(feed,"2027-02-27",{leapDayPolicy:"feb28"})[0].daysLeft,1);
    assert.equal(upcoming(feed,"2027-02-27",{leapDayPolicy:"mar1"})[0].daysLeft,2);
    assert.equal(upcoming(feed,"2027-02-27",{},400)[0].upcomingAge,28);
    assert.equal(upcoming(feed,"2027-02-27",{},400)[0].currentAge,26);
});
test("unsupported non-birthday recurrence is flagged, not guessed",()=>{
    const feed=ics(["SUMMARY:Name birthday","DTSTART;VALUE=DATE:20200101","RRULE:FREQ=MONTHLY"],["SUMMARY:Fine birthday","DTSTART;VALUE=DATE:20270102"]);
    const data=extract(feed);
    assert.equal(data.unsupported,1);
    assert.equal(data.birthdays.length,1);
});
test("multiple calendars with same person/date deduplicate; prefer known age; safe names remain literal",()=>{
    const today=d("2026-12-31");
    const rows=C.upcoming([
        {name:" Jan ",date:"2027-01-01",birthYear:null,series:"1"},
        {name:"JAN",date:"2027-01-01",birthYear:1980,series:"2"},
        {name:"<b>Tom</b>",date:"2027-01-02",birthYear:null,series:"3"},
        {name:"Tom",date:"2026-12-30",birthYear:1990,series:"4"}
    ],today);
    assert.equal(rows.length,2);
    assert.equal(rows[0].upcomingAge,47);
    assert.equal(rows[1].record.name,"<b>Tom</b>");
});
test("malformed iCal and HTML responses are rejected; valid empty calendar is accepted",()=>{
    for (const raw of ["<html>login</html>","BEGIN:VCALENDAR\nBEGIN:VEVENT","BEGIN:VCALENDAR\nEND:VEVENT\nEND:VCALENDAR"]) assert.throws(()=>parseICS(raw),/INVALID_ICAL/);
    assert.deepEqual(parseICS("BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR"),[]);
});
test("DST dates remain calendar-day counts",()=>{
    assert.equal(C.upcoming([{name:"Tom",date:"2026-03-30"}],d("2026-03-28"))[0].daysLeft,2);
    assert.equal(C.upcoming([{name:"Tom",date:"2026-10-26"}],d("2026-10-24"))[0].daysLeft,2);
});
test("conflicting birth years across sources leave age blank rather than guessing",()=>{
    const rows=C.upcoming([
        {name:"A",date:"2027-01-01",birthYear:1980},
        {name:"A",date:"2027-01-01",birthYear:1981},
        {name:"A",date:"2027-01-01",birthYear:1980}
    ],d("2026-12-31"));
    assert.equal(rows[0].upcomingAge,null);
});
