/* global MyBirthdaysCalendar */
"use strict";

const C = MyBirthdaysCalendar;
const $ = id => document.getElementById(id);
let token = "";
let records = [];
let revision = null;
let editing = null;
let busy = false;
let stale = false;
let locale = "en";
let preferences = { showUpcomingAge: true, leapDayPolicy: "feb28" };
let t = {};

const tr = (key, fallback = key) => t[key] || fallback;

function status(message, error = false) {
    $("status").textContent = message;
    $("status").classList.toggle("error", error);
}

function setBusy(next) {
    busy = next;
    for (const element of document.querySelectorAll("button, #key, #name, #birthdate")) element.disabled = busy;
    $("save-button").disabled = busy || stale;
    for (const button of $("list").querySelectorAll("button")) button.disabled = busy || stale;
}

function applyTranslations() {
    document.documentElement.lang = locale;
    document.title = tr("manage", "Manage birthdays");
    const labels = {
        "page-title": ["manage", "Manage birthdays"], "logout": ["lock", "Lock"],
        "key-label": ["key", "Admin key"], "key-hint": ["keyHint", "Find the key in ~/.config/MMM-MyBirthdays/admin-token on the MagicMirror server."],
        "login-button": ["unlock", "Unlock"], "name-label": ["B_Name", "Name"], "date-label": ["B_Date", "Birthdate"],
        "cancel-button": ["cancel", "Cancel"], "search-label": ["search", "Search"], "reload": ["refresh", "Refresh"],
        "col-name": ["B_Name", "Name"], "col-age": ["B_Age", "Age"], "col-date": ["B_Date", "Birthdate"],
        "col-days": ["B_Days", "Days"], "col-actions": ["actions", "Actions"]
    };
    for (const [id, args] of Object.entries(labels)) $(id).textContent = tr(...args);
    setEditHeading();
}

function setEditHeading() {
    $("editor-heading").textContent = editing === null ? tr("addTitle", "Add birthday") : tr("editTitle", "Edit birthday");
    $("save-button").textContent = editing === null ? tr("add", "Add") : tr("save", "Save");
    $("cancel-button").hidden = editing === null;
}

function resetEditor() {
    editing = null;
    $("birthday-form").reset();
    setEditHeading();
}

function lock(message = "") {
    token = "";
    revision = null;
    records = [];
    stale = false;
    resetEditor();
    $("list").replaceChildren();
    $("key").value = "";
    $("search").value = "";
    $("login-panel").hidden = false;
    $("editor-panel").hidden = true;
    $("logout").hidden = true;
    status(message, Boolean(message));
}

async function request(method, body) {
    const headers = { Authorization: "Bearer " + token, Accept: "application/json" };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    let response;
    try {
        response = await fetch("api/birthdays", { method, headers, body: body === undefined ? undefined : JSON.stringify(body), cache: "no-store" });
    } catch (_) {
        throw new Error("NETWORK");
    }
    let result;
    try { result = await response.json(); } catch (_) { throw new Error("NETWORK"); }
    if (!response.ok) throw new Error(result.error || "NETWORK");
    return result;
}

function errorMessage(code) {
    const keys = {
        UNAUTHORIZED: ["unauthorized", "Invalid admin key."],
        STORAGE_ERROR: ["storageError", "Unable to load or save birthdays. Check the MagicMirror log."],
        STALE: ["stale", "The list has changed on another device. Refresh before editing again."],
        INVALID_NAME: ["invalidName", "Enter a valid name (maximum 120 characters)."],
        INVALID_DATE: ["invalidDate", "Enter a valid birthdate that is not in the future."],
        TOO_MANY: ["tooMany", "The maximum is 5000 birthdays."],
        NETWORK: ["network", "Could not reach MagicMirror. Check the connection."]
    };
    return tr(...(keys[code] || ["invalidData", "The supplied data is invalid."]));
}

function handleError(error) {
    if (error.message === "UNAUTHORIZED") return lock(errorMessage(error.message));
    if (error.message === "STALE") stale = true;
    status(errorMessage(error.message), true);
}

function setData(data) {
    if (!Array.isArray(data.birthdays) || typeof data.revision !== "string") throw new Error("NETWORK");
    records = data.birthdays;
    revision = data.revision;
    stale = false;
}

function cell(row, value, label) {
    const td = document.createElement("td");
    td.textContent = String(value);
    if (label) td.dataset.label = label;
    row.appendChild(td);
    return td;
}

