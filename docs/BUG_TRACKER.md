# Bug tracker

## BUG-025 (High data, cleaned + follow-up fixed) - 2026-12-10: fleet import had created 64 duplicate truck groups; a deactivated history copy then locked its active twin

Real local data (โหมดใช้ในเครื่อง): 136 trucks with 64 duplicate plate groups, created by a fleet
Excel import on 3/11/2569 00:16 — five weeks before the import rewrite of 28/11/2569 (BUG-018–022;
BUG-020 "a blank province created a second truck" was the creating path). Cleanup on 9–10/12/2569
used a temporary same-origin page (public/truck-check.html, deleted after use) that only called the
app's own guarded APIs — `deleteRecord` (usage checks + audit + tombstones), `saveMaster` field
merges and `saveTrip` trip re-pointing, each group in one atomic `updateData` transaction — with a
mandatory local backup before any write and ambiguity rules by explicit user instruction. Result:
63 groups merged and deleted; the last group (80-4114) carried sealed history (2 trips were moved
to the keeper, but 3 daily/evidence/finance records and 1 attached file still referenced the
duplicate), so it was resolved by deactivating the duplicate (active=false plus audit entries)
while keeping every sealed record untouched.

**Follow-up defect found during the cleanup and fixed in this change:** the duplicate-plate rules
in `validateExtendedMaster` and `planTruckImport` counted ANY same plate+province truck, including
a deactivated history copy. After the deactivation above, the active 80-4114 could no longer be
saved at all (`ทะเบียนรถและจังหวัดนี้มีอยู่แล้ว`) and a fleet re-import containing that plate
errored (`ชนกับรถคันอื่น`). Fix: only a _parked twin_ — a deactivated copy whose plate an active
truck already uses — is exempt from matching and duplicate checks; a lone deactivated registration
still owns its plate, so normal imports and reactivation keep their old behaviour. Cloud claim keys
(`truck:<plateKey>`) are unchanged: both records already exist in Firestore and no new claims are
created. Regression: src/test/truckImport.test.ts (parked twin never blocks edit/import/create;
lone deactivated registration still matched; exported-id rows against a parked copy still conflict).
Gate (10/12/2569, `npm run check` exit 0): format, lint, typecheck, unit 390/390 (71 files), Rules
15/15, build, HTTP smoke, E2E 78/78. Real-data cleanup verified in the user's browser by the user;
the fix itself tested on seeded data only.

## UX-014 (Medium, fixed) - 2026-12-09: Drive page demanded a manual connect the login sync had already done

Found while answering why the login sync reports ซิงก์สำเร็จ yet การตั้งค่า → ซิงก์และสำรองข้อมูล still asks to connect first. The login-time auto-sync (`a6ee6d7`) saves its Drive session after authorizing, but DrivePanel read the session only at mount, with no listener for later saves. Opening the sync page around login — or hiding the sync modal mid-run and navigating there — left the page on "เชื่อมต่อ Google Drive ก่อนใช้งาน" even after the sync succeeded, and it stayed that way until a manual connect. Most visible in the current frontend-only configuration (Drive backend disabled in `.env.local` since 08/12/2569), where no silent renewal exists; with the backend enabled the panel already renews on its own. Reproduced in isolation before the fix: panel mounted without a session, a later `saveDriveSession` left the dialog open. Fix: `saveDriveSession` dispatches `construction-drive-session-changed`, and an open DrivePanel adopts a valid session for the same owner and Firebase identity — expired sessions are ignored and the panel's own connect/renew paths (guarded by the upload lock) are unchanged. Regression: src/test/DrivePanel.test.tsx (adoption closes the dialog without a new OAuth; an expired late session is not adopted). Gate: see the progress entry of 2026-12-09. Separately noted for the user: a Google access token lives under an hour and the session is tab-scoped by design, so after expiry a manual connect is still expected until the backend is re-enabled.

## ENV-006 (Medium tooling, OPEN) - 2026-12-08: Firestore emulator cannot find Java

During the VS Code extension setup, `npm.cmd run check` on Windows exited **1** at
`test:rules`: Firebase CLI 15.35.0 reported `spawn java ENOENT` and could not run
`java -version`. Affects the local Phase 1/4/8 regression gate, not evidence of a
production defect. Formatting, lint (65 warnings, zero errors), editor tooling
4/4, typecheck, frontend 506/506 and backend 20/20 passed before that failure.
Rules/integration, build, smoke and E2E were not reached in this invocation.
Reproduce/retest with `npm.cmd run check`; configure an available supported Java
runtime before retrying. No application workaround or disabled test was added;
no Java installation or runtime change was part of this editor-only task.

**Resolved — 08/12/2569:** installed Eclipse Temurin JDK 21.0.13.1+2 (LTS) x64
from the official Adoptium latest-GA API, SHA-256 verified against the API
checksum, to `C:\Users\jane_\.jdks\jdk-21.0.13.1+2`; user-level `JAVA_HOME` set
and the JDK `bin` appended to the user PATH with all previous entries preserved.
`java -version` reports 21.0.13.1 LTS. `npm.cmd run check` then completed
**exit 0** in one uninterrupted run including `test:rules` (Rules 17/17) and the
wrapped emulator integration suite (15/15). No application change was involved;
open terminals must be reopened to inherit the new user PATH.

## UX-013 (High usability, changed on request) - 2026-11-29: confirming a day was too complicated

