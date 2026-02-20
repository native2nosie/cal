# Alpha Release Checklist (v0.1.0)

Date: 2026-02-19
Status: Locked (Alpha)

## Build/Runtime Checks
- [x] JavaScript syntax check: `node --check app.js`
- [x] JavaScript syntax check: `node --check sheet.js`
- [x] Python syntax check: `python3 -m py_compile server.py`

## Code Hygiene Checks
- [x] No debug artifacts found (`console.log`, `debugger`, `TODO`, `FIXME`) in core files.
- [x] Main DOM IDs referenced by `app.js` exist in `index.html`.

## Functional Scope Locked for Alpha
- [x] Calendar view (day/week/month)
- [x] List database view with editable grid behavior
- [x] Gantt view with day/week/month scales and editable bars
- [x] CSV import
- [x] iCal export (per-calendar files)
- [x] JSON full-state backup export/import
- [x] Undo/Redo history shortcuts (`Cmd/Ctrl+Z`, `Cmd/Ctrl+Shift+Z`)
- [x] Multi-select + group drag behavior on calendar events
- [x] Sidebar projects with collapse + project-level hide/show + unhide all

## Release Artifacts
- [x] Alpha snapshot archive created
- [x] Lock manifest created with SHA-256 checksums

## Notes
- This is an Alpha lock. New feature work should branch from this baseline.
