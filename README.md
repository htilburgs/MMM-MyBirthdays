# MMM-MyBirthdays

A MagicMirror² module showing upcoming birthdays from Apple iCloud, Google Calendar,
or another iCalendar (.ics) feed. Calendar feeds are read-only: manage birthdays in
your existing calendar, not a separate management page. Supports English, Dutch,
German and French.

## Installation

Clone the repository into MagicMirror's modules directory, or extract the release ZIP
so the module is in `~/MagicMirror/modules/MMM-MyBirthdays`:

```bash
cd ~/MagicMirror/modules
git clone https://github.com/htilburgs/MMM-MyBirthdays.git
cd MMM-MyBirthdays
```

Node.js 20+ is required. There are no additional npm dependencies.

### Updating from v1.0.0 or earlier

Version 2.0.0 replaces the manual birthday list and management page with iCal feeds.
No manual records are imported into your calendars, and no existing records are
deleted. The old private data in `~/.config/MMM-MyBirthdays/MyBirthdays.json` and
the administrator key are left untouched. If your previous installation stored
`MyBirthdays.json` in the module directory, back it up privately outside the
MagicMirror installation.

For a ZIP installation, stop MagicMirror, move the existing module directory to a
private backup **outside** the MagicMirror directory, and extract the new module.
Do not simply overlay the old version: the old management page and its tests are
obsolete. If you use Git, update the branch with the v2 source, including removal
of the obsolete `public/` directory, `lib/store.js` and v1-only tests.

## Configuration — config.js

Add the following to the `modules` array of `~/MagicMirror/config/config.js`.
Replace the example URLs with your calendar links, and remove any unused entries.
There is no separate configuration file.

```javascript
{
    module: "MMM-MyBirthdays",
    position: "top_right",
    header: "Verjaardagen",
    config: {
        calendars: [
            {
                name: "Apple verjaardagen",
                url: "webcal://example.invalid/apple-birthdays.ics",
                mode: "all",
                useStartYearAsBirthYear: false
            },
            {
                name: "Google agenda",
                url: "https://example.invalid/google-calendar.ics",
                mode: "birthdays",
                useStartYearAsBirthYear: false
            }
        ],
        refreshInterval: 60 * 60 * 1000,
        daysAhead: 366,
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
        language: null
    }
}
```

Restart MagicMirror after editing the config. The node helper reads the exported
MagicMirror configuration from disk, including the alternate path specified by
`MM_CONFIG_FILE`. It does not accept arbitrary source URLs over the socket.
If more than one enabled MMM-MyBirthdays instance is present, the first enabled
entry provides the shared calendar configuration; display options remain per instance.

### Display settings

| Setting | Default | Description |
| --- | --- | --- |
| `maxItems` | `5` | Maximum number of birthdays displayed. |
| `showColumnHeaders` | `true` | Show headers. |
| `showAge` | `true` | Show age; a dash is used when the birth year is unknown. |
| `showUpcomingAge` | `true` | Show age at next birthday; false shows current age. |
| `showDate` | `true` | Show the upcoming calendar date. |
| `showDays` | `true` | Show number of calendar days remaining. |
| `highlightUpcoming` | `true` | Highlight all birthdays on the nearest date. |
| `highlightColor` | `"#ffd700"` | Highlight colour. |
| `birthdayIcon` | `"🎂"` | Replaces the days count on the birthday. |
| `fontSize` | `"16px"` | CSS font size or pixels. |
| `updateInterval` | `60000` | Day-change check (1–60 seconds); the client also refreshes its snapshot every five minutes. |
| `language` | `null` | Use MagicMirror language, or set en/nl/de/fr. |

### Calendar settings

| Setting | Default | Description |
| --- | --- | --- |
| `refreshInterval` | 3600000 | Remote refresh in ms (5 minutes to 24 hours), shared across calendars. |
| `daysAhead` | 366 | Number of days to look ahead (1–1827). |
| `calendars` | [] | One or more sources, up to 10. |
| `name` | Calendar N | Source label. |
| `url` | Required | Valid HTTPS, HTTP or webcal URL. webcal is converted to HTTPS. |
| `mode` | "birthdays" | "all" for a dedicated birthday-only calendar, or "birthdays" to filter a mixed calendar. |
| `keywords` | ["birthday","verjaardag","jarig","geburtstag","anniversaire"] | Matching terms for mixed calendars. Category and common event-type metadata are also checked. |
| `allDayOnly` | true | Use date-only events. Set false to also accept timed events using the date written in DTSTART. |
| `cleanNames` | true | Trim common birthday prefixes/suffixes from event titles. |
| `useStartYearAsBirthYear` | false | Enable only if event DTSTART contains the **actual** birth date, not the date when a calendar appointment was created. |
| `leapDayPolicy` | "calendar" | Respect source recurrence rules; choose "feb28" or "mar1" to use the chosen day in non-leap years for annual 29 February events. |