The user could not confirm without typing a reported count, attaching three kinds of proof and waiting for Drive uploads, and had to open and close work days. By explicit instruction: confirmation is now one photo plus the driver signature and one button, stored locally without waiting for upload; days are created by the first saved truck; day closing, the reported-count field and bulk confirm were removed from the page (menu renamed to ยืนยันยอดประจำวัน). Managers only can confirm. Confirmation is not an upload acknowledgement: fileIds stays empty and each file keeps its own upload status. Old closed days can still be reopened. saveEvidence, verifyDaily and closeDaily remain in the domain code but the page no longer calls them. Firestore Rules unchanged. Regression: src/test/evidence.test.ts, src/emulator-test/cloudSync.test.ts, e2e/daily-workflow.spec.ts, e2e/company-roles.spec.ts. Gate: frontend 502/502, backend 20/20, Rules 17/17, integration 15/15, typecheck, lint, build, smoke, browser 82/82 on temporary port 5184 (a button colour fix followed, checked by screenshot). Real Drive upload after confirmation and a real phone NOT VERIFIED. Not committed or deployed.

## UX-012 (Medium, fixed) - 2026-11-29: daily page repeated itself and had no camera button

Reported on the verify-and-close page. Three ways to open history, two trip correction sections plus a third trip list, and a "take photo" input that on desktop only opened the file chooser. History is now one picker, trip correction one section, and the page reads as three steps (count, evidence, verify and close). A camera button (getUserMedia) was added to daily evidence and the Drive upload form. While testing, opening the camera twice under React Strict Mode produced a black photo; the device is now opened once and an ended camera shows an error instead of allowing a shot. Regression: src/test/CameraCapture.test.tsx, e2e/daily-workflow.spec.ts. Gate: frontend 498/498, backend 20/20, Rules 17/17, integration 14/14, typecheck, build, smoke; browser 81/82 on temporary port 5184, the one failure (search-fleet-prices) passed on rerun 3/3. Real webcam and phone camera NOT VERIFIED (the Edge fake camera ends tracks at random, also outside the app). Not committed or deployed.

## UX-011 (Medium, fixed) - 2026-11-28: the daily minus button seemed to do nothing

Reducing a count requires a reason; with the reason box empty the write was refused and the message appeared far above the table. The button now opens a confirmation with an editable reason. The truck window on the record page can also add, edit and delete trips. Regression: src/test/quickRecord.test.tsx, e2e/quick-record.spec.ts. Gate: frontend 489/489, backend 20/20, Rules 17/17, integration 14/14, build, smoke, browser 82/82 (port 5184). Not deployed.

## UX-010 (Medium, changed on request) - 2026-11-28: three similar names under trip recording

Pages are now บันทึกเที่ยว, ตรวจยอดและปิดวัน and ประวัติแบบเดิม. The old list no longer adds records; view, edit and delete remain. Regression: browser specs updated (e2e/legacyTrip.ts seeds a record to exercise the old form). Gate: frontend 484/484, backend 20/20, Rules 16/16, integration 13/13, build, smoke; browser 81/82 in the full run, then the one failing spec file rewritten and rerun 4/4.

## BUG-024 (High, fixed in app; environment part OPEN) - 2026-11-28: one refused record locked the whole app

Real project: creating drivers that carry a nickname was refused (403) and the app showed "cannot verify company access". Fix: after a refused write, access is checked again; if it still passes, the workspace stays open and the record is named on the sync page. Lost access still closes it. Regression: src/test/App.auth.test.tsx. Cause of the refusal: the deployed Firestore Rules are probably older than the repository (emulator: pre-2026-11-09 Rules refuse exactly this shape; current Rules accept it). **Confirmed 2026-11-28:** the ruleset in force from 2026-11-09 (723bf2de) lacked nickname, driver link and soil price support. A new ruleset (393966b4), identical to the repository, was published at 13:12:52 UTC (not by the agent); backups of both are in Documents/ConstructionOps-Recovery. Whether the queue has drained is NOT VERIFIED. Earlier note: the refused record still blocks later queue items until they are. Gate: frontend 474/474, backend 20/20, Rules 16/16, integration 13/13, build, smoke, browser 82/82 (port 5184).

## UX-009 (Medium, fixed) - 2026-11-28: two identical edit/delete pairs on one truck row

The user could not tell the truck buttons from the driver buttons. One pair remains; the truck form edits driver name, phone and nickname, and deleting a truck offers to delete its driver (unticked by default). Regression: src/test/FleetList.test.tsx, src/test/deleteUi.test.tsx, e2e/search-fleet-prices.spec.ts. Browser run covered the six affected specs (23/23), not the whole suite.

## Import, deletion and recording defects - 2026-11-28 (refactor)

All fixed on branch `feat/operation-first-ui`.

- BUG-018 (High / data mapping): re-importing existing trucks applied only the driver link; type, phone, team, capacity and detail were silently skipped and the preview hid them. Preview now shows every column and the differences. Regression: src/test/importAllColumns.test.ts
- BUG-019 (High / data loss): update mode replaced stored values with blank sheet cells. Blank now keeps the value unless clearing is chosen. Regression: importAllColumns, truckNickname
- BUG-020 (Medium / duplicates): a blank province created a second truck. Regression: importAllColumns
- BUG-021 (Medium / identity): a driver could be linked by nickname alone. Now needs phone, team or past-link evidence. Regression: importAllColumns, fleetReset
- BUG-022 (Medium / scale): the parser stopped at 1,000 rows. Regression: truckSheetDiscovery, importAllColumns
- BUG-023 (High / performance, found while building quick recording): every daily write copies the whole day into the local audit. Quick taps now write a compact entry. The detailed daily page still writes full copies (OPEN, Medium). Regression: src/test/quickRecord.test.tsx
- LIMIT-001 (Medium, OPEN): one daily record holds about 680 trips (750 KB). Splitting it needs a model and Rules change.

## ENV: Drive OAuth client has no registered origin — 2026-11-28

**OPEN / High configuration / Phase 1/4/8.** User reports `401 invalid_client, no registered origin`. Reproduced without signing in: Google Identity Services with the local `VITE_GOOGLE_CLIENT_ID` (number prefix 245282823476, suffix `...cl2`) returns the same error from both `http://localhost:5173` and `http://127.0.0.1:5173`. The Firebase login button uses a different client and reached Google's e-mail page. Fix is in Google Cloud Console (add the JavaScript origins to that client); no application change, so no automated regression applies. Retest: Drive connect from `http://localhost:5173`.

