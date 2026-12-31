/* global Module, MyBirthdaysCalendar */
Module.register("MMM-MyBirthdays", {
    defaults: {
        maxItems: 5,
        showColumnHeaders: true,
        showAge: true,
        showUpcomingAge: true,
        showDate: true,
        showDays: true,
        highlightUpcoming: true,
        highlightColor: "#ffd700",
        birthdayIcon: "🎂",
        fontSize: "16px",
        updateInterval: 60000,
        leapDayPolicy: "feb28",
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
        this.failed = false;
        this.lastDay = null;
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
        this.sendSocketNotification("LOAD_BIRTHDAYS", {
            mirrorLanguage: this.mirrorLanguage(),
            leapDayPolicy: this.config.leapDayPolicy,
            showUpcomingAge: this.config.showUpcomingAge
        });
    },

    startTimer() {
        clearInterval(this.timer);
        const configured = Number(this.config.updateInterval);
        const interval = Number.isFinite(configured) && configured > 0 ? Math.max(1000, Math.min(configured, 60000)) : 60000;
        this.timer = setInterval(() => {
            const day = MyBirthdaysCalendar.iso(MyBirthdaysCalendar.todayParts());
            // Recompute dates on rollover, and periodically recover from a missed socket message.
            if (day !== this.lastDay) this.updateDom();
            if (!this.loaded || this.failed || Date.now() - this.requestedAt >= 300000) this.requestData();
        }, interval);
    },

    suspend() {
        clearInterval(this.timer);
    },

    resume() {
        this.requestData();
        this.updateDom();
        this.startTimer();
    },

    socketNotificationReceived(notification, payload) {
        if (notification !== "BIRTHDAYS_LOADED" && notification !== "BIRTHDAYS_ERROR") return;
        if (payload && payload.translations && typeof payload.translations === "object") this.translations = payload.translations;
        if (notification === "BIRTHDAYS_LOADED" && payload && Array.isArray(payload.birthdays)) {
            this.birthdays = payload.birthdays;
            this.loaded = true;
            this.failed = false;
        } else {
            this.failed = true;
        }
        this.updateDom();
    },

    getDom() {
        const C = MyBirthdaysCalendar;
        const locale = this.displayLanguage();
        const today = C.todayParts();
        this.lastDay = C.iso(today);
        const t = Object.assign({
            B_Name: "Name", B_Age: "Age", B_Date: "Birthdate", B_Days: "Days",
            loading: "Loading birthdays…", empty: "No birthdays", storageError: "Unable to load birthdays"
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
        if (this.failed) message(t.storageError);
        if (!this.loaded) {
            if (!this.failed) message(t.loading);
            return wrapper;
        }

        const limit = Number(this.config.maxItems);
        const maxItems = Number.isSafeInteger(limit) && limit >= 0 ? limit : this.defaults.maxItems;
        const sorted = C.sorted(this.birthdays, today, { language: locale, leapDayPolicy: this.config.leapDayPolicy }).slice(0, maxItems);
        if (!sorted.length) {
            if (!this.failed && maxItems !== 0) message(t.empty);
            return wrapper;
        }

        const table = document.createElement("table");
        table.className = "mybirthdays-table";
        const columns = [
            { key: "name", label: t.B_Name, visible: true, value: item => item.record.name },
            { key: "age", label: t.B_Age, visible: this.config.showAge, value: item => this.config.showUpcomingAge ? item.upcomingAge : item.currentAge },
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
