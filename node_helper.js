"use strict";

const NodeHelper=require("node_helper");
const C=require("./lib/birthdays.js");
const {FeedManager}=require("./lib/feeds.js");
const {readMirrorConfig}=require("./lib/config.js");

module.exports=NodeHelper.create({
    start() {
        this.translations=Object.fromEntries(C.LANGUAGES.map(lang=>[lang,require("./translations/"+lang+".json")]));
        this.manager=null;
        this.timer=null;
        this.stopped=false;
        try {
            const settings=readMirrorConfig(__dirname,{
                rootPath:typeof global.root_path==="string" && global.root_path ? global.root_path : undefined,
                configFile:process.env.MM_CONFIG_FILE
            });
            this.manager=new FeedManager(settings);
            if (settings.calendars.length || settings.icloudContacts?.enabled) {
                this.refreshCalendars();
                this.timer=setInterval(()=>this.refreshCalendars(),settings.refreshInterval);
                if (this.timer.unref) this.timer.unref();
            }
            console.log("[MMM-MyBirthdays] Configured iCal calendars: "+settings.calendars.length+"; iCloud Contacts "+(settings.icloudContacts?.enabled?"enabled":"disabled"));
        } catch (_) {
            console.error("[MMM-MyBirthdays] Invalid source configuration. Check MMM-MyBirthdays in MagicMirror config.js (no passwords in config.js).");
        }
    },
    stop() {
        this.stopped=true;
        if (this.timer) clearInterval(this.timer);
        this.timer=null;
    },
    async refreshCalendars() {
        try {
            await this.manager.refresh();
            // Do not include source URLs in module notifications or logs.
            for (const state of this.manager.states) if (state.error)
                console.warn("[MMM-MyBirthdays] Calendar refresh failed ("+state.error+").");
            if (this.manager.contacts?.error) console.warn("[MMM-MyBirthdays] iCloud Contacts refresh failed ("+this.manager.contacts.error+").");
            if (!this.stopped) this.publish();
        } catch (_) {
            console.error("[MMM-MyBirthdays] Calendar refresh failed.");
        }
    },
    publish() {
        const snapshot=this.manager?this.manager.snapshot(C.todayParts()):{birthdays:[],daysAhead:366,status:"configError",unsupported:0};
        this.sendSocketNotification("BIRTHDAYS_LOADED",{...snapshot,translations:this.translations});
    },
    socketNotificationReceived(notification) {
        // No URL or network request settings are accepted from the browser.
        // This request only returns previously loaded data.
        if (notification==="LOAD_BIRTHDAYS") this.publish();
    }
});