**Origins added — 08/12/2569:** the Google Auth Platform client page for `245282823476-…cl2` ("Construction Ops Drive Backend", project `khok-kloi-backhoe-engineering`) now lists `http://localhost:5173`, `http://127.0.0.1:5173` and `https://khok-kloi-backhoe-engineering.web.app` as Authorized JavaScript origins (user-supplied console screenshot, same date). A real connect from the app is still NOT VERIFIED; origin changes can take minutes to propagate. The login-time Drive sync modal added on the same date reports the connect outcome directly, so the first real sign-in on `http://localhost:5173` doubles as the retest.

## DATA-002 / UX-007 — missing master parents and inconsistent local origins — 2026-11-12

**RESOLVED for the reported missing-parent error / High availability / Phase 1/4/8.** Actual Firestore had three trips without project/master parents; fresh restoration correctly failed with missing-project/truck/driver/source errors. Original same-account Chrome Profile 2 localhost IndexedDB retained 2 projects/92 masters/3 trips. Existing validated missing-only restoration plus normal sync recovered all **97 operational records**, confirmed by real server reads. No validators bypassed, records deleted or relationships invented. Historical Drive-file bytes/access remain NOT VERIFIED. [Exact source location, backup and evidence](DATA_RECOVERY_2026-11-12.md).

Prevention: strict dev port 5173 and canonical loopback gate, retaining legacy storage for same-account backup and blocking redirects on read errors. Targeted **26/26**, exit 0: orphan recovery, original parents, replay/fresh-device fixtures, legacy/error/identity/privacy checks. Full Windows gate **exit 0**: frontend **392**, backend **20**, Rules/storage **14**, integration **10**, E2E **73** (2.9 minutes), tooling **4**; other checks PASS, 59 existing warnings/zero errors, no skips. Cleanup **exit 0**; no phase/deployment completion claim.

## BUG-021 — backend grant issuer is unbound during an OAuth client migration — 2026-11-11

**FIXED in local source**, baseline `978a1ae`. Grants are isolated by UID/client in additive storage, with authenticated client attribution inside encryption. Legacy/other-client originals remain; matching grants renew normally. Frontend rejects old/mismatched backend attribution. Full Windows `npm.cmd run check`, **exit 0**: frontend **383/383**, backend **20/20**, Node Rules/storage emulator **14/14**, frontend emulator integration **10/10**, E2E **71/71** (3.6 minutes), tooling **4/4**; format/lint/typecheck/build/smoke PASS, 59 warnings/zero errors. Cleanup exit **0**. [Detailed evidence and rollout prerequisites](DRIVE_OAUTH_BINDING_2026-11-11.md). Earlier OPEN diagnosis below is historical; real-service/remote rollout remains open.

**OPEN / High migration priority / Phase 4/8 backend renewal**, baseline `83914fa`; independent of BUG-020's corrected browser cache. The existing backend stores encrypted credentials by UID without client attribution. In an isolated source diagnostic, `session()` returned a synthetic previous-app access token without a provider refresh; changing server environment values alone cannot prove that a still-valid stored token was issued to the newly selected app. `exchange()` also falls back to the previous refresh token without comparing OAuth clients. No actual server credential or cloud record was inspected or changed.

Required regression for the coordinated backend migration: a grant sealed under a different/missing OAuth client must not be returned or reused for the personal client; fresh matching grants must renew normally, preserve account isolation and retain legacy encrypted originals. The remote client's actual configuration/records are NOT VERIFIED. Localhost uses the existing direct personal-client flow and does not call this unverified backend. Re-enabling backend renewal depends on a reviewed migration and separately authorized remote configuration/deployment; do not delete grants or rotate the encryption key to pass acceptance. Concrete handoff: PERSONAL_OAUTH_SWITCH_2026-11-11.md.

## BUG-020 — cached Drive authorization is not bound to its OAuth application — 2026-11-11

**FIXED in local source.** Full Windows `npm.cmd run check` **exit 0**: frontend **381/381**, backend **15/15**, Rules **11/11**, integration **10/10**, E2E **71/71** (5.6 minutes), tooling **4/4**; format/lint/typecheck/build/smoke PASS, 59 warnings/zero errors. The switch/new authorization, same-context reload and other-context preservation regressions pass. ENV-005 backend/real-service acceptance and BUG-021 remain open; no production correction is inferred.

**High prevention / Phase 1/4/8**, baseline `83914fa`. During ENV-005's user-authorized OAuth switch, source inspection found that browser Drive sessions were keyed only by owner, so a non-expired token from the previous OAuth application could be reused after changing Client ID or backend transport. This is a reproduced cache-attribution defect, not evidence of unauthorized cloud reads or cross-user data access. Correction: namespace tab-scoped browser credentials by the configured public OAuth Client ID and backend URL; require fresh authorization in a different context while retaining old context/legacy storage untouched. Owner isolation, expiry, malformed storage rejection and memory fallback remain in place. Regression: module reload under company/personal clients, direct/backend transport changes, and an unbound legacy token; all previous session tests remain enabled.

Targeted Drive/session/UI/Google-identity suite: **60/60**, exit **0**. A same-context reload assertion was added before the complete gate. Full-gate results and local-only OAuth configuration limits are recorded in PERSONAL_OAUTH_SWITCH_2026-11-11.md after verification. No IndexedDB, pending originals, encrypted backend credentials, cloud files or grants were deleted.

## ENV-005 — Drive consent uses the company app instead of the intended personal project — 2026-11-11

Follow-up: the user supplied the personal project's public Web client. Local ignored configuration now selects that client; the live Vite OAuth module contains the supplied client and no previous company client. Localhost temporarily uses the existing direct browser OAuth path because remote Render client/secret pairing cannot be verified or changed from this session. The previous backend URL is retained in an ignored comment for coordinated restoration. Browser credentials are isolated by client/transport (BUG-020). **Local client selection corrected; remote backend automatic-renewal and real consent/file acceptance OPEN.**

