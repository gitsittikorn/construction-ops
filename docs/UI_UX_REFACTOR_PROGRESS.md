# Operation-first refactor — progress (2026-11-28)

Three user requests, done in this order: (1) truck sheet import, (2) bulk selection/delete,
(3) operation-first UI. Branch `feat/operation-first-ui`. Commit and push authorised by the user
on 2026-11-28; **deploy not authorised**. No real data was written by the agent.

## Baseline

- `5407060` plus earlier uncommitted work, committed as checkpoint `729805c`.
- `vitest run` from `C:\` (upper case): 73 files, 442/442. From a lower-case drive path 86 tests
  fail (environment, not code).

## Audit findings

- Import: preview showed 6 of 14 columns; existing trucks were skipped with every column except
  the driver link; update mode replaced stored values with blanks; drivers never received teams;
  a blank province created a second truck; the parser capped 1,000 rows and ignored unknown headers.
- Live sheet (read only): 64 data rows, 14 team names, all cells text.
- Delete: one record at a time only.
- Already satisfied by earlier work: tags only on trucks/drivers, add buttons on top, Sheets link
  panel, fleet reset tool, single delete with reference checks.

## Data architecture

- Source of truth for new trips: daily session `rows[].transactions` (existing model).
- Legacy `data.trips` stays readable and editable on the "บันทึกเที่ยวรถ" page. The two are separate
  records; reports sum each once. Nothing was migrated and no schema or Rules change was made.
- Duplicate prevention: the trip ID is chosen before the write, so a retry is a no-op; writes are
  queued; a second tap on one truck within 700 ms is refused with a message.
- Quick taps write a compact local audit entry (`daily-quick-trip`). Full per-trip history stays in
  the session `history`.

## Behaviour changes users will notice

- Opening the app shows trip recording, not the overview.
- Import update keeps stored values for blank cells; clearing needs a separate tick.
- A name-only driver match now goes to review instead of being linked.
- Lists show 50 rows per page.

## Status

- [x] 1. Import — commit `1b9571c`
- [x] 2. Bulk selection and delete — commit `21641fc`
- [x] 3. Navigation and quick recording — commit `d980bc1` and 185c407
- [x] Final gate

## Final gate

Windows, 2026-11-28, from C:, CI=true: format:check, lint (0 errors, 65 warnings), tooling 4/4, typecheck, frontend 471/471, backend 20/20, Rules 16/16, emulator integration 13/13, build and smoke each exit 0; browser suite 82/82 exit 0, run separately on port 5184 because another project holds 5174 (files restored afterwards). A single uninterrupted `npm run check` is therefore not claimed.

## Known limitations

- About 680 trips per project per day: the existing 750 KB limit on one daily record (measured,
  about 1.1 KB per trip). The write is refused with a message and earlier data stays.
- Several devices recording the same project and day change the same record and can raise a sync
  conflict that needs manual resolution.
- Vehicle-type totals use the truck's current type; trips store no copy. Legacy trips without a team
  are still grouped by the truck's only current tag.
- Saved survey jobs are picked from a dropdown, so they have no multi-select. Finance entries,
  soil price history, evidence and members are append-only or disable-only by design.
- The page does not hide actions per role beyond the existing owner/manager/operator rules.
- One import is one local transaction. Cloud upload is still record by record with retry.
- Import history evidence (previous driver link, reset deactivation) comes from the local audit, so
  another device sends those rows to review.
- NOT VERIFIED: real Google login, real sheet import with this build, real cloud sync, published
  Firestore Rules, physical phones and tablets, dark mode (the app has none).

## Trip-date calendar, backdating and daily summary grouping - 2026-12-09

Two user requests on this branch (baseline 6dbb546), continuing the operation-first UI.

- Legacy history: "ประวัติแบบเดิม" was audited before any change. It is the only UI that views,
  edits and deletes legacy per-trip records (`data.trips`) and hosts duplicate review; reports,
  CSV, overview counts, Drive trip picker, deletion checks, backup/restore and the trips sync
  collection still consume that data. It is therefore not redundant and was kept; no trip data or
  dead code was removed.
- บันทึกเที่ยวดิน: the free-form date input became a modal calendar (`src/RecordDatePicker.tsx`).
  Today (Asia/Bangkok) is the default, past recorded days are selectable with a dot marker, past
  unrecorded and future days are disabled, and each project loads its own dates. Quick buttons
  เมื่อวาน / วันนี้ / ย้อนหลัง; pressing เมื่อวาน without records enters backdating. "เพิ่มบันทึกย้อนหลัง"
  allows any past day from the project start date, writes nothing until a real save, and the saved
  day is immediately selectable in the normal calendar. `recordTrip` now rejects pre-start and
  future dates (both were previously reachable), closing the validation gap left by the old input.
- ยอดประจำวัน: leftmost ลำดับ column renumbered under filters, a team dropdown (default ทุกทีม),
  and `sortDailyRowsByTeam` display ordering (teams by Thai name, plates numeric inside a team,
  unteamed rows last). The summary totals the filtered rows and keeps whole-day figures in
  parentheses; reports and closeout maths are untouched.

Tests: domain.test.ts (shiftDate), quickRecord.test.tsx +6, daily.test.ts (team ordering),
new dailyPanel.test.tsx, new e2e/record-dates.spec.ts (1440/375 px). Gate 09/12/2569: one
`npm.cmd run check` — format, lint 0 errors/67 warnings, tooling 4/4, typecheck, frontend
532/532 (83 files), backend 20/20, Rules 17/17, integration 15/15, build, smoke; browser E2E
first run 86/87 (cross-tab test timed out opening its second tab under load, passed in
isolation), full E2E rerun 87/87 exit 0. NOT VERIFIED: real cloud services, physical devices,
printed output.