The initial event date in an ordinary shared calendar is not necessarily a person's
birth date. By default the age is therefore unknown unless the feed provides a valid
explicit `X-BIRTHDATE` or `X-BIRTHYEAR` property. These are optional non-standard
properties, not guaranteed provider features. Use `showAge: false` to hide the
column when your feeds do not contain birth years. Duplicate normalized names on
the same calendar day and month are merged; contradictory ages remain unknown.

**Privacy:** MagicMirror itself serves a browser copy of `config.js`. Like the
built-in calendar module, entering secret iCal URLs directly in that configuration
may expose them to authorized MagicMirror web clients. Never share your config
publicly or commit private links to GitHub; restrict access to your MagicMirror.

### Updating from v2.0.0

Copy your existing calendar objects, `refreshInterval` and `daysAhead` from
`~/.config/MMM-MyBirthdays/calendars.json` into the module's `config` in
MagicMirror's config.js. The private file is no longer read or modified, and may
be kept as a backup. No manual birthday records are changed.

## Where to obtain the calendar URL

### Apple iCloud

1. Open [iCloud Calendar](https://www.icloud.com/calendar).
2. Open the sharing options of a calendar for which you have the appropriate permissions.
3. If you choose to make it a public calendar, copy its read-only calendar link (usually
   `webcal://…`).
4. Store the link in the module's config in config.js. Public links can be viewed by anyone who
   obtains them, so share only the calendar information you are comfortable disclosing.

The built-in contact-derived birthdays calendar is not necessarily offered as a shareable
iCal feed. A separate iCloud calendar with recurring birthday events can be used if
no suitable link is available. See [Apple's calendar-sharing instructions](https://support.apple.com/en-gb/guide/icloud/mm6b1a9479/icloud).

### Google Calendar

1. Open Google Calendar on a computer.
2. Open **Settings and sharing** for the calendar.
3. Under **Integrate calendar**, copy the **Secret address in iCal format**, if available.
4. Save it in the module's config in config.js. Never publish this address.

If Google does not offer a secret iCal address for the built-in birthdays calendar,
this module cannot access that contact data directly; use a shareable calendar with
birthday events instead. See [Google's iCal instructions](https://support.google.com/calendar/answer/37648).

## Behaviour and supported iCalendar format

- Standard VEVENT date-only birthday entries, folded lines, escaped text, one-time
  calendar events and fixed-day yearly RRULEs are handled.
- Annual fixed-date recurrence supports INTERVAL, one BYMONTH, one BYMONTHDAY,
  UNTIL or COUNT, date exceptions (EXDATE), extra dates (RDATE), cancelled events
  and individual RECURRENCE-ID overrides.
- Complex recurrences (e.g. monthly rules, BYDAY, multiple BYMONTH values, or
  THISANDFUTURE overrides) are not expanded. The module displays a warning and
  does not invent birthday dates. This is intentionally a birthday-calendar reader,
  not a full replacement for the MagicMirror calendar module.
- An ordinary one-off event is shown only on its actual calendar date; give a
  birthday event yearly repetition in your calendar if you want it to recur.
- The server fetches iCal feeds on startup and at the configured interval.
  Last successfully parsed feed data is retained in process memory if that
  source temporarily fails; an outage warning is displayed. The cache is not
  persisted across restarts. The module does not store raw calendar content on disk.
- Updates/deletions in the source are reflected on the next successful fetch.
- Countdown uses calendar days, not elapsed local hours.
- Only server-configured HTTP(S) addresses are fetched, including local HTTP
  feeds. Requests have a 20-second timeout, 5 MiB response limit and same-origin
  redirects only (HTTP-to-HTTPS upgrade on the same host allowed). The module does not send source URLs in socket notifications or log them.
  MagicMirror's browser configuration may itself include the URLs. Do not expose
  the MagicMirror server to untrusted clients.

## Testing

```bash
cd ~/MagicMirror/modules/MMM-MyBirthdays
npm ci
npm run check
npm test
npm audit --omit=dev
```

Tests include synthetic iCal examples, recurrence and exception dates, a real local
HTTP server, config.js and alternate config loading, security restrictions, outage behaviour, and a mocked MagicMirror
frontend/backend. Live Apple and Google feeds and the installed MagicMirror UI
should be verified with your own calendar URLs.

## License

MIT. See [LICENSE](LICENSE).
