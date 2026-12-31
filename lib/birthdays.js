/* Shared calendar logic (Node.js and browser). */
(function (root, factory) {
    "use strict";
    if (typeof module === "object" && module.exports && typeof document === "undefined") module.exports = factory();
    else root.MyBirthdaysCalendar = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
    "use strict";
    const DAY = 86400000;
    const LANGUAGES = ["en", "nl", "de", "fr"];
    const MAX_RECORDS = 5000;
    const MAX_NAME = 120;

    function language(value, fallback = "en") {
        const code = typeof value === "string" ? value.toLowerCase().split(/[-_]/)[0] : "";
        return LANGUAGES.includes(code) ? code : (LANGUAGES.includes(fallback) ? fallback : "en");
    }

    function leap(year) {
        return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    }

    function daysInMonth(year, month) {
        return [31, leap(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
    }

    function parseDate(value) {
        if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
        const [year, month, day] = value.split("-").map(Number);
        if (year < 1 || month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null;
        return { year, month, day };
    }

    // Work in calendar days, not elapsed local hours; DST cannot affect the count.
    function utcDate(parts) {
        const date = new Date(0);
        date.setUTCFullYear(parts.year, parts.month - 1, parts.day);
        return date;
    }

    function serial(parts) {
        return utcDate(parts).getTime() / DAY;
    }

    function todayParts(now = new Date()) {
        return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
    }

    function iso(parts) {
        return [String(parts.year).padStart(4, "0"), String(parts.month).padStart(2, "0"), String(parts.day).padStart(2, "0")].join("-");
    }

    function occurrence(birth, year, policy = "feb28") {
        if (birth.month === 2 && birth.day === 29 && !leap(year)) {
            return policy === "mar1" ? { year, month: 3, day: 1 } : { year, month: 2, day: 28 };
        }
        return { year, month: birth.month, day: birth.day };
    }

    function details(record, today = todayParts(), options = {}) {
        const birth = parseDate(record && record.date);
        if (!birth || serial(birth) > serial(today)) return null;
        const policy = options.leapDayPolicy === "mar1" ? "mar1" : "feb28";
        const thisYear = occurrence(birth, today.year, policy);
        const passed = serial(thisYear) < serial(today);
        const next = passed ? occurrence(birth, today.year + 1, policy) : thisYear;
        const currentAge = today.year - birth.year - (serial(thisYear) > serial(today) ? 1 : 0);
        const upcomingAge = next.year - birth.year;
        return { record, next, birth, currentAge, upcomingAge, daysLeft: serial(next) - serial(today) };
    }

    function sorted(records, today = todayParts(), options = {}) {
        return (Array.isArray(records) ? records : []).map(record => details(record, today, options))
            .filter(Boolean)
            .sort((a, b) => a.daysLeft - b.daysLeft || a.record.name.localeCompare(b.record.name, language(options.language)));
    }

    function formatDate(parts, locale) {
        return new Intl.DateTimeFormat(language(locale), { day: "2-digit", month: "long", timeZone: "UTC" })
            .format(utcDate(parts));
    }

    function validateList(input, today = todayParts()) {
        if (!Array.isArray(input)) throw new Error("NOT_ARRAY");
        if (input.length > MAX_RECORDS) throw new Error("TOO_MANY");
        return input.map((record, index) => {
            const fail = code => { const error = new Error(code); error.index = index; throw error; };
            if (!record || typeof record !== "object" || Array.isArray(record)) fail("INVALID_RECORD");
            const name = typeof record.name === "string" ? record.name.trim() : "";
            if (!name || name.length > MAX_NAME || /[\u0000-\u001f\u007f]/.test(name)) fail("INVALID_NAME");
            const date = record.date === undefined ? record.birthdate : record.date;
            if (record.date !== undefined && record.birthdate !== undefined && record.date !== record.birthdate) fail("CONFLICTING_DATE");
            const parsed = parseDate(date);
            if (!parsed || serial(parsed) > serial(today)) fail("INVALID_DATE");
            return { name, date };
        });
    }

    return { LANGUAGES, MAX_RECORDS, MAX_NAME, language, parseDate, todayParts, iso, details, sorted, formatDate, validateList };
});
