"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const calendar = require("./birthdays.js");

function readJson(file) {
    return JSON.parse(fs.readFileSync(file, "utf8"));
}

function atomicWrite(file, text) {
    const temp = path.join(path.dirname(file), "." + path.basename(file) + "." + crypto.randomBytes(12).toString("hex") + ".tmp");
    let fd;
    try {
        fd = fs.openSync(temp, "wx", 0o600);
        fs.writeFileSync(fd, text, "utf8");
        fs.fsyncSync(fd);
        fs.closeSync(fd);
        fd = undefined;
        fs.renameSync(temp, file);
    } finally {
        if (fd !== undefined) fs.closeSync(fd);
        if (fs.existsSync(temp)) fs.unlinkSync(temp);
    }
}

function revision(records) {
    return crypto.createHash("sha256").update(JSON.stringify(records)).digest("hex");
}

class BirthdayStore {
    constructor(directory, legacyFile) {
        this.directory = directory;
        this.file = path.join(directory, "MyBirthdays.json");
        this.legacyFile = legacyFile;
    }

    initialise() {
        fs.mkdirSync(this.directory, { recursive: true, mode: 0o700 });
        fs.chmodSync(this.directory, 0o700);
        if (!fs.existsSync(this.file)) {
            if (this.legacyFile && fs.existsSync(this.legacyFile)) {
                const raw = fs.readFileSync(this.legacyFile, "utf8");
                const validated = calendar.validateList(JSON.parse(raw));
                // Keep the verbatim legacy data outside the web-served module directory.
                const backup = path.join(this.directory, "MyBirthdays.legacy-" + crypto.randomBytes(6).toString("hex") + ".json");
                atomicWrite(backup, raw);
                atomicWrite(this.file, JSON.stringify(validated, null, 2) + "\n");
                fs.unlinkSync(this.legacyFile);
            } else {
                atomicWrite(this.file, "[]\n");
            }
        }
        const data = this.read();
        fs.chmodSync(this.file, 0o600);
        // Remove a legacy copy only if its normalized content matches the new file.
        // This also handles interruption after migration; never discard divergent data.
        if (this.legacyFile && path.resolve(this.legacyFile) !== path.resolve(this.file) && fs.existsSync(this.legacyFile)) {
            const raw = fs.readFileSync(this.legacyFile, "utf8");
            let legacy;
            try { legacy = calendar.validateList(JSON.parse(raw)); } catch (_) { legacy = null; }
            if (legacy && revision(legacy) === data.revision) {
                const backup = path.join(this.directory, "MyBirthdays.legacy-" + crypto.randomBytes(6).toString("hex") + ".json");
                atomicWrite(backup, raw);
                fs.unlinkSync(this.legacyFile);
            } else {
                // Both files contain distinct information: preserve both and require manual resolution.
                const error = new Error("LEGACY_CONFLICT");
                throw error;
            }
        }
        return data;
    }

    read() {
        const raw = readJson(this.file);
        const birthdays = calendar.validateList(raw);
        return { birthdays, revision: revision(birthdays) };
    }

    save(input, expectedRevision) {
        let current;
        try { current = this.read(); } catch (_) { throw new Error("STORAGE_ERROR"); }
        if (typeof expectedRevision !== "string" || current.revision !== expectedRevision) throw new Error("STALE");
        const birthdays = calendar.validateList(input);
        atomicWrite(this.file, JSON.stringify(birthdays, null, 2) + "\n");
        return { birthdays, revision: revision(birthdays) };
    }
}

function loadToken(directory) {
    const file = path.join(directory, "admin-token");
    if (!fs.existsSync(file)) atomicWrite(file, crypto.randomBytes(32).toString("hex") + "\n");
    fs.chmodSync(file, 0o600);
    const token = fs.readFileSync(file, "utf8").trim();
    if (!/^[a-f0-9]{64}$/.test(token)) throw new Error("INVALID_ADMIN_TOKEN");
    return token;
}

function authorized(header, token) {
    if (typeof header !== "string" || typeof token !== "string") return false;
    const expected = Buffer.from("Bearer " + token);
    const supplied = Buffer.from(header);
    return expected.length === supplied.length && crypto.timingSafeEqual(expected, supplied);
}

module.exports = { BirthdayStore, atomicWrite, loadToken, authorized, revision };