**OPEN / High configuration priority / Phase 1/4/8**. User reports that Drive renewal opens **TQM App Beta**, while the intended OAuth project is `khok-kloi-backhoe-engineering`. Current ignored local configuration selects that Firebase project, but its OAuth client has a different project-number prefix from the Firebase app. The frontend supplies this explicit client to Google's consent flow; the consent display name is controlled by that client's Google Auth Platform branding. The prefix difference alone does not establish account ownership, but the supplied consent name and user's explicit project requirement identify a configuration mismatch requiring review.

Read-only diagnosis on baseline `83914fa`: local Firebase/Google public identifiers inspected without printing secrets; no local backend environment file or authenticated Firebase CLI project access is available. Remote backend client/secret pairing remains **NOT VERIFIED**. Do not rename or repurpose the company OAuth application. The missing prerequisite is the personal project's public Web OAuth Client ID; requested from the user with its exact project Console link. Never request a client secret in chat or put it in frontend configuration.

Resolution requires selecting the reviewed personal Web client for `VITE_GOOGLE_CLIENT_ID` and matching backend `GOOGLE_OAUTH_CLIENT_ID`/server-only secret, then real reconnect/renewal acceptance with the intended consent branding and account. Preserve Firebase project, owner namespaces, pending originals, encrypted credentials and existing Drive mappings/data. Do not delete old grants or records or change remote environments without an explicit coordinated action. No configuration/source/service changes, consent grant, deployment or real account validation performed in this diagnostic turn. Existing automated gate results are historical, not proof of this configuration correction.

## BUG-019 — Sheets reader hardcodes the Trucks tab despite the URL — 2026-11-11

**FIXED in local source; authenticated real-file acceptance OPEN.** Final Windows `npm.cmd run check` **exit 0**: frontend **378/378** (60 files), backend **15/15**, Rules **11/11**, emulator integration **10/10**, E2E **71/71** (4.2 minutes), tooling **4/4**; format/lint/typecheck/build/smoke PASS, 59 warnings/zero errors, no skipped tests. Two new browser tests prove current-input file selection, Thai tab discovery, gid, preview/confirmation, pending storage and preference reload with isolated provider mocks. Detailed evidence: [SHEETS_TAB_DISCOVERY_2026-11-11.md](SHEETS_TAB_DISCOVERY_2026-11-11.md).

**Medium / Phase 1 Sheets import**, baseline `7de0e34`. The user reports `ไม่พบชีต Trucks หรือช่วงข้อมูลไม่ถูกต้อง กรุณาคงชื่อชีต Trucks` after importing the supplied Google URL. The panel passes the input's spreadsheet ID correctly, but the adapter hardcodes `'Trucks'!A1:Z1002`, ignores URL `gid` and does not inspect actual tab titles/grid dimensions. The previous renamed-sheet correction applied only to XLSX. A read-only anonymous request to the supplied file returns **401**; actual authenticated tab contents remain unexamined.

Correction: inspect metadata from the entered file, discover schema-matching data tabs, follow explicit `gid`, escape titles, clamp ranges to grid dimensions and reject ambiguous populated tabs. Skip example/reference tabs and empty template tabs; retain preview/confirmation and pending storage. Remember file/tab preferences atomically per account with legacy string-ID compatibility. Regression tests cover URL propagation, Thai/apostrophe titles, gid zero/missing/invalid, multiple tabs, no headers, status/size/row errors, account isolation and preference rollback. Browser provider mocks remain separate from real Google evidence.

## Local assets and import regressions — 2026-11-11

Final validation: Windows `npm.cmd run check`, **exit 0**, frontend **354/354**, backend **15/15**, Rules **11/11**, emulator integration **10/10**, E2E **69/69** (4.4 minutes), tooling **4/4**; format/lint/typecheck/build/smoke PASS, 59 lint warnings/zero errors. No skipped tests. Details: [LOCAL_IMPORT_FIXES_2026-11-11.md](LOCAL_IMPORT_FIXES_2026-11-11.md).

- BUG-016 (Medium / Phase 1/8), **FIXED in local source**: production base `/construction-ops/` was applied to local development while logo/login artwork/worker paths assumed `/`. Branding requests returned 404. Correction: root local development, base-aware branding, scoped PWA/manifest/precache and real hosted-subpath browser checks; retain the origin and IndexedDB data. Includes BUG-015 smoke correction.
- BUG-017 (Medium / Phase 1 truck import), **FIXED in local source**: supplied workbook has one sheet named `รถบรรทุก`, all ten required headers and 64 data rows. The reader unconditionally requested `Trucks` and replaced the missing-sheet error with a generic Excel failure. Correction: retain explicit Trucks priority; otherwise identify exactly one schema-matching data sheet, exclude Examples/Instructions/Tags, reject ambiguous sheets. Synthetic regressions cover success, missing headers and ambiguity. Actual supplied file read-only check after correction: **64 rows, zero row errors**, no operational write or private workbook committed.
- BUG-018 (Medium / Google Sheets integration), **dependency FIXED in local source; real acceptance OPEN**: user reports `Drive ไม่อนุญาต`; Sheets import calls Drive `/about` to verify email before contacting Sheets, making Sheets depend on Drive API/permissions. A real remote 403 reason is not independently established. Correction: request Sheets plus OpenID/email scopes and verify the authenticated email using Google's UserInfo endpoint, preserving same-account checks and avoiding Drive API calls. Unit tests cover partial consent, mismatching/unverified identity, network/status failures and account change during consent. Actual Google consent/API success remains **NOT VERIFIED**.

## BUG-015 — production smoke assumes root base, 2026-11-11

