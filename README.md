# MMM-MyBirthdays

A MagicMirror² module showing upcoming birthdays directly from Apple iCloud Contacts
(CardDAV), Apple iCloud Calendar, Google Calendar, or another iCalendar (.ics) feed.
All sources are read-only: manage birthdays in your existing contacts or calendar.
Supports English, Dutch, German and French. An optional calendar broadcast lets
MMM-CalendarExt3Agenda and other compatible calendar modules show the same birthdays.

## Installation

Clone the repository into MagicMirror's modules directory, or extract the release ZIP
so the module is in `~/MagicMirror/modules/MMM-MyBirthdays`:

```bash
cd ~/MagicMirror/modules
git clone https://github.com/htilburgs/MMM-MyBirthdays.git
cd MMM-MyBirthdays
```

Node.js 20+ is required. There are no additional npm dependencies. The CardDAV XML
reader includes a vendored SAX parser with its own license and notice in
`lib/vendor/sax/`.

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
Calendar URLs are configured directly in config.js. For iCloud Contacts only, use
a private credentials file as described below; never put the password in config.js.

```javascript
{
    module: "MMM-MyBirthdays",
    position: "top_right",
    header: "Verjaardagen",
    config: {
        icloudContacts: { enabled: false },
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
    }
}
```

Restart MagicMirror after editing the config. The node helper reads the exported
MagicMirror configuration from disk, including the alternate path specified by
`MM_CONFIG_FILE`. It does not accept arbitrary source URLs over the socket.
If more than one enabled MMM-MyBirthdays instance is present, the first enabled
entry provides the shared source configuration; display options remain per instance.

### Display settings

| Setting | Default | Description |
| --- | --- | --- |
| `maxItems` | `5` | Maximum number of birthdays displayed. |
| `layout` | "table" | Choose the original table or "modern" for the compact two-line list. |
| `modernRowPadding` | 2 | Vertical padding per side (pixels, 0–16) for the modern list. |
| `modernShowIcon` | true | Show the small monochrome cake in modern rows. |
| `modernShowDividers` | true | Show subtle separators between modern rows. |
| `modernMutedColor` | "#999999" | Colour of the date, age, small countdown label and ordinary cake. |
| `modernTodayColor` | "#32cd32" | Colour of today's name, cake and Today label. |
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

## Integration with MMM-CalendarExt3Agenda (v2.3.0+)

Enable the following settings inside the existing MMM-MyBirthdays module's
`config` in MagicMirror's config.js. Keep the existing iCloud and iCal
settings:

```javascript
broadcastCalendarEvents: true,
calendarName: "Verjaardagen",
calendarColor: "#32cd32",
calendarSymbol: "birthday-cake",
calendarShowAge: true,
```

Add the same calendar name to the existing MMM-CalendarExt3Agenda module's
`config.calendarSet`. For example:

```javascript
calendarSet: ["Harm", "Werk", "Angelique", "Verjaardagen"],
useSymbol: true,
```

Do not replace unrelated agenda settings. If `calendarSet` is empty, the agenda
already accepts every calendar. Keep its default `eventNotification` of
`"CALENDAR_EVENTS"`. No extra default-calendar iCal entry is necessary:
MMM-MyBirthdays itself sends the events as a MagicMirror notification.

| Broadcast setting | Default | Description |
| --- | --- | --- |
| `broadcastCalendarEvents` | false | Enable opt-in `CALENDAR_EVENTS` notifications. |
| `calendarName` | "Verjaardagen" | Calendar name to include in the receiving module's calendarSet. Use a unique name. |
| `calendarColor` | "#32cd32" | Event colour; use a CSS colour (e.g. "green" or a hex colour). |
| `calendarSymbol` | "birthday-cake" | Font Awesome icon without the fa- prefix; a list of icons is supported. Use [] for no icon. |
| `calendarShowAge` | true | Append the age reached on that birthday to the event title when known; otherwise show only the name. Independent of the table's display settings. |

Birthdays are broadcast as all-day events from local midnight to the next
local midnight, with the appropriate daylight-saving-time duration. Every
valid occurrence in the configured `daysAhead` range is included, not just
the table's `maxItems`. The current day is included; past birthdays are not
broadcast. The agenda chooses which dates to show via its own settings
(e.g. `startDayIndex`, `endDayIndex`). If you want only the calendar
integration, you can omit the MMM-MyBirthdays `position` setting and keep the
module enabled. It continues publishing while suspended as a calendar source.