function action(parent, label, handler, className) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.className = className;
    button.disabled = busy || stale;
    button.addEventListener("click", handler);
    parent.appendChild(button);
}

function render() {
    $("birthdate").max = C.iso(C.todayParts());
    const all = C.sorted(records, C.todayParts(), { ...preferences, language: locale });
    const search = $("search").value.trim().toLocaleLowerCase(locale);
    const visible = all.filter(item => item.record.name.toLocaleLowerCase(locale).includes(search));
    const list = $("list");
    list.replaceChildren();
    for (const item of visible) {
        const index = records.indexOf(item.record);
        const row = document.createElement("tr");
        if (all.length && item.daysLeft === all[0].daysLeft) row.classList.add("upcoming");
        cell(row, item.record.name);
        cell(row, preferences.showUpcomingAge ? item.upcomingAge : item.currentAge, tr("B_Age", "Age"));
        cell(row, item.record.date, tr("B_Date", "Birthdate"));
        cell(row, item.daysLeft === 0 ? "🎂" : item.daysLeft, tr("B_Days", "Days"));
        const actions = document.createElement("td");
        actions.className = "actions";
        action(actions, tr("edit", "Edit"), () => editRecord(index), "secondary");
        action(actions, tr("delete", "Delete"), () => removeRecord(index), "danger");
        row.appendChild(actions);
        list.appendChild(row);
    }
    $("count").textContent = tr("count", "{shown} of {total}").replace("{shown}", visible.length).replace("{total}", records.length);
    $("empty").hidden = visible.length > 0;
    $("empty").textContent = records.length ? tr("noResults", "No matching birthdays") : tr("empty", "No birthdays");
}

function editRecord(index) {
    if (busy || stale || !records[index]) return;
    editing = index;
    $("name").value = records[index].name;
    $("birthdate").value = records[index].date;
    setEditHeading();
    $("name").focus();
}

async function saveRecords(next) {
    if (busy || stale) return false;
    setBusy(true);
    try {
        const normalized = C.validateList(next);
        setData(await request("POST", { birthdays: normalized, revision }));
        resetEditor();
        status(tr("saved", "Birthdays saved."));
        return true;
    } catch (error) {
        handleError(error);
        return false;
    } finally {
        render();
        setBusy(false);
    }
}

async function removeRecord(index) {
    if (busy || stale || !records[index]) return;
    if (!window.confirm(tr("confirmDelete", "Delete {name}?").replace("{name}", records[index].name))) return;
    await saveRecords(records.filter((_, i) => i !== index));
}

$("login-form").addEventListener("submit", async event => {
    event.preventDefault();
    if (busy) return;
    token = $("key").value.trim();
    setBusy(true);
    try {
        setData(await request("GET"));
        $("key").value = "";
        $("login-panel").hidden = true;
        $("editor-panel").hidden = false;
        $("logout").hidden = false;
        status("");
        render();
    } catch (error) {
        lock(errorMessage(error.message));
    } finally {
        setBusy(false);
    }
});

$("birthday-form").addEventListener("submit", async event => {
    event.preventDefault();
    if (busy || stale) return;
    const record = { name: $("name").value.trim(), date: $("birthdate").value };
    const next = records.slice();
    if (editing === null) next.push(record);
    else next[editing] = record;
    await saveRecords(next);
});

$("reload").addEventListener("click", async () => {
    if (busy) return;
    setBusy(true);
    try {
        setData(await request("GET"));
        resetEditor();
        status(tr("refreshed", "List refreshed."));
        render();
    } catch (error) { handleError(error); }
    finally { setBusy(false); }
});
$("cancel-button").addEventListener("click", resetEditor);
$("search").addEventListener("input", render);
$("logout").addEventListener("click", () => lock());
setInterval(() => { if (token && !busy) render(); }, 60000);

(async () => {
    try {
        const response = await fetch("api/settings", { cache: "no-store" });
        if (!response.ok) throw new Error("NETWORK");
        const settings = await response.json();
        locale = C.language(settings.language, C.language(navigator.language));
        t = settings.translations || {};
        preferences = { showUpcomingAge: settings.showUpcomingAge !== false, leapDayPolicy: settings.leapDayPolicy };
    } catch (_) {
        locale = "en";
        status(errorMessage("NETWORK"), true);
    }
    applyTranslations();
    $("birthdate").max = C.iso(C.todayParts());
})();