**FIXED in local source / Medium / Phase 8**, baseline `f0bb5de`. Reproduction: `npm.cmd run check` passes formatting/lint/typecheck, frontend 330/330, backend 15/15, Rules 11/11, emulator integration 10/10 and build, then exits **1** at `scripts/smoke.mjs:14`: `/company-logo.jpg` returns **404**, expected 200. Current Vite base is `/construction-ops/`; the smoke script assumes root asset paths. Browser E2E was not reached. Regression command: `npm.cmd run smoke`, then the complete gate after reviewing base-path handling. Local development at `http://localhost:5173/construction-ops/` and its React/CSS/Vite entries return HTTP 200. Recorded during the localhost-start request; no deployment or application configuration change was made.

## Novice UX and demo review — 2026-11-10

- UX-007 (Medium / Phase 8): inner-page help/labels were small and faint; Sheets content touched its border, headings/controls lacked consistent separation, and technical status codes made routine work harder to understand. Added clear Thai page descriptions/three-step help, workflow menu groups, 14–16 px controls, 20 px section headings, 8+ px label gaps, 16 px control-group gaps, 20–24 px panel spacing, mobile stacking, focusable report scrolling and filter recovery. Preserve 48 px daily-work controls; the first complete regression caught a 46 px override, which was corrected without lowering the assertion. Browser checks cover guides, keyboard scrolling, gap measurements and no document overflow at desktop/tablet/mobile sizes.
- BUG-014 (Medium / Phase 6/overview): project counts read only legacy single-trip records, so a project with 80 daily trips displayed zero. Both overview project rows and project cards now aggregate operational report rows once per page. The DEMO regression checks 80 trips, unchanged pre-existing records and an 80-trip/1,200 m³ Excel readback.

Detailed implementation, intermediate failures/retests, final gate and source checkpoint: UX_UI_REPORT.md and ROADMAP_PROGRESS.md. DEMO records remain explicitly fictitious and unverified. The separate real Google Sheets account failure remains unresolved pending its actual error/origin; no OAuth or cloud deployment success is claimed.

UX-007 and BUG-014 **FIXED in `222ab69`**: final full gate exit 0 on 2026-11-10, frontend 330/backend 15/Rules 11/integration 10/E2E 67. All initial failed regressions were corrected and rerun; no tests or data-preservation assertions were disabled.

## UX-006 — duplicate reports and misplaced task controls (2026-11-09)

Phase 1/6/8, Medium usability. Reproduction: open Reports and Business Reports; both show overlapping trip data, and the former repeats trip editing. The generic page header also offers trip creation on Reports/Settings. Backup export and JSON restore live on different pages, duplicate review is buried in Settings, and a large local-mode banner repeats on every page. Completed-task notices persist when changing pages.

Consolidation: one Reports menu for summary/volume/reconciliation, retaining CSV/XLSX/PDF; the original trip list, editing, original-field CSV/PDF and duplicate review belong only to Trips; backup export/restore belong to Sync, preserving manager/operator guards. Keep local status compact in the header and full storage guidance in Sync. Page-specific notices clear on navigation while cloud failures remain in the sync channel. Overview keeps compact summaries/shortcuts; daily batch operations, engineering survey tools, financial estimates and context-bound evidence remain distinct workflows without merging records or verification states.

Regression: new App page-ownership tests and desktop/tablet/mobile E2E cover one report menu, date errors, trip-only list/editing/exports, preserved CSV/pending data, correct panel locations, duplicate decisions, invalid backup rejection and no page overflow. Existing wrong-account/stale/quota/offline restore, role restrictions, report exports and duplicate persistence tests are retained through the new entry points. **FIXED**: final `npm.cmd run check` exit **0**, frontend **322**, backend **15**, Rules **10**, integration **10**, E2E **64** (3.1 minutes), tooling **4**. Lint 59 warnings/zero errors. Initial exact-label E2E failure was corrected with an explicit select label; assertions remain enabled. Evidence/intermediate attempts: [PAGE_OWNERSHIP_REPORT.md](PAGE_OWNERSHIP_REPORT.md).

## UX-005 — sync details occupy every page (2026-11-09)

Phase 1/8, Medium usability. Reproduction: after an authorized cloud restore fails (for example, trip references are missing), open overview, projects or daily work. `App` rendered the full sync panel before every page title, including the long restore error, pending/conflict counts and backup controls. Expected: details in a dedicated menu, with a compact persistent indicator for problems.

Fix: a dedicated **ซิงก์และสำรองข้อมูล** menu owns the panel; a red dot with an accessible status/description indicates cloud errors, queued entry errors, conflicts and integrity issues. Ordinary pending/offline/local state does not imply an error or cloud acknowledgement. Sync timers remain at App scope. Resolve failures use the sync error channel. Navigation does not mutate stored data. Sidebar labels wrap and the desktop sidebar scrolls when space is limited.

Regression: `App.syncNavigation.test.tsx` tests successful navigation, pending preservation and queue/conflict/integrity errors; `App.auth.test.tsx` tests persistent restore failure and successful retry. `sync-navigation.spec.ts` exercises desktop/tablet/mobile browser layouts; existing offline/backup E2E now opens the dedicated menu. **FIXED**: final `npm.cmd run check` exit **0**, frontend **319**, backend **15**, Rules **10**, integration **10**, E2E **61**, editor tooling **4**, 59 lint warnings/zero errors. Initial type-selector and deferred-test timing failures were corrected without skipping assertions. Details: [SYNC_NAVIGATION_REPORT.md](SYNC_NAVIGATION_REPORT.md). Real Firebase/Drive restore errors remain separate acceptance work; this UI change does not repair or suppress missing cloud references.

อัปเดต 2026-11-09 (Asia/Bangkok). เก็บข้อบกพร่องแยกจากงานตาม roadmap และข้อจำกัดบริการจริง ห้ามปิด test หรือเดา PASS เพื่อปิดรายการ

