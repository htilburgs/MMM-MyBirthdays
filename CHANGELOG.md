# Changelog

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
