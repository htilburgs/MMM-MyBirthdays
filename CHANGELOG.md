# Changelog

## 1.0.0

- Fixed inconsistent `date` / `birthdate` handling and added lossless legacy migration.
- Fixed today-first ordering, leap year calculations and daylight-saving-time handling.
- Added daily rollover refresh and immediate update after management changes.
- Added configurable columns, age modes, highlight, font size and leap-day policy.
- Reworked management page so all birthdays can be searched and edited.
- Added English, Dutch, German and French management translations.
- Protected management API with a locally generated administrator key.
- Moved private data outside the module's public web directory and added atomic writes and conflict detection.
- Added dependency-free automated tests, package metadata and installation documentation.
