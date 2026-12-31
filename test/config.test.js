"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const os=require("node:os");
const {configPath,selectModuleConfig,readMirrorConfig}=require("../lib/config.js");
const EXAMPLE="webcal://example.invalid/birthdays.ics";
function fixture(t) {
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),"mmm-birthdays-config-"));
    t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
    fs.mkdirSync(path.join(dir,"config"));
    const moduleDirectory=path.join(dir,"modules","MMM-MyBirthdays");
    fs.mkdirSync(moduleDirectory,{recursive:true});
    return {dir,moduleDirectory};
}
test("reads standard MagicMirror config.js, ignoring other modules",t=>{
    const {dir,moduleDirectory}=fixture(t);
    const file=path.join(dir,"config","config.js");
    fs.writeFileSync(file,`
        const config = {
            modules: [
                {module: "calendar",config: {calendars: [{url:"https://other.invalid/private.ics"}]}},
                {module: "MMM-MyBirthdays",config: {refreshInterval: 30*60*1000, daysAhead:90, calendars:[{url:"${EXAMPLE}",mode:"all"}]}}
            ]
        };
        if (typeof module !== "undefined") module.exports = config;
    `);
    const data=readMirrorConfig(moduleDirectory);
    assert.equal(data.calendars.length,1);
    assert.equal(data.calendars[0].url,"https://example.invalid/birthdays.ics");
    assert.equal(data.refreshInterval,1800000);
    assert.equal(data.daysAhead,90);
    assert.equal(data.calendars[0].mode,"all");
});
test("alternate MM_CONFIG_FILE path resolves relative to root; absolute path is supported",t=>{
    const {dir,moduleDirectory}=fixture(t);
    const file=path.join(dir,"config","config2.js");
    fs.writeFileSync(file,'module.exports={modules:[{module:"MMM-MyBirthdays",config:{calendars:[{url:"https://example.invalid/two.ics"}]}}]}');
    assert.equal(configPath(moduleDirectory,{configFile:"config/config2.js"}),file);
    assert.equal(configPath(moduleDirectory,{configFile:file}),file);
    assert.equal(readMirrorConfig(moduleDirectory,{rootPath:dir,configFile:"config/config2.js"}).calendars[0].url,"https://example.invalid/two.ics");
});
test("selects first enabled module and validates defaults; disabled and absent modules have no feeds",()=>{
    const entries=[
        {module:"MMM-MyBirthdays",disabled:true,config:{calendars:[{url:"invalid"}]}},
        {module:"MMM-MyBirthdays",config:{calendars:[{url:EXAMPLE}]}},
        {module:"MMM-MyBirthdays",config:{calendars:[{url:"https://example.invalid/another.ics"}]}}
    ];
    const data=selectModuleConfig({modules:entries});
    assert.equal(data.calendars.length,1);
    assert.equal(data.calendars[0].url,"https://example.invalid/birthdays.ics");
    assert.equal(data.refreshInterval,3600000);
    assert.equal(data.daysAhead,366);
    assert.deepEqual(selectModuleConfig({modules:[entries[0]]}).calendars,[]);
    assert.deepEqual(selectModuleConfig({modules:[{module:"MMM-MyBirthdays"}]}).calendars,[]);
    assert.deepEqual(selectModuleConfig({modules:[]}).calendars,[]);
});
test("invalid sources and config exceptions are rejected; exception does not expose a URL",t=>{
    const {dir,moduleDirectory}=fixture(t);
    const file=path.join(dir,"config","config.js");
    fs.writeFileSync(file,'throw new Error("https://example.invalid/secret-token.ics");');
    assert.throws(()=>readMirrorConfig(moduleDirectory),/^Error: MIRROR_CONFIG_READ_FAILED$/);
    assert.throws(()=>selectModuleConfig({modules:[{module:"MMM-MyBirthdays",config:{calendars:[{url:"file:///etc/passwd"}]}}]}),/INVALID_URL/);
    assert.throws(()=>selectModuleConfig({}),/INVALID_MIRROR_CONFIG/);
});
