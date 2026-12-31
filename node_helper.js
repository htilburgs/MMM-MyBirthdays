"use strict";

const NodeHelper = require("node_helper");
const express = require("express");
const path = require("node:path");
const os = require("node:os");
const calendar = require("./lib/birthdays.js");
const { BirthdayStore, loadToken, authorized } = require("./lib/store.js");

const PREFIX = "/mybirthdays";
const ERROR_CODES = new Set(["NOT_ARRAY", "TOO_MANY", "INVALID_RECORD", "INVALID_NAME", "INVALID_DATE", "CONFLICTING_DATE"]);

module.exports = NodeHelper.create({
    start() {
        this.translations = Object.fromEntries(calendar.LANGUAGES.map(lang => [
            lang, require("./translations/" + lang + ".json")
        ]));
        this.mirrorLanguage = calendar.language(global.config && global.config.language);
        this.languageKnown = !!(global.config && global.config.language);
        this.leapDayPolicy = "feb28";
        this.showUpcomingAge = true;
        this.preferencesKnown = false;
        this.dataDirectory = path.join(os.homedir(), ".config", "MMM-MyBirthdays");
        this.store = new BirthdayStore(this.dataDirectory, path.join(__dirname, "MyBirthdays.json"));
        this.ready = false;
        try {
            this.store.initialise();
            this.token = loadToken(this.dataDirectory);
            this.ready = true;
            console.log("[MMM-MyBirthdays] Started. Manage at " + PREFIX + "/. Admin key file: " + path.join(this.dataDirectory, "admin-token"));
        } catch (error) {
            // Do not wipe unreadable or conflicting original records.
            console.error("[MMM-MyBirthdays] Storage initialization failed:", error.message);
        }
        this.registerRoutes();
    },

    publishBirthdays(data) {
        this.sendSocketNotification("BIRTHDAYS_LOADED", { birthdays: data.birthdays, translations: this.translations });
    },

    sendBirthdays() {
        if (!this.ready) {
            this.sendSocketNotification("BIRTHDAYS_ERROR", { translations: this.translations });
            return;
        }
        try {
            this.publishBirthdays(this.store.read());
        } catch (error) {
            console.error("[MMM-MyBirthdays] Unable to read data:", error.message);
            this.sendSocketNotification("BIRTHDAYS_ERROR", { translations: this.translations });
        }
    },

    socketNotificationReceived(notification, payload) {
        if (notification !== "LOAD_BIRTHDAYS") return;
        // The helper is shared by all instances; display options stay on each client.
        // The first instance supplies management-page preferences only.
        if (!this.preferencesKnown && payload && typeof payload === "object") {
            if (typeof payload.mirrorLanguage === "string") {
                this.mirrorLanguage = calendar.language(payload.mirrorLanguage, this.mirrorLanguage);
                this.languageKnown = true;
            }
            this.leapDayPolicy = payload.leapDayPolicy === "mar1" ? "mar1" : "feb28";
            this.showUpcomingAge = payload.showUpcomingAge !== false;
            this.preferencesKnown = true;
        }
        this.sendBirthdays();
    },

    registerRoutes() {
        const app = this.expressApp;
        if (!app) {
            console.error("[MMM-MyBirthdays] Express app unavailable");
            return;
        }
        const router = express.Router();
        router.use((req, res, next) => {
            res.set("Cache-Control", "no-store");
            res.set("X-Content-Type-Options", "nosniff");
            res.set("Referrer-Policy", "no-referrer");
            res.set("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
            next();
        });

        router.get("/api/settings", (req, res) => {
            const detected = calendar.language(req.acceptsLanguages(...calendar.LANGUAGES) || "en");
            const language = this.languageKnown ? this.mirrorLanguage : detected;
            res.json({ language, translations: this.translations[language], showUpcomingAge: this.showUpcomingAge, leapDayPolicy: this.leapDayPolicy });
        });

        const requireAuth = (req, res, next) => {
            if (!this.ready) return res.status(503).json({ error: "STORAGE_ERROR" });
            if (!authorized(req.get("authorization"), this.token)) return res.status(401).json({ error: "UNAUTHORIZED" });
            next();
        };

        router.get("/api/birthdays", requireAuth, (req, res) => {
            try { res.json(this.store.read()); }
            catch (error) {
                console.error("[MMM-MyBirthdays] Unable to read data:", error.message);
                res.status(503).json({ error: "STORAGE_ERROR" });
            }
        });

        router.post("/api/birthdays", requireAuth, express.json({ limit: "2mb", strict: true }), (req, res) => {
            if (!req.is("application/json") || !req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
                return res.status(400).json({ error: "INVALID_DATA" });
            }
            let data;
            try {
                data = this.store.save(req.body.birthdays, req.body.revision);
            } catch (error) {
                if (error.message === "STALE") return res.status(409).json({ error: "STALE" });
                if (ERROR_CODES.has(error.message)) return res.status(400).json({ error: error.message, index: error.index });
                console.error("[MMM-MyBirthdays] Save failed:", error.message);
                return res.status(503).json({ error: "STORAGE_ERROR" });
            }
            res.json(data);
            this.publishBirthdays(data);
        });
        router.get("/birthdays.js", (req, res) => res.sendFile(path.join(__dirname, "lib", "birthdays.js")));
        router.use(express.static(path.join(__dirname, "public"), { index: "index.html", dotfiles: "deny" }));
        router.use((error, req, res, next) => {
            if (res.headersSent) return next(error);
            res.status(error.type === "entity.too.large" ? 413 : 400).json({ error: "INVALID_DATA" });
        });
        // Canonical slash ensures relative assets work on both old and new bookmarks.
        app.get(PREFIX, (req, res, next) => {
            if (req.path.endsWith("/")) return next();
            res.redirect(302, PREFIX + "/");
        });
        app.use(PREFIX, router);
    }
});
