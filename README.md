# MMM-MyBirthdays

A MagicMirror² module for upcoming birthdays, with a private local management page.
No external API or cloud account is required. Supports English, Dutch, German, and French.

## Installation

Clone the repository into MagicMirror's modules directory:

```bash
cd ~/MagicMirror/modules
git clone https://github.com/htilburgs/MMM-MyBirthdays.git
cd MMM-MyBirthdays
```

The module uses the Node.js version and Express installation supplied by MagicMirror.
It has no separate npm dependencies. Node.js 20 or newer is required for the included tests.
For a release ZIP, extract the `MMM-MyBirthdays` folder into `~/MagicMirror/modules`.

Add the configuration below and restart MagicMirror.

## Upgrading from the old version

Back up your existing module directory before upgrading. Keep `MyBirthdays.json` in the
old module directory when copying or extracting the new code over it: do not delete the
directory along with your existing data.

At the first start, the module reads the legacy JSON with either the `date` or `birthdate`
property, validates the records, and migrates them to:

```text
~/.config/MMM-MyBirthdays/MyBirthdays.json
```

The original bytes are preserved in a private `MyBirthdays.legacy-*.json` backup in that same
directory. After a successful copy, the legacy file is removed from the web-served module
directory to avoid exposing personal data. The new data directory is private to the user
running MagicMirror and is independent of the installed module version. Include it in your
regular MagicMirror backup.

If migration fails (invalid JSON, invalid dates, conflicting `date` and `birthdate` properties,
or a different list already exists at the destination), the original data is retained. The module
reports a storage error and does not overwrite the data. Check the MagicMirror logs, make sure
both files are backed up, and resolve the conflict before restarting. A legacy file remaining
in the module directory may still be accessible to authorized MagicMirror web clients;
move it to a private location after making a backup if manual resolution is needed.

For a new installation, an empty birthday list is created automatically.

### Git update

```bash
cd ~/MagicMirror/modules/MMM-MyBirthdays
git pull
npm test
```

## Configuration

Add to the `modules` array in `~/MagicMirror/config/config.js`:

```javascript
{
    module: "MMM-MyBirthdays",
    position: "top_right",
    header: "Verjaardagen",
    config: {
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
    }
}
```

| Setting | Default | Description |
| --- | --- | --- |
| `maxItems` | `5` | Maximum on the mirror only; `0` hides the table. The management page always permits managing all records. |
| `showColumnHeaders` | `true` | Show table headers. |
| `showAge` | `true` | Show the age column. |
| `showUpcomingAge` | `true` | Show the age on the next birthday; `false` shows current age. |
| `showDate` | `true` | Show the upcoming birthday date (day/month). |
| `showDays` | `true` | Show calendar days remaining. |
| `highlightUpcoming` | `true` | Highlight everyone sharing the closest upcoming birthday. |
| `highlightColor` | `"#ffd700"` | Highlight color. |
| `birthdayIcon` | `"🎂"` | Replaces the days count on the birthday itself. |
| `fontSize` | `"16px"` | CSS font size or number of pixels. |
| `updateInterval` | `60000` | Local day-change check interval in milliseconds, bounded to 1–60 seconds. Data is also requested every five minutes and after a resume. |
| `leapDayPolicy` | `"feb28"` | Celebrate a 29 February birthday on 28 February in non-leap years, or set `"mar1"` for 1 March. |
| `language` | `null` | Auto-detect MagicMirror language; or set `"en"`, `"nl"`, `"de"`, `"fr"`. Unsupported languages fall back to English. |

The countdown is based on calendar days, not elapsed hours, so daylight-saving time does not
affect it. Birthdates use strict ISO `YYYY-MM-DD` dates. The browser's local day is used for
display; the server's local day is used for validating new records. The module refreshes
automatically after midnight and immediately after successful web changes. All module instances
share one birthday list but have independent display settings. The management page follows
the first instance's age and leap-day preferences, and the MagicMirror language (browser language
if the server's MagicMirror language is not yet available).

## Manage birthdays

After restarting MagicMirror, open (replace the hostname, IP address and port if needed):

```text
http://<MagicMirror-IP>:8080/mybirthdays/
```

On the Raspberry Pi, retrieve the automatically generated administrator key using the
same user that runs MagicMirror:

```bash
cat ~/.config/MMM-MyBirthdays/admin-token
```

Copy the key into the management page. It stays in the page's memory for the session
and is not placed in a URL or browser storage. Use **Lock** when finished. To generate a new
key, stop MagicMirror, move the old `admin-token` file to a private backup, then restart.
The key is never written to the MagicMirror log.

The management page shows every saved birthday, including entries outside the mirror's
`maxItems` limit. You can search, add, edit and delete records. Deletion requires confirmation.
Changes are saved to disk before they are broadcast to the mirror. If another browser saved
changes in the meantime, refresh the list before editing again; changes are not silently
overwritten.

MagicMirror's own network access settings (including IP allowlist and bind address) still
apply. Use this only on a trusted LAN or via a secured HTTPS connection. Do not expose
MagicMirror directly to the internet; plain HTTP transmits the admin key unencrypted.
The secured management API uses a Bearer key and is located at `/mybirthdays/api/birthdays`.
The previous unauthenticated `/api/birthdays` endpoint is no longer provided. The display
socket is part of MagicMirror and remains available to permitted MagicMirror clients:
the key protects management access, not viewing the birthdays on the mirror.

## Data layout

```json
[
  { "name": "Example", "date": "1990-03-15" }
]
```

Names are displayed as text, not markup. Invalid/future dates, invalid records, and
conflicting entries are rejected. The maximum is 5000 records, with names up to 120
characters. The module does not silently remove invalid data or deduplicate people with
the same name/date. Files are written atomically, and concurrent web saves are protected
with a revision hash.

## Tests

```bash
cd ~/MagicMirror/modules/MMM-MyBirthdays
npm ci
npm run check
npm test
npm audit --omit=dev
```

Tests use Node's built-in test runner and temporary storage. The suite covers dates,
leap years, migration, validation, authorization, conflicts, translations, rendering
with a mock DOM, and management interactions using a mock backend. The API tests mock
MagicMirror and Express route registration; validate the installed module on a live
MagicMirror server before using it as a production release.

## License

MIT. See [LICENSE](LICENSE).
