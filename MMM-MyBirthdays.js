/* global Module, MyBirthdaysCalendar */
Module.register("MMM-MyBirthdays", {
    defaults: {
        calendars: [],
        icloudContacts: { enabled: false },
        refreshInterval: 3600000,
        daysAhead: 366,
        maxItems: 5,
        layout: "table",
        modernRowPadding: 2,
        modernShowIcon: true,
        modernShowDividers: true,
        modernMutedColor: "#999999",
        modernTodayColor: "#32cd32",
        showColumnHeaders: true,
        showAge: true,
        showUpcomingAge: true,
        showDate: true,
        showDays: true,
        highlightUpcoming: true,
        highlightColor: "#ffd700",
        birthdayIcon: "🎂",
        broadcastCalendarEvents: false,
        calendarName: "Verjaardagen",
        calendarColor: "#32cd32",
        calendarSymbol: "birthday-cake",
        calendarShowAge: true,
        fontSize: "16px",
        updateInterval: 60000,
        language: null
    },

    getScripts() {
        return [this.file("lib/birthdays.js")];
    },

    getStyles() {
        return ["MMM-MyBirthdays.css"];
    },

    start() {
        this.birthdays = [];
        this.translations = {};
        this.loaded = false;
        this.sourceStatus = "loading";
        this.daysAhead = 366;
        this.unsupported = 0;
        this.lastDay = MyBirthdaysCalendar.iso(MyBirthdaysCalendar.todayParts());
        this.isSuspended = false;
        this.hasBroadcast = false;
        this.requestedAt = null;
        this.requestData();
        this.startTimer();
    },

    mirrorLanguage() {
        const current = typeof config !== "undefined" ? config : window.config;
        return MyBirthdaysCalendar.language(current && current.language);
    },

    displayLanguage() {
        return MyBirthdaysCalendar.language(this.config.language || this.mirrorLanguage(), this.mirrorLanguage());
    },

    requestData() {
        this.requestedAt = Date.now();
        this.sendSocketNotification("LOAD_BIRTHDAYS");
    },

    startTimer() {
        clearInterval(this.timer);
        const configured = Number(this.config.updateInterval);
        const interval = Number.isFinite(configured) && configured > 0 ? Math.max(1000, Math.min(configured, 60000)) : 60000;
        this.timer = setInterval(() => {
            const day = MyBirthdaysCalendar.iso(MyBirthdaysCalendar.todayParts());
            // Recompute dates on rollover, and periodically recover from a missed socket message.
            if (day !== this.lastDay) {
                this.lastDay = day;
                this.broadcastBirthdays();
                if (!this.isSuspended) this.updateDom();
                this.requestData();
            }
            else if (!this.loaded || Date.now() - this.requestedAt >= 300000) this.requestData();
        }, interval);
    },

    suspend() {
        this.isSuspended = true;
        // A hidden module may still be a calendar data source.
        if (this.config.broadcastCalendarEvents !== true) clearInterval(this.timer);
    },

    resume() {
        this.isSuspended = false;
        this.broadcastBirthdays();
        this.requestData();
        this.updateDom();
        this.startTimer();
    },

    broadcastBirthdays() {
        if (this.config.broadcastCalendarEvents !== true) {
            // If a runtime config change disables a previously published source,
            // remove its events from recipients' pools.
            if (this.hasBroadcast) {
                this.sendNotification("CALENDAR_EVENTS", []);
                this.hasBroadcast = false;
            }
            return;
        }
        if (!this.loaded) return;
        const C = MyBirthdaysCalendar;
        const events = ["ready", "partialError"].includes(this.sourceStatus)
            ? C.calendarEvents(this.birthdays, C.todayParts(), {
                daysAhead:this.daysAhead,
                language:this.displayLanguage(),
                calendarName:this.config.calendarName,
                calendarColor:this.config.calendarColor,
                calendarSymbol:this.config.calendarSymbol,
                calendarShowAge:this.config.calendarShowAge
            })
            : [];
        // Never limit this snapshot by maxItems; recipients apply their own
        // calendarSet and date range. An empty array also clears deleted events.
        this.sendNotification("CALENDAR_EVENTS", events);
        this.hasBroadcast = true;
    },

    notificationReceived(notification) {
        // Replay an early snapshot when other modules' DOMs have been created.
        if (notification === "DOM_OBJECTS_CREATED" && this.config.broadcastCalendarEvents === true) {
            this.broadcastBirthdays();
            if (!this.loaded) this.requestData();
        }
    },

    socketNotificationReceived(notification, payload) {
        if (notification !== "BIRTHDAYS_LOADED" || !payload || !Array.isArray(payload.birthdays)) return;
        if (payload.translations && typeof payload.translations === "object") this.translations = payload.translations;
        this.birthdays = payload.birthdays;
        this.loaded = true;
        this.sourceStatus = payload.status || "loading";
        this.daysAhead = payload.daysAhead || 366;
        this.unsupported = Number(payload.unsupported) || 0;
        this.lastDay = MyBirthdaysCalendar.iso(MyBirthdaysCalendar.todayParts());
        this.broadcastBirthdays();
        if (!this.isSuspended) this.updateDom();
    },

    modernList(items, locale, t) {
        const C = MyBirthdaysCalendar;
        const list = document.createElement("ul");
        list.className = "mybirthdays-modern-list";
        if (this.config.modernShowDividers === false) list.classList.add("mybirthdays-modern-no-dividers");
        const padding = Number(this.config.modernRowPadding);
        list.style.setProperty("--mybirthdays-row-padding",
            Number.isFinite(padding) && padding >= 0 ? Math.min(16, padding) + "px" : "2px");
        list.style.setProperty("--mybirthdays-modern-muted", this.config.modernMutedColor);
        list.style.setProperty("--mybirthdays-modern-today", this.config.modernTodayColor);

        const create = (tag, className, value) => {
            const node = document.createElement(tag);
            node.className = className;
            if (value !== undefined) node.textContent = String(value);
            return node;
        };
        for (const item of items) {
            const row = create("li", "mybirthdays-modern-row");
            if (this.config.highlightUpcoming && item.daysLeft === items[0].daysLeft) row.classList.add("mybirthdays-modern-nearest");
            if (item.daysLeft === 0) row.classList.add("mybirthdays-modern-is-today");

            if (this.config.modernShowIcon !== false) {
                const icon = create("span", "mybirthdays-modern-icon");
                icon.setAttribute("aria-hidden", "true");
                icon.appendChild(create("span", "mybirthdays-modern-cake"));
                row.appendChild(icon);
            }
            const details = create("div", "mybirthdays-modern-details");
            details.appendChild(create("div", "mybirthdays-modern-name", item.record.name));
            const meta = [];
            if (this.config.showDate) meta.push(C.formatDate(item.next, locale, true));
            if (this.config.showAge) {
                const age = this.config.showUpcomingAge ? item.upcomingAge : item.currentAge;
                meta.push(age === null ? t.unknownAge : age + " " + (age === 1 ? t.ageUnitOne : t.ageUnitOther));
            }
            if (meta.length) details.appendChild(create("div", "mybirthdays-modern-meta", meta.join(" · ")));
            row.appendChild(details);

            if (this.config.showDays) {
                const countdown = create("div", "mybirthdays-modern-countdown");
                if (item.daysLeft === 0) {
                    countdown.appendChild(create("span", "mybirthdays-modern-today-text", t.today));
                } else {
                    countdown.appendChild(create("span", "mybirthdays-modern-count-value", item.daysLeft));
                    countdown.appendChild(create("span", "mybirthdays-modern-count-unit", item.daysLeft === 1 ? t.dayUnitOne : t.dayUnitOther));
                }
                row.appendChild(countdown);
            }
            list.appendChild(row);
        }
        return list;
    },

    getDom() {
        const C = MyBirthdaysCalendar;
        const locale = this.displayLanguage();
        const today = C.todayParts();
        this.lastDay = C.iso(today);
        const t = Object.assign({
            B_Name: "Name", B_Age: "Age", B_Date: "Birthdate", B_Days: "Days",
            loading: "Loading birthdays…", empty: "No upcoming birthdays",
            configError: "Invalid source configuration", notConfigured: "No birthday sources configured",
            feedError: "Unable to load birthday sources", partialError: "Some sources are unavailable; showing available data",
            unsupportedRules: "Some recurrence rules are not supported", unknownAge: "—",
            today: "Today!", ageUnitOne: "year", ageUnitOther: "years", dayUnitOne: "day", dayUnitOther: "days"
        }, this.translations.en, this.translations[locale]);

        const wrapper = document.createElement("div");
        wrapper.className = "mybirthdays-content";
        wrapper.style.fontSize = typeof this.config.fontSize === "number" ? this.config.fontSize + "px" : this.config.fontSize;
        wrapper.style.setProperty("--mybirthdays-highlight", this.config.highlightColor);
        const message = (value) => {
            const line = document.createElement("div");
            line.className = "mybirthdays-message dimmed";
            line.textContent = value;
            wrapper.appendChild(line);
        };
        if (!this.loaded || this.sourceStatus === "loading") {
            message(t.loading);
            return wrapper;
        }
        if (["notConfigured", "configError", "feedError"].includes(this.sourceStatus)) {
            message(t[this.sourceStatus]);
            return wrapper;
        }
        if (this.sourceStatus === "partialError") message(t.partialError);
        if (this.unsupported) message(t.unsupportedRules);

        const limit = Number(this.config.maxItems);
        const maxItems = Number.isSafeInteger(limit) && limit >= 0 ? limit : this.defaults.maxItems;
        const sorted = C.upcoming(this.birthdays, today, { language: locale, daysAhead: this.daysAhead }).slice(0, maxItems);
        if (!sorted.length) {
            if (maxItems !== 0 && this.sourceStatus === "ready") message(t.empty);
            return wrapper;
        }

        if (this.config.layout === "modern") {
            wrapper.appendChild(this.modernList(sorted, locale, t));
            return wrapper;
        }

        const table = document.createElement("table");
        table.className = "mybirthdays-table";
        const columns = [
            { key: "name", label: t.B_Name, visible: true, value: item => item.record.name },
            { key: "age", label: t.B_Age, visible: this.config.showAge, value: item => (this.config.showUpcomingAge ? item.upcomingAge : item.currentAge) ?? t.unknownAge },
            { key: "date", label: t.B_Date, visible: this.config.showDate, value: item => C.formatDate(item.next, locale) },
            { key: "days", label: t.B_Days, visible: this.config.showDays, value: item => item.daysLeft === 0 ? this.config.birthdayIcon : item.daysLeft }
        ].filter(column => column.visible);

        const appendCells = (row, tag, values) => {
            columns.forEach((column, i) => {
                const cell = document.createElement(tag);
                cell.className = "mybirthdays-" + column.key;
                if (tag === "th") cell.scope = "col";
                cell.textContent = String(values[i]);
                row.appendChild(cell);
            });
        };
        if (this.config.showColumnHeaders) {
            const head = document.createElement("thead");
            const row = document.createElement("tr");
            appendCells(row, "th", columns.map(column => column.label));
            head.appendChild(row);
            table.appendChild(head);
        }
        const body = document.createElement("tbody");
        sorted.forEach(item => {
            const row = document.createElement("tr");
            if (this.config.highlightUpcoming && item.daysLeft === sorted[0].daysLeft) row.classList.add("mybirthdays-upcoming");
            appendCells(row, "td", columns.map(column => column.value(item)));
            body.appendChild(row);
        });
        table.appendChild(body);
        wrapper.appendChild(table);
        return wrapper;
    }
});
