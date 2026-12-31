"use strict";

const path=require("node:path");
const {readMirrorConfig}=require("../lib/config.js");
const {loadICloudContacts}=require("../lib/icloud.js");

(async()=>{
    try{
        const settings=readMirrorConfig(path.resolve(__dirname,".."),{configFile:process.env.MM_CONFIG_FILE});
        if(!settings.icloudContacts.enabled)throw new Error("CONTACTS_NOT_ENABLED");
        const contacts=await loadICloudContacts(settings.icloudContacts);
        const known=contacts.filter(c=>c.birthYear!==null).length;
        console.log("iCloud Contacts: connection successful.");
        console.log("Birthdays:",contacts.length,"| Known birth years:",known,"| Unknown birth years:",contacts.length-known);
        const filter=process.argv.slice(2).map(s=>s.trim().toLocaleLowerCase("nl")).filter(Boolean);
        if(filter.length){
            for(const person of contacts.filter(c=>filter.some(s=>[c.fullName,c.givenName].some(name=>name.toLocaleLowerCase("nl").includes(s))))){
                const date=String(person.day).padStart(2,"0")+"-"+String(person.month).padStart(2,"0");
                console.log(person.fullName+": "+date+"-"+(person.birthYear??"—"));
            }
        }
        // No URLs, credentials, IDs, email addresses, or raw vCards printed.
    }catch(error){
        const code=/^(?:[A-Z_]+|DAV_HTTP_\d{3})$/.test(error.message)?error.message:"CONTACTS_CHECK_FAILED";
        console.error("iCloud Contacts:",code);
        process.exitCode=1;
    }
})();