| ID      | Phase / priority | Reproduction / impact                                                                                                                               | Fix / regression                                                                                                                                                                      | Status                                                        |
| ------- | ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| BUG-001 | 5 / High         | ส่ง synced upload ที่ owner อื่น, folder ว่าง หรือ context ไม่ตรงให้ verifyDaily/closeDaily; เดิม domain ไม่ตรวจครบ แม้ UI จะ listUploads แยก owner | `aa18632`: daily.evidenceFiles ตรวจ owner/project/date/truck/driver/folder และ distinct upload/Drive IDs; daily.test.ts ปฏิเสธก่อน verification/closure                               | FIXED; final npm run check exit 0; frontend 256 + E2E 42 PASS |
| BUG-002 | 6 / High         | รถมี 3 เที่ยว capacity 12 แล้วเพิ่ม 1 เที่ยว capacity 20, reported 5; segmented verification report ซ่อน reported count/difference                  | `4ad0958`: รวม reconciliation ต่อรถ/วันโดย sum snapshots, แสดง 4 vs 5, −1, 56 m³; partial driver/source filter ไม่เทียบยอดทั้งคัน; reports.test + daily-workflow E2E อ่านค่า CSV/XLSX | FIXED; final npm run check exit 0; frontend 256 + E2E 42 PASS |
| ENV-001 | tooling / Medium | Firebase CLI จบด้วย unexpected error แม้ emulator tests ผ่าน เพราะ config path เขียนไม่ได้                                                          | ใช้ XDG_CONFIG_HOME=/workspace/.cache/config; documented command; emulator exit 0                                                                                                     | RESOLVED on current cloud instance                            |
| ENV-002 | tooling / Medium | Default Playwright browser download ถูก network policy บล็อก แต่ system Chromium ใช้งานได้                                                          | `f7a6266`: optional PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ใน playwright.config.ts; ไม่เปลี่ยน default browser ของเครื่องอื่น                                                            | FIXED; system Chromium E2E PASS                               |

## Open roadmap work / verification gaps

### ENV-003 — real backend omits shared-company CORS header

**2026-11-12 real preflight retest: transport symptom RESOLVED on the configured remote service.** Both `http://localhost:5173` and `http://127.0.0.1:5173` now receive HTTP **204** with the exact allowed origin, POST and all requested headers including `X-Company-ID`. No deployment was performed by this review; the actual remote revision is not inferred. Authenticated member access/OAuth remain **NOT VERIFIED**. [Current evidence](LOCAL_CONNECTION_REVIEW_2026-11-12.md). The original reproduction below is historical.

2026-11-09, Phase 4/shared-company acceptance, **Medium**, **OPEN on the configured remote backend**. Send an OPTIONS preflight to the actual configured `/api/drive/session` with Origin `http://127.0.0.1:5173`, requested method POST and requested headers `authorization,content-type,x-requested-with,x-company-id`. The real service returns HTTP 204 and the correct allowed origin/method, but omits `x-company-id` from allowed headers. The browser therefore blocks a shared member's request before token exchange. The equivalent owner preflight without the company header passes. No authenticated request or production mutation was required to reproduce it.

Current `backend/app.mjs` already includes `X-Company-ID`; its existing behavior must be preserved. Remote source/configuration revision is not established by `/health`, so do not identify an exact deployed commit from this symptom. Regression: repeat both real OPTIONS requests and require every requested header to be allowed; owner and shared-member cases must both pass. Keep shared-member real acceptance open until a reviewed, separately authorized backend rollout/configuration correction and real retest. No deployment, secrets change, access-rule relaxation or fabricated OAuth success was performed. Details: REAL_SERVICE_ACCEPTANCE.md.

### ENV-004 — supplied published Rules deny owner bootstrap and omit company/data paths

2026-11-09, Phase 1/4/company, **High availability impact**, **OPEN on real-service acceptance**. The user supplied a Console screenshot of `admins/{ownUid}` with boolean `enabled: true` and then copied their published Rules. Those Rules explicitly contain `match /admins/{uid} { allow read, write: if false; }` and have no `companies` permission. Thus the authenticated frontend's admin read is denied before the company read, which would also be denied. Existing flat-trip-only Rules additionally omit current projects/masters/workspaces. The supplied text confirms the configuration mismatch; no authenticated remote export or publication was performed by the agent.

The current root `firestore.rules` already provides self-only admin GET and scoped company/data access. Fresh `npm.cmd run test:rules` exited **0**, Rules **10/10** and emulator integration **10/10**, including old flat-trip migration with preserved IDs and denial tests. Candidate SHA-256, archived supplied Rules, reviewed compatibility and exact manual publication/real retest steps: `docs/deployment/FIRESTORE_COMPANY_UPDATE_2026-11-09.md`. Do not fix only the first read or add global public permissions. Actual publication and successful owner-company access remain unverified until the administrator publishes the reviewed candidate and retries. No source change, privilege grant, deletion or deployment has been performed.

- GAP-P4: inventory-level orphan detection และ coverage ของ OAuth/partial failures ต้อง audit ต่อ; มี on-demand missing-file/metadata validation แล้ว ไม่ถือว่าขาดทั้งระบบ
- GAP-P5: open-day correction reason policy และ role/sync scenarios ต้องเทียบ Master อย่างเจาะจง
- GAP-P6: weekly/monthly grouping, export metadata/optional evidence refs, loose/compacted/design volume wording
- GAP-P7: survey import/2D visualization/orientation and interpolation acceptance mapping
- GAP-P8: current dependency audit, accessibility/performance/security review, production smoke-test plan
- EXT-001: real OAuth revocation/renewal, Google/Drive restore และ physical Android ยัง NOT VERIFIED; mock/emulator ไม่ปิดรายการนี้

## Updating an issue

