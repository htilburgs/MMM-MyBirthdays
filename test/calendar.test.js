"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../lib/birthdays.js");
const d = C.parseDate;

test("today appears before tomorrow and before earlier calendar dates", () => {
    const input = [{name:"Tomorrow", date:"1990-01-01"}, {name:"Today", date:"1990-12-31"}, {name:"Yesterday", date:"1990-12-30"}];
    const result = C.sorted(input, d("2026-12-31"));
    assert.deepEqual(result.map(r => [r.record.name, r.daysLeft]), [["Today",0],["Tomorrow",1],["Yesterday",364]]);
    assert.equal(result[0].currentAge, 36);
    assert.equal(result[1].upcomingAge, 37);
    assert.equal(result[1].currentAge, 36);
});

test("calendar days do not depend on DST or timezone conversion", () => {
    assert.equal(C.details({name:"A", date:"1990-03-30"},d("2026-03-28")).daysLeft,2);
    assert.equal(C.details({name:"A", date:"1990-10-26"},d("2026-10-24")).daysLeft,2);
    assert.match(C.formatDate(d("2000-01-01"),"nl"), /01 januari/);
});

test("leap day policy is configurable and next leap day is not normalized into March", () => {
    const person = {name:"A",date:"2000-02-29"};
    assert.equal(C.details(person,d("2027-02-28")).daysLeft,0);
    assert.equal(C.details(person,d("2027-02-28"),{leapDayPolicy:"mar1"}).daysLeft,1);
    assert.deepEqual(C.details(person,d("2027-03-02")).next,d("2028-02-29"));
    assert.equal(C.details(person,d("2028-02-29")).upcomingAge,28);
});

test("invalid dates, invalid shapes and future birthdates are rejected", () => {
    for (const value of ["2026-02-31","1900-02-29","1900-00-01","0000-01-01","2020-01-00","2026-1-01",123,null]) assert.equal(d(value),null);
    assert.deepEqual(d("2000-02-29"), {year:2000,month:2,day:29});
    assert.deepEqual(d("0001-01-01"), {year:1,month:1,day:1});
    for (const list of [[null],[{name:"A",date:"2030-01-01"}],[{name:" ",date:"2000-01-01"}], [{name:"A",date:1}], {name:"A"}]) {
        assert.throws(() => C.validateList(list,d("2026-12-31")));
    }
});

test("legacy date and birthdate schemas normalize without losing names", () => {
    assert.deepEqual(C.validateList([{name:" A ",date:"2000-01-01"},{name:"B",birthdate:"2000-02-02"}]), [
        {name:"A",date:"2000-01-01"},{name:"B",date:"2000-02-02"}
    ]);
    assert.throws(() => C.validateList([{name:"A",date:"2000-01-01",birthdate:"2000-01-02"}]), /CONFLICTING_DATE/);
});

test("sorting keeps same-day birthdays and does not mutate data", () => {
    const input = [{name:"Z",date:"1999-12-31"},{name:"A",date:"1990-12-31"},{name:"B",date:"1994-01-01"}];
    assert.deepEqual(C.sorted(input,d("2026-12-31")).map(r=>r.record.name),["A","Z","B"]);
    assert.equal(input[0].name,"Z");
});

test("language falls back safely; translation path input is not trusted", () => {
    assert.equal(C.language("nl-NL"),"nl");
    assert.equal(C.language("../../anything","de"),"de");
    assert.equal(C.language(123),"en");
});
