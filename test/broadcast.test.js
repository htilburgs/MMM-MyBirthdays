"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const C=require("../lib/birthdays.js");
const today=C.parseDate("2026-12-31");
const event=(name,date,birthYear=null,series)=>({name,date,birthYear,series});
const localDate=stamp=>C.iso(C.todayParts(new Date(stamp)));

test("calendar payload matches documented CALENDAR_EVENTS format; birth years stay private",()=>{
    const result=C.calendarEvents([
        {...event("Joop","2027-09-06"), credentials:"private",uid:"private"},
        {...event("Dunya","2027-09-16",2014), series:"private",url:"private"},
        event("Harm","2026-12-31",1980)
    ],today,{language:"nl"});
    assert.deepEqual(result.map(e=>e.title),["Harm (46)","Joop","Dunya (13)"]);
    for (const e of result) {
        assert.equal(e.calendarName,"Verjaardagen");
        assert.deepEqual(e.symbol,["birthday-cake"]);
        assert.equal(e.color,"#32cd32");
        assert.equal(e.class,"X-MYBIRTHDAYS");
        assert.equal(e.fullDayEvent,true);
        assert.equal(typeof e.startDate,"number");
        assert.equal(typeof e.endDate,"number");
        assert.equal(new Date(e.startDate).getHours(),0);
        assert.equal(new Date(e.endDate).getHours(),0);
        assert.equal(C.serial(C.todayParts(new Date(e.endDate)))-C.serial(C.todayParts(new Date(e.startDate))),1);
    }
    assert.equal(result[0].today,true);
    assert.equal(result[1].today,false);
    assert.equal(localDate(result[2].startDate),"2027-09-16");
    assert.doesNotMatch(JSON.stringify(result),/birthYear|private|credentials|series|uid/);
});
test("broadcast includes every distinct occurrence within horizon, including the next year",()=>{
    const rows=C.calendarEvents([
        event("A","2027-01-01",2000,"same"),event("A","2028-01-01",2000,"same"),
        event("A","2027-01-01",2000,"duplicate"),event("B","2026-12-30"),
        event("Late","2028-01-02"),event("Invalid","2027-02-29"),event("B","2027-01-02")
    ],today,{daysAhead:366});
    assert.deepEqual(rows.map(e=>[e.title,localDate(e.startDate)]),[
        ["A (27)","2027-01-01"],["B","2027-01-02"],["A (28)","2028-01-01"]
    ]);
});
test("unknown and conflicting ages omit age, never invent a value",()=>{
    const rows=C.calendarEvents([
        event("A","2027-01-01",2000),event("A","2027-01-01",2002),
        event("B","2027-01-02",null),event("C","2027-01-02",2028),
        event("D","2027-01-02",2027)
    ],today);
    assert.deepEqual(rows.map(e=>e.title),["A","B","C","D (0)"]);
});
test("custom calendar name, colour and symbol; age independent of display table",()=>{
    const rows=C.calendarEvents([event("<img src=x> Anne & Jan","2027-01-01",2000)],today,{
        calendarName:"Familie",calendarColor:"orange",calendarSymbol:"fa-cake-candles",calendarShowAge:false
    });
    assert.equal(rows[0].title,"‹img src=x› Anne & Jan");
    assert.equal(rows[0].calendarName,"Familie");
    assert.equal(rows[0].color,"orange");
    assert.deepEqual(rows[0].symbol,["cake-candles"]);
    assert.deepEqual(C.calendarEvents([event("A","2027-01-01")],today,{calendarSymbol:[]})[0].symbol,[]);
});
test("all-day events use exclusive local midnight across summer/winter clock changes",()=>{
    const dates=["2027-03-14","2027-03-28","2027-10-31","2027-11-07"];
    for(const date of dates) {
        const [row]=C.calendarEvents([event("A",date)],today);
        assert.equal(localDate(row.startDate),date);
        const next=C.fromSerial(C.serial(C.parseDate(date))+1);
        assert.equal(localDate(row.endDate),C.iso(next));
        // A recipient looking at the next local day must not get a duplicate.
        const nextDayStart=new Date(row.endDate).getTime();
        assert.equal(row.endDate<=nextDayStart,true);
        const duration=(row.endDate-row.startDate)/3600000;
        assert.ok([23,24,25].includes(duration));
        if (process.env.TZ==="Europe/Amsterdam" && date==="2027-03-28") assert.equal(duration,23);
        if (process.env.TZ==="Europe/Amsterdam" && date==="2027-10-31") assert.equal(duration,25);
        if (process.env.TZ==="America/Los_Angeles" && date==="2027-03-14") assert.equal(duration,23);
        if (process.env.TZ==="America/Los_Angeles" && date==="2027-11-07") assert.equal(duration,25);
    }
});
