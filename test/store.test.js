"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const {BirthdayStore, loadToken, authorized} = require("../lib/store.js");

function fixture(t) {
    const temp = fs.mkdtempSync(path.join(os.tmpdir(),"mybirthdays-test-"));
    t.after(() => fs.rmSync(temp,{recursive:true,force:true}));
    return {directory:path.join(temp,"private"), legacy:path.join(temp,"MyBirthdays.json")};
}
const example = [{name:"A",date:"2000-01-01"}];

test("new store initializes empty; saves canonical data and survives restart", t => {
    const f = fixture(t);
    const store = new BirthdayStore(f.directory,f.legacy);
    const initial = store.initialise();
    assert.deepEqual(initial.birthdays,[]);
    const written = store.save(example,initial.revision);
    assert.notEqual(written.revision,initial.revision);
    assert.deepEqual(new BirthdayStore(f.directory,f.legacy).initialise(),written);
    assert.equal(fs.statSync(store.file).mode & 0o777,0o600);
    assert.equal(fs.statSync(f.directory).mode & 0o777,0o700);
});

test("legacy migration preserves both schemas, makes a byte-exact private backup and removes public copy", t => {
    const f = fixture(t);
    const legacy = JSON.stringify([{name:"A",date:"2000-01-01"},{name:"B",birthdate:"2001-02-02"}],null,4);
    fs.writeFileSync(f.legacy,legacy);
    const store = new BirthdayStore(f.directory,f.legacy);
    assert.deepEqual(store.initialise().birthdays,[...example,{name:"B",date:"2001-02-02"}]);
    const backups = fs.readdirSync(f.directory).filter(n=>n.startsWith("MyBirthdays.legacy-"));
    assert.equal(backups.length,1);
    assert.equal(fs.readFileSync(path.join(f.directory,backups[0]),"utf8"),legacy);
    assert.equal(fs.existsSync(f.legacy),false);
    assert.equal(store.initialise().birthdays.length,2);
});

test("corrupted legacy file never gets silently replaced", t => {
    const f = fixture(t);
    fs.writeFileSync(f.legacy,"{broken");
    const store = new BirthdayStore(f.directory,f.legacy);
    assert.throws(() => store.initialise());
    assert.equal(fs.readFileSync(f.legacy,"utf8"),"{broken");
    assert.equal(fs.existsSync(store.file),false);
});

test("divergent legacy and private data are not discarded", t => {
    const f = fixture(t);
    const store = new BirthdayStore(f.directory,f.legacy);
    const empty = store.initialise();
    store.save(example,empty.revision);
    fs.writeFileSync(f.legacy,JSON.stringify([{name:"Different",birthdate:"2000-01-01"}]));
    assert.throws(() => store.initialise(),/LEGACY_CONFLICT/);
    assert.equal(fs.existsSync(f.legacy),true);
    assert.deepEqual(store.read().birthdays,example);
});

test("invalid input and stale edits never overwrite committed records", t => {
    const f = fixture(t);
    const store = new BirthdayStore(f.directory,f.legacy);
    const first = store.initialise();
    const saved = store.save(example,first.revision);
    assert.throws(() => store.save([],first.revision),/STALE/);
    assert.throws(() => store.save([{name:"B",date:"2000-02-31"}],saved.revision),/INVALID_DATE/);
    assert.deepEqual(store.read(),saved);
});

test("incomplete or corrupt storage is not overwritten by an edit", t => {
    const f = fixture(t);
    const store = new BirthdayStore(f.directory,f.legacy);
    const data = store.initialise();
    fs.writeFileSync(store.file,"{}");
    assert.throws(() => store.save(example,data.revision),/STORAGE_ERROR/);
    assert.equal(fs.readFileSync(store.file,"utf8"),"{}");
});

test("admin key is random, stable, private and only exact token authorizes", t => {
    const f = fixture(t);
    new BirthdayStore(f.directory,f.legacy).initialise();
    const token = loadToken(f.directory);
    assert.match(token,/^[a-f0-9]{64}$/);
    assert.equal(loadToken(f.directory),token);
    assert.equal(fs.statSync(path.join(f.directory,"admin-token")).mode & 0o777,0o600);
    assert.equal(authorized("Bearer "+token,token),true);
    for (const header of [undefined,token,"Bearer wrong","Bearer "+token+"x"]) assert.equal(authorized(header,token),false);
});
