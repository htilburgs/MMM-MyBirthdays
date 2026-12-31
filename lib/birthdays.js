/* Calendar-day utilities shared by Node.js and the MagicMirror browser. */
(function (root, factory) {
    "use strict";
    const api = factory();
    if (typeof module === "object" && module.exports && typeof document === "undefined") module.exports = api;
    else root.MyBirthdaysCalendar = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
    "use strict";
    const DAY = 86400000;
    const LANGUAGES = ["en", "nl", "de", "fr"];
    function language(value, fallback = "en") {
        const lang = typeof value === "string" ? value.toLowerCase().split(/[-_]/)[0] : "";
        return LANGUAGES.includes(lang) ? lang : LANGUAGES.includes(fallback) ? fallback : "en";
    }
    function leap(year) { return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0); }
    function daysInMonth(year, month) { return [31, leap(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1]; }
    function parseDate(value) {
        if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
        const [year, month, day] = value.split("-").map(Number);
        return year >= 1 && month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(year, month) ? { year, month, day } : null;
    }
    function utcDate(parts) {
        const date = new Date(0);
        date.setUTCFullYear(parts.year, parts.month - 1, parts.day);
        return date;
    }
    function serial(parts) { return utcDate(parts).getTime() / DAY; }
    function fromSerial(day) {
        const date = new Date(day * DAY);
        return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
    }
    function todayParts(now = new Date()) { return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() }; }
    function iso(parts) {
        return [String(parts.year).padStart(4,"0"),String(parts.month).padStart(2,"0"),String(parts.day).padStart(2,"0")].join("-");
    }
    function formatDate(parts, locale) {
        return new Intl.DateTimeFormat(language(locale), { day:"2-digit", month:"long", timeZone:"UTC" }).format(utcDate(parts));
    }
    function key(name) { return name.normalize("NFKC").trim().replace(/\s+/gu," ").toLocaleLowerCase("en"); }
    function upcoming(events, today = todayParts(), options = {}) {
        const horizon = Number.isSafeInteger(options.daysAhead) && options.daysAhead > 0 ? options.daysAhead : 366;
        const todaySerial = serial(today);
        const unique = new Map();
        for (const event of Array.isArray(events) ? events : []) {
            if (!event || typeof event.name !== "string" || !event.name.trim()) continue;
            const next = parseDate(event.date);
            if (!next) continue;
            const daysLeft = serial(next) - todaySerial;
            if (daysLeft < 0 || daysLeft > horizon) continue;
            const birthYear = Number.isInteger(event.birthYear) && event.birthYear > 0 && event.birthYear <= next.year ? event.birthYear : null;
            const upcomingAge = birthYear === null ? null : next.year - birthYear;
            const beforeBirthday = today.month < next.month || (today.month === next.month && today.day < next.day);
            const currentAge = birthYear === null ? null : Math.max(0, today.year - birthYear - (beforeBirthday ? 1 : 0));
            const id = key(event.name) + "|" + next.month + "|" + next.day;
            const previous = unique.get(id);
            const item = { record: event, next, daysLeft, currentAge, upcomingAge };
            // Same name and calendar date from several feeds: keep the earliest,
            // preferring a known age only if the occurrence date is the same.
            if (!previous || daysLeft < previous.daysLeft) unique.set(id, item);
            else if (daysLeft === previous.daysLeft && !previous.ageConflict) {
                if (previous.upcomingAge === null && upcomingAge !== null) unique.set(id, item);
                else if (previous.upcomingAge !== null && upcomingAge !== null && previous.upcomingAge !== upcomingAge) {
                    unique.set(id, { ...previous, upcomingAge:null, currentAge:null, ageConflict:true });
                }
            }
        }
        // A series can contain dates on more than one day (e.g. an override).
        const list = [...unique.values()].sort((a,b) => a.daysLeft - b.daysLeft || a.record.name.localeCompare(b.record.name, language(options.language)));
        const series = new Set();
        return list.filter(item => {
            if (!item.record.series) return true;
            if (series.has(item.record.series)) return false;
            series.add(item.record.series);
            return true;
        });
    }
    return { LANGUAGES, language, leap, daysInMonth, parseDate, serial, fromSerial, todayParts, iso, formatDate, upcoming };
});