The event payload carries the configured colour, symbol and calendar name.
Scoped stylesheet rules deliberately target this module's event class
`X-MYBIRTHDAYS` in CX3A: the title and icon use the calendar colour, and a
full-day birthday's background is transparent so the icon remains visible.
The current CX3A documentation describes the event's calendar and class
selectors. Older/customized agenda versions or custom.css may override these
rules or use different markup, so visual integration should be verified on
your mirror. If needed, use the agenda's `.calendar_Verjaardagen` class to
target this calendar in custom.css.

Example titles: `Dunya (13)` if the birth year 2014 is present for her 2027
birthday, or `Joop` if no birth year is known. The birthday table still shows a
dash when the birth year is unknown. The broadcast contains display titles,
dates and presentation metadata, not URLs, credentials, raw contact data or
birth years. As with other calendar broadcasts, any MagicMirror module can
receive this display information when broadcasting is enabled.

If the same birthdays are independently supplied by the built-in calendar or
another module, they may appear twice because the titles need not be identical.
Remove the redundant birthday calendar from the agenda's calendarSet or
filter its birthday events in the agenda, while retaining the other calendars
you want to see. See [MMM-CalendarExt3Agenda's documentation](https://github.com/MMRIZE/MMM-CalendarExt3Agenda)
for calendarSet, notification and event styling options.

### Compact modern layout (v2.4.0+)

Enable the new layout by adding these options to the existing module configuration.
All previous source and broadcast settings can stay unchanged.

```javascript
layout: "modern",
fontSize: "16px",
modernRowPadding: 2,
modernShowIcon: true,
modernShowDividers: true,
```

The name and small date/age line appear next to a monochrome cake, with a
right-aligned countdown. Today's birthdays show a green cake and a translated
Today label. With the default padding and a 16px font, ordinary two-line rows
are designed to be about 37–38 CSS pixels tall including a separator; font
metrics, long text and custom CSS can change this. Set `modernRowPadding: 0` for
a still denser list (approximately 33–34 CSS pixels per unwrapped row), or
adjust `fontSize` as desired. Long names and metadata wrap instead of being
clipped when space is limited.

The layout respects `maxItems`, `showAge`, `showUpcomingAge`, `showDate`,
`showDays` and `highlightUpcoming`. An unknown birth year still displays a dash
instead of an invented age. `highlightColor` controls the nearest birthday;
`modernTodayColor` controls today's accent. The existing `birthdayIcon` and
`showColumnHeaders` settings remain specific to the table. The new small
cake is drawn with CSS so that no emoji or Font Awesome font is required.
Set `layout: "table"` to restore the previous layout. The default stays
"table" to avoid changing existing installations unexpectedly.

This is only the module's own presentation; the CALENDAR_EVENTS broadcast
and agenda presentation are unaffected.

### Calendar settings

| Setting | Default | Description |
| --- | --- | --- |
| `refreshInterval` | 3600000 | Remote refresh in ms (5 minutes to 24 hours), shared across all sources. |
| `daysAhead` | 366 | Number of days to look ahead (1–1827). |
| `calendars` | [] | One or more sources, up to 10. |
| `name` | Calendar N | Source label. |
| `url` | Required | Valid HTTPS, HTTP or webcal URL. webcal is converted to HTTPS. |
| `mode` | "birthdays" | "all" for a dedicated birthday-only calendar, or "birthdays" to filter a mixed calendar. |
| `keywords` | ["birthday","verjaardag","jarig","geburtstag","anniversaire"] | Matching terms for mixed calendars. Category and common event-type metadata are also checked. |
| `allDayOnly` | true | Use date-only events. Set false to also accept timed events using the date written in DTSTART. |
| `cleanNames` | true | Trim common birthday prefixes/suffixes from event titles. |
| `useStartYearAsBirthYear` | false | Enable only if event DTSTART contains the **actual** birth date, not the date when a calendar appointment was created. Ignored when iCloud Contacts is enabled. |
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

## Apple iCloud Contacts — setup for accurate ages

An Apple iCal birthday event can contain the start year of a recurring calendar event
rather than the actual birth year in the contact. Consequently subtraction from
DTSTART can produce incorrect ages. Starting in v2.2.0, the module can read BDAY
directly from Apple iCloud Contacts. A birthday without a year remains a dash,
including Apple's year-omission marker and placeholder 1604. iCloud Contacts must
be enabled for your Apple Account and the relevant contacts must be stored in iCloud,
not only on a device or another contact account.

### 1. Create a separate app-specific password

Sign in at [account.apple.com](https://account.apple.com/), go to **Sign-In and Security**
→ **App-Specific Passwords**, and generate a password for MagicMirror.
Two-factor authentication is required. See
[Apple's instructions](https://support.apple.com/en-us/102654).
Do not use your primary Apple Account password.

### 2. Store credentials privately on the Raspberry Pi

Run as the same Linux user that runs MagicMirror (not sudo):

```bash
umask 077
install -d -m 700 ~/.config/MMM-MyBirthdays
nano ~/.config/MMM-MyBirthdays/icloud.json
```

Enter your own account and generated app-specific password in this JSON file:

```json
{
    "username": "YOUR-APPLE-ACCOUNT",
    "appSpecificPassword": "xxxx-xxxx-xxxx-xxxx"
}
```

Save with Ctrl+O, Enter and exit with Ctrl+X, then set the file permissions:

```bash
chmod 600 ~/.config/MMM-MyBirthdays/icloud.json
```

Keep this file outside the MagicMirror installation and all web-served
directories; do not share, upload, commit or paste its contents into chat.
The file must be a regular file owned by the MagicMirror process user with
no group/other access. An app-specific password is a secret account credential;
while this module only uses read-only DAV methods, the credential itself is not
necessarily restricted to read-only access. Revoke it from your Apple Account
if it is no longer needed.

### 3. Enable contacts in config.js

Add or update these options inside the existing module's `config`:

```javascript
icloudContacts: {
    enabled: true,
    nameFormat: "given"
},
calendars: [],
showAge: true,
showUpcomingAge: true,
```

Keep other iCal calendar entries in `calendars` if desired. If all Apple birthdays
are already available in Contacts, you can remove their birthday iCal feed from
this module's calendars list while leaving your normal MagicMirror calendar
configuration unchanged. When using both sources, contact data wins for an
unambiguous matching full/given name and upcoming date, including an omitted birth
year. Start-year age inference is disabled for all iCal feeds while Contacts is
enabled, even if the contact connection fails. Explicit iCal birth years still
work for other birthdays. Ambiguous names cannot reliably be matched across
sources, and existing display deduplication can combine identical names/dates;
use full names if needed.

| Contacts setting | Default | Description |
| --- | --- | --- |
| `enabled` | false | Enable Apple iCloud Contacts. |
| `nameFormat` | "full" | "full" displays the formatted contact name; "given" uses the first name when available. |
| `leapDayPolicy` | "feb28" | For a 29 February birthday in non-leap years: "feb28", "mar1", or "calendar" (skip non-leap years). |
| `addressBooks` | [] | All discovered iCloud address books; optionally select exact display names. |
| `credentialsFile` | ~/.config/MMM-MyBirthdays/icloud.json | Optional absolute path to a private file outside any web-served directory. |

### 4. Verify the connection

```bash
cd ~/MagicMirror/modules/MMM-MyBirthdays
npm run test:icloud
```

This reports the number of birthdays, with and without birth years. To inspect
particular contacts locally, you may optionally add names:

```bash
npm run test:icloud -- Dunya Joop
```

Only matching names and birth dates are printed in this optional mode. Keep
that output private. No password, Apple account, contact ID, or raw vCard
is printed. If the check reports DAV_HTTP_401, verify your Apple Account
and app-specific password; for a credentials-file error verify the location,
file owner and permissions. If a valid account returns no contacts, check
that your contacts are actually synced to iCloud. Restart MagicMirror after
the configuration change.

### Contacts privacy and compatibility

The module authenticates only to the allowed Apple CardDAV HTTPS hosts,
follows only trusted Apple CardDAV redirects, and uses PROPFIND and REPORT
to discover and read address books. It never writes to iCloud. It requests
only the contact name, birthday and UID (used to derive a hashed identifier);
if a server does not support partial data requests, it can return complete
vCards, whose other fields are discarded by the module. Raw contact data is
not written to disk. Normalized birthday records and the last successful
snapshot are kept in process memory; names and birthdays are sent to the
MagicMirror display. The iCloud connection must be tested on your installation.
Changes to Apple server behavior may affect compatibility.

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
this module cannot access Google Contacts directly; use a shareable calendar with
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
frontend/backend. CardDAV tests use mocked responses and check discovery, XML/vCard
parsing, source precedence, credential-file permissions, redirects, stale data and
unknown ages. The calendar broadcast tests check all-day local date boundaries,
multiple occurrences, independent table limits, opt-in and empty snapshots,
rollover, suspension and simulated agenda recipient selection. Live iCloud Contacts, Apple and Google feeds and the installed
MagicMirror UI should be verified on your own system.

## License

MIT. See [LICENSE](LICENSE). Vendored SAX: see the accompanying license and notice.