บันทึก expected/actual behavior, safe isolated reproduction, baseline/affected files, severity, regression command, pass/fail counts และ commit hashเมื่อมี แก้ไขอัตโนมัติเฉพาะใน scope ที่ได้รับอนุญาต; ถ้าต้องใช้ credentials/hardware/deployment ให้บันทึก prerequisite จริงโดยไม่ขอ secret ในแชต

## Continuation fixes — 2026-11-08

| ID          | Phase / priority | Actual issue / correction                                                                                                                                                | Evidence / status                                                                                                  |
| ----------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| BUG-003     | 5 / Medium       | Open-day total reduction / changing an existing reported count could omit a reason. Added reason guard after version validation; +1/initial report stay fast             | FIXED `f1de5ac`; domain no-write/error tests and UI reason retry; final gate retained                              |
| BUG-004     | 7 / Medium       | Existing SVG Y coordinates grew downwards despite grid coordinates growing positive upward. SVG now maps Y=length−point.y; added explicit design-select accessible label | FIXED `6d2dcc4`; browser coordinate/import roundtrip and linear-contour tests                                      |
| PERF-001    | 8 / Medium       | Evidence references were rescanned for every daily segment, scaling poorly with history                                                                                  | FIXED `83fb12d`; indexed by session/row/fingerprint, per-row status; exact 5,000-record totals/reference benchmark |
| UX-001      | 8 / Medium       | Small controls in coarse-pointer layouts could fall below 44 px targets                                                                                                  | FIXED `83fb12d`; 800×1280 rendered target, keyboard and overflow E2E                                               |
| SEC-DEV-001 | 8 / Moderate     | Current full development dependency tree reports 31 moderate advisories (core/uuid/glob/minimatch chains); runtime frontend/backend 0, high/critical 0                   | OPEN; safe dry-runs assessed; no forced incompatible overrides. Track upstream and repeat before release           |

GAP-P4 isolated implementation closed with owner-scoped inventory and existing auth/upload coverage mapping (5dd6722); GAP-P5 closed with reason/authorization/sync evidence (f1de5ac); GAP-P6 closed with week/month/context/reference exports (3c1612a); GAP-P7 closed with CSV/XLSX imports and bounded 2D interpolation (6d2dcc4). The original gap list above is historical; current remaining work is ROADMAP_PROGRESS.md. GAP-P8/EXT-001 remain open for real-service/hardware/manual acceptance and dev advisory follow-up

Final validation: npm run check exit 0 — frontend 270, backend 10, rules 7, integration 8, E2E 46; formatting/lint/typecheck/build/smoke PASS. Initial test failures were diagnosed and retested, not skipped. No real data deleted, push or deploy performed

## Focused security review — 2026-11-08

See SECURITY_REVIEW.md for reproduction, fixes, scan scope and residual risks. No vulnerability-free certification is claimed.

| ID      | Priority  | Finding                                                                             | Action / evidence                                                                                                                                                 |
| ------- | --------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SEC-001 | Medium    | Account could change while ID token was awaited before sending a backend action     | Pre-fetch UID guard; mutation regression asserts zero requests                                                                                                    |
| SEC-002 | Medium    | XLSX compressed-size limit did not bound ZIP expanded resource declarations         | Shared archive preflight for truck/survey import; structural/budget tests and browser data-preservation regression                                                |
| SEC-003 | Hardening | Authenticated requests could repeatedly invoke provider operations without a budget | Bounded per-process per-UID 60/minute budget, 429/Retry-After; owner/capacity/expiry/provider-call tests. Edge/distributed controls remain outside this mechanism |
| BUG-006 | Low       | Oversized JSON body mapped to 503 instead of 413                                    | Safe payload_too_large response; HTTP regression                                                                                                                  |
| DOC-001 | Low       | README memory-only token description contradicted sessionStorage implementation     | Document actual tab-scoped access-token behavior and XSS boundary                                                                                                 |

Remaining: SEC-DEV-001 (31 moderate development findings; runtime 0), staging CSP/frame-policy compatibility, edge/distributed throttling, hostile-file fuzzing/worker isolation and real-service/device acceptance. No real production attack or cleanup of user records was performed

## Desktop-first review — 2026-11-08

UX-002 (Medium): at 1440px the business report table could widen the entire document because table-scroll overflow styling existed only in a max-width 1100px media query. Added a global inner-scroll container and flex min-width guard; the final evidence column remains reachable by scrolling inside the table. Desktop regression checks document width and rightmost column access. Checkbox filters also use a compact horizontal desktop layout while retaining the touch label target

The user explicitly deferred physical Android acceptance and prioritizes desktop web feature review; this changes delivery priority, not Android test outcomes. Isolated review captured 10 synthetic-data screens at 1440×1000 without page errors or document overflow. Lazy modules are awaited before captures. No real Firebase/Drive confirmation or production deployment was fabricated

UX-002 FIXED: final full gate exit 0, 47 E2E passed including desktop inner-scroll regression; source remains compatible with existing touch/tablet regression.

## Approved extension regression — 2026-11-08

- BUG-007 (Medium / Phase 1): asynchronous App sync could finish after unmount and call React setters after its environment was removed. Reproduced as an unhandled rejection in the full suite. Mounted-session guards now stop subsequent sync work and UI updates; deferred-pull/unmount regression asserts pending trips remain and no push occurs
- BUG-008 (Medium / extension restore): shuffled workspace arrays could push evidence/reversal before its prerequisite and repeatedly stop before reaching the prerequisite. Dependency-priority ordering now pushes daily/original expense first. Emulator regression reverses a multiple-event array, syncs twice and restores an independent device without duplicate reversal
- UX-003 (Low / extension review): duplicate-decision select's wrapping label included option text, preventing an unambiguous exact accessible label. Explicit select label fixed; desktop/tablet/mobile human-review E2E passes
- DOC-002 (Low / settings): UI still described trips-only cloud sync and omitted JSON backup from advice. Corrected current data categories and backup guidance; removed environment-file instructions from the product flow

