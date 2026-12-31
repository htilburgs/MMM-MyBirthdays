# Changelog

## 2.4.0

- Added optional compact modern birthday list with a small monochrome cake,
  two-line name/date/age layout, right-aligned countdown and configurable density.
- Highlight today's birthdays in green with a localized Today label.
- Preserve the original table as the default for existing configurations.
- Respect existing display switches and keep calendar broadcasting unchanged.
- Added layout and localization tests and setup instructions.

## 2.3.0

- Added optional MagicMirror `CALENDAR_EVENTS` broadcast for MMM-CalendarExt3Agenda and other compatible modules.
- Added calendar name, colour, symbol and age-in-title settings.
- Broadcast all upcoming occurrences within the configured horizon, including today, independently of table limits.
- Use local all-day timestamps across daylight-saving changes, refresh recipients on startup and rollover, and replace deleted events with empty snapshots.
- Keep publishing while hidden; add scoped CX3A styling for coloured birthday titles and cake icons.
- Add broadcast tests and configuration instructions.

## 2.2.0

- Added optional read-only Apple iCloud Contacts (CardDAV) source, including contact-only mode.
- Read actual vCard birth dates; retain unknown birth years (including Apple's omitted-year marker).
- Give uniquely matching contact birthdays precedence over iCal duplicates; disable unsafe DTSTART year inference while Contacts is enabled.
- Add private credentials-file validation, Apple-only HTTPS redirects, bounded XML/vCard processing and read-only discovery.
- Retain the last successful source data in memory on temporary failures.
- Add name format and leap-day settings, local connection diagnostic, translations and automated tests.

## 2.1.0

- Configure iCal feeds directly in MagicMirror config.js, including alternate MM_CONFIG_FILE installations.
- No separate calendars.json is required or read.
- Server-side configuration reading does not accept arbitrary URLs from browser notifications.
- Updated setup instructions and configuration tests.

## 2.0.0

- Replaced manual birthday entry with read-only iCal sources.
- Supports multiple Apple, Google, and other HTTP(S)/webcal feeds.
- Separate server-only private configuration; calendar URLs do not reach the display client.
- Fixed-date annual recurrence, one-off events, exceptions, cancellations, and duplicate handling.
- Unknown ages display a dash; explicit birth years or opt-in DTSTART inference are supported.
- Periodic fetch, outage handling using last successful in-memory data, and daily display updates.
- Removed the old management webpage and API; previous local records remain untouched.
- Updated translations, documentation, examples and automated tests.

## 1.0.0

- Original revised manual-entry version, validated storage and password-protected management.