Full validated counts and boundaries are recorded in EXTENSIONS_REPORT.md. All initial failures were addressed; tests were not disabled.

BUG-007, BUG-008, UX-003 and DOC-002 FIXED in `246a174`: full gate exit 0, frontend 294/backend 11/rules 8/integration 9/E2E 55. No unhandled late-update rejection remains in the final run.

## Shared company follow-up — 2026-11-08

- BUG-010 (Medium / roles): operator transaction read-before-create was denied for a missing workspace because the financial read guard accessed a null resource. Separate missing-document get permission from filtered list permission; regression covers get+create and direct financial read denial
- BUG-011 (Medium / roles): concurrent membership downgrade and company-name snapshot could reapply a captured old role. Watchers now carry the latest role, stop after revocation/unsubscribe and ignore cached authority changes; interleaved callbacks and stale-listener tests pass
- DATA-001 (High prevention / roles): reusing a cloud upload ID in two member caches must never overwrite pending originals. Added a compound-key upload store without removing the legacy store; same-ID byte fidelity and additive upgrade tests pass
- UX-004 (Low / roles): mobile hid the sidebar role display. Shared workspaces now show company and role in a wrapping header; three viewport role-UI simulations pass

BUG-010, BUG-011, DATA-001 and UX-004 are fixed in `7fae411`. Full company gate exit 0 on 2026-11-09: frontend 310/backend 14/Rules 9/integration 10/E2E 58. Company-access checks include direct forbidden requests and immutable original-byte preservation. Existing production and hardware limits remain open; see COMPANY_ACCESS.md.

## Bug/security scan — 2026-11-09

Reproductions, scanner versions/scope and regression details: [SECURITY_SCAN_2026-11-09.md](SECURITY_SCAN_2026-11-09.md). Baseline `cbef922`; current final-gate counts/source are in ROADMAP_PROGRESS.md. No production data or credentials were used for attack reproductions.

| ID      | Phase / priority   | Confirmed reproduction / fix                                                                                                                                                                                          | Regression / status                                                                                                                                                                                          |
| ------- | ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| SEC-004 | 3/5 / High         | Operator could move sealed evidence to an open day's context; supervisors/client reopen could overwrite historical proof. Freeze context/generation, require supervisor invalidation and start new proof after reopen | Before-fix emulator request succeeded; after-fix Rules denial, valid new-generation/restore permissions, immutable originals/closures and browser reclose. FIXED in source; production rollout not performed |
| SEC-005 | backend / Medium   | Original AES-GCM decryptor accepted a synthetic 4-byte truncated tag under Node 24. Pin 16-byte tags and validate IV/tag lengths                                                                                      | Backend rejects shortened tags/malformed IVs and retains valid version-1 decrypt/owner isolation. FIXED                                                                                                      |
| BUG-012 | 3/company / Medium | Different member/role cache keys produced disconnected proof IDs for one company row. Use company identity and reuse matching legacy/current proof                                                                    | Two members' photo/signature combine; both pending originals retained. FIXED                                                                                                                                 |
| BUG-013 | 6 / Medium         | Reference index mixed identical-fingerprint historical/current proof and included stale verification Drive IDs                                                                                                        | Select exact verified record or current generation only; reference/totals and 5,000-record benchmark pass. FIXED                                                                                             |

SEC-DEV-001 remains OPEN: fresh full development audit is **23 moderate**, 0 high/critical; frontend/backend runtime audits both 0. Earlier 31-finding totals are historical. Compatible dry-run made zero installed version changes; no lockfile change or forced upgrade. Semgrep retains four manually reviewed HTML warnings at two escaped-report locations and one parser limitation; no suppressions were added. Redacted Gitleaks history/current-tree scans found no secrets within their documented scope. Real-service/hardware and staging hardening follow-ups remain open.

## Delete actions, fleet drivers and Sheets import - 2026-11-28

- BUG-014 (High / data mapping, fixed): importing the truck sheet left every truck at "no driver". Reproduction: import the ten-column sheet; the person's name is in the nickname column, the importer stored it on the truck and never created a driver or set driverId. Import now creates/links drivers and can repair existing trucks without overwriting them. Regression: src/test/driverImport.test.ts, e2e/delete-and-fleet.spec.ts
- UX-007 (Medium / master data, fixed): the Google Sheets link field looked removed. It was still rendered, but the uncommitted fleet simplification of the same day moved it below the full truck list. It now opens from a button in the page header, above the list. Regression: e2e/delete-and-fleet.spec.ts
- BUG-015 (Medium / master data, fixed): a team-tag filter chosen on trucks stayed applied on source, customer and soil tabs and hid their records. Team tags are now limited to trucks and drivers. Regression: src/test/deleteUi.test.tsx
- UX-008 (Medium / all record lists, fixed): delete was only inside the edit form, unstyled, with no explanation of references. Shared row actions and confirmation dialog added. Regression: src/test/deleteUi.test.tsx, src/test/dailyDelete.test.ts
- BUG-016 (Medium / data integrity, fixed, found by review): delete checks missed evidence truck/driver IDs, upload truck/driver IDs and customer names used by projects
- BUG-017 (Medium / sync, preventive, found by review, not reproduced before the fix): a deleted truck could be pushed after its replacement with the same plate and be refused by the plate claim. Truck/tag deletions are now pushed first. Emulator regression: reset then re-import in one sync

Open: the truck sheet itself has incomplete plates (0357, 6942, 80-006), a blank province, province text "สุราษ" and two rows without a name. These are source data and were not altered.

- BUG-018 (High / sync, fixed, reported by the owner 2026-12-29): a browser could not restore anything from Cloud since 29/11 because trucks/drivers pointed at team tags that do not exist there, so newer projects looked lost. Reproduction: pull a master record whose tagIds names a missing tag. Missing team tags are now ignored by the integrity check (references are kept). Regression: src/test/cloudSync.test.ts, src/test/daily.test.ts
