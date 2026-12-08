# Roadmap progress — Construction Ops

## Silent Drive sync and result modal after login - 08/12/2569

User request: sync Google Drive automatically the moment a web login succeeds, and show a success/failure modal before use. New headless module `src/driveAutoSync.ts` reuses an existing tab session or connects **silently** (token client `prompt:''`, or backend renewal when `VITE_DRIVE_BACKEND_URL` is set), verifies the Drive account matches the login, then drains the pending upload queue through the exact existing per-file pipeline (prepare → upload → metadata → save) with the same upload lock. Nothing marks a pending record as verified; failed files stay queued with their own error. `src/DriveSyncDialog.tsx` reports progress, then success (green) or failure (red, `role="alert"`) with uploaded/failed/pending counts and a รับทราบ button; hiding during the run still shows the result once. App wiring triggers once per login when the workspace is ready, retries once if the login was offline, and stays inert in local mode or without a configured client. The e2e servers strip all `VITE_*` keys, so browser tests are unaffected by design. Regression: `src/test/driveAutoSync.test.ts` (9 cases: skips, offline, silent connect, no grant, account mismatch, session reuse, backend renewal, partial failure, mid-run expiry) and `src/test/driveAutoSyncApp.test.tsx` (4 App wiring cases). Gate: one uninterrupted `npm.cmd run check` **exit 0** — format, lint 0 errors/66 warnings, tooling 4/4, typecheck, frontend **519/519**, backend **20/20**, Rules **17/17**, emulator integration **15/15**, build, smoke, E2E **82/82** (5.0 minutes). Two earlier gate invocations on the same code failed only in E2E under heavy concurrent machine use (known-flaky `search-fleet-prices`, rerun 3/3 pass; one 49-minute hung `truck-excel` teardown while the dev server and manual testing ran in parallel) — recorded as environment, not code; a clean rerun passed fully. NOT VERIFIED: real Google sign-in with the new silent flow, a real Drive connect from `http://localhost:5173` (origins were added in Google Auth Platform on 08/12/2569 per user screenshot; first real login doubles as the retest via the new modal), backend renewal on Render, physical devices.

## Thai Buddhist-era dates on every screen - 08/12/2569

User request: every point that shows a date uses dd/mm/yyyy with the Buddhist Era year, e.g. 06/11/2569. New display helpers `displayDate`/`displayMonth` in `src/domain.ts` convert ISO `YYYY-MM-DD` (and `YYYY-MM` month keys) to `dd/mm/2570`-style text and return invalid input unchanged; storage, filters, grouping, sync and Rules keep ISO. Converted display points: app header date, project start/end (cards, view, cloud preview), trip lists/labels and the trips CSV export, daily session picker, quick-record day header and search (search matches ISO and formatted), evidence lines, Drive trip picker, duplicate review, finance entries and rate effective dates, survey saved-job list, audit/closure/review timestamps through `workTimestamp`, report tables (daily/verification date column, date/weekly/monthly group keys, team matrix day headers), report metadata (`สร้างเมื่อ`, from/to filter text), CSV and print. XLSX now writes the formatted text with `@` cells instead of CE-era `Date` objects, because Excel has no native Buddhist-Era date type; numeric cells are untouched. Native `<input type="date">` pickers keep the browser's own presentation. Regression: `src/test/domain.test.ts` (format success, leap year, invalid passthrough, month keys), report/team-report format assertions, updated `App.pageOwnership`, `trip-date-filter` and `daily-workflow` expectations. Gate (below) ran as one uninterrupted command.

## Java runtime for the Firestore emulator - 08/12/2569

Resolves ENV-006 in [BUG_TRACKER.md](BUG_TRACKER.md). No Java existed on the machine (`java`/`JAVA_HOME` empty, no JDK directories). Downloaded the Eclipse Temurin JDK **21.0.13.1+2 (LTS)** x64 zip from the official Adoptium latest-GA API, verified SHA-256 `bbebea1469996b276683c9299c227b294f85c847039c82633218186a4ad4fbf2` against the API checksum (205,447,663 bytes), and installed to `C:\Users\jane_\.jdks\jdk-21.0.13.1+2`. User-level `JAVA_HOME` was set and the JDK `bin` was **appended** to the user PATH with every previous entry preserved. `java -version` reports 21.0.13.1 LTS; the optional portable cache `%TEMP%\construction-ops-java21` from `scripts/rules-test.mjs` remains supported and unused. With Java present, `npm.cmd run test:rules` passed (Rules 17/17, emulator integration 15/15) and the full gate below completed in a single command, exit 0. Existing terminals must be reopened (or restarted VS Code) to inherit the user PATH. Emulator results are still not real-service verification.

## Full gate with emulator - 08/12/2569

Windows, from `C:\` (upper case), `CI=true`, `JAVA_HOME` set: `npm.cmd run check` **exit 0 in one uninterrupted run** — format PASS, lint 0 errors/65 warnings, editor tooling 4/4, typecheck PASS, frontend **506/506** (80 files), backend **20/20**, Firestore Rules **17/17**, emulator integration **15/15**, build PASS, smoke PASS, browser E2E **82/82** (5.6 minutes, default port 5174 free this time). After that run, four remaining raw-timestamp display points (cloud preview, day-closure history, duplicate-review status, survey job list) were converted to `workTimestamp` and the identical command was run again on the final code: exit 0 with the same counts. NOT VERIFIED: real Google/Firebase/Drive services, printed paper output, physical devices (Android deferred).

## Web app deployment of 96dc603 - 2026-11-29

User instruction: commit, push and deploy. main fast-forwarded; built with --base=/ and published to Firebase Hosting only (Rules unchanged). Without signing in: HTTP 200, bundle index-BGg8ODeQ.js, sign-in button, no page errors, new report code in the live bundle. NOT VERIFIED: signed-in reports and printed output.

## Soil type column in reports - 2026-11-29

User request: daily and verification reports (screen, PDF, CSV, XLSX) show the soil type right after the source; report rows are split by soil type so two soil types of one truck are not merged. Totals and money are unchanged. Gate: format, lint (0 errors), typecheck, frontend 503/503, backend 20/20, Rules 17/17, integration 15/15, build, smoke, browser 82/82 (port 5184). Printed PDF appearance NOT VERIFIED on paper.

## Web app deployment of d1db3fd - 2026-11-29

User instruction: merge to main and deploy. Final gate on the committed code: format, lint (0 errors), typecheck, frontend 502/502, backend 20/20, Rules 17/17, integration 15/15, build, smoke, browser 82/82 (temporary port 5184). main fast-forwarded and pushed; built with --base=/ and published to Firebase Hosting only (Rules unchanged). Without signing in: HTTP 200, bundle index-D4vijlCw.js, sign-in button, service worker scope /, no page errors, new camera text in the live bundle. NOT VERIFIED: signed-in use, Drive upload after confirmation, real webcam or phone. This supersedes the "uncommitted" notes of UX-012 and UX-013.

## Web app deployment - 2026-11-29

User instruction: published 3e3a4c3 (minus button and truck window editing) to Firebase Hosting; Rules unchanged. Without signing in: sign-in button, no errors, Google sign-in window opens, new text present in the live bundle. main fast-forwarded. Signed-in use NOT VERIFIED by the agent.

## Deployment of rules and web app - 2026-11-28

User instruction. Previous live rules (393966b4) matched the repository and were backed up; published ruleset ce46e479, verified identical to firestore.rules. Then built 9d3db99 with --base=/ and published to Hosting. Without signing in: sign-in button present, service worker scope /, no errors, Google sign-in window opens, new filter text present in the live bundle. main fast-forwarded. NOT VERIFIED: signed-in use, customer contact sync on the real project, realtime between two devices, physical devices.

## Realtime, customer contact, record filter and team colours - 2026-11-28

User requests after deployment. A Firestore listener signals the existing sync (30 s fallback kept); projects take two optional customer phones and a LINE ID; the record page filters by has-trips; team badges have fixed colours. firestore.rules changed (project contact fields) and is NOT yet published: projects using those fields stay queued until it is. Gate: frontend 488/488, backend 20/20, Rules 17/17, integration 14/14, build, smoke, browser 82/82 (port 5184). Not deployed. Realtime between two physical devices NOT VERIFIED.

## Deployment - 2026-11-28

User instructed push to main and deploy. main fast-forwarded to 6eb140e. GitHub Pages workflow run manually by the user (success). On the user's instruction the same commit was then built with `vite build --base=/` and published with `firebase deploy --only hosting` to https://khok-kloi-backhoe-engineering.web.app (also .firebaseapp.com). Checked without signing in: HTTP 200, service worker scope /, no console errors, Google sign-in window reaches accounts.google.com. Rules and data were not touched. NOT VERIFIED: completed sign-in, data sync, Sheets/Drive authorisation from the new origin (needs the origin in the OAuth client), physical devices. GitHub Pages stays published but its domain is not in Firebase authorised domains. Redeploy: `npx tsc -b && npx vite build --base=/ && npx firebase deploy --only hosting`; a plain `npm run build` produces the Pages path and must not be uploaded to Hosting.

## Import, bulk delete and operation-first UI - 2026-11-28

Baseline 5407060; checkpoint 729805c; commits 1b9571c, 21641fc, d980bc1 , 185c407 on branch feat/operation-first-ui. Details, limits and unverified items: [UI_UX_REFACTOR_PROGRESS.md](UI_UX_REFACTOR_PROGRESS.md). Windows, 2026-11-28, from C:, CI=true: format:check, lint (0 errors, 65 warnings), tooling 4/4, typecheck, frontend 471/471, backend 20/20, Rules 16/16, emulator integration 13/13, build and smoke each exit 0; browser suite 82/82 exit 0, run separately on port 5184 because another project holds 5174 (files restored afterwards). A single uninterrupted `npm run check` is therefore not claimed. Commit and push authorised by the user; not merged to main, not deployed. Real services and physical devices NOT VERIFIED.

## Delete actions, driver mapping and Sheets import - 2026-11-28

User request: standard delete everywhere records are editable, project view/edit/delete, fleet add buttons at the top like soil sources, no team tags outside trucks/drivers, plate and driver shown together, fleet reset preparation and restoration of the Sheets link feature. Baseline 5407060 plus the earlier uncommitted changes of the same day, which are preserved. Work is uncommitted; no push, deploy, cloud write or real data reset. Reset is a user-operated tool in the master data page and was not run on real data. Finance entries, soil price history, evidence and originals stay append-only by design and have no delete button. Windows 2026-11-28 from C:, CI=true npm.cmd run check: format, lint (0 errors, 63 warnings), tooling 4/4, typecheck, frontend 442/442, backend 20/20, Rules 16/16, integration 13/13, build and smoke PASS; its E2E step could not start (exit 1) because another local project held port 5174. npm.cmd run test:e2e was then run with the test port temporarily changed to 5184 and the files restored: exit 0, 79/79. A single uninterrupted check exit 0 is therefore NOT claimed. Real Google login, real Sheets import with this build, real Cloud sync of the new deletions and physical devices are NOT VERIFIED. Observed: origin/feat/integrate-local-cloud-20261122 and origin/feat/google-allowlist-rbac hold commits that main does not contain; not merged here.

## Data reset requested by the user - 2026-11-28

On explicit user instruction to delete all data and start again, ran firebase firestore:delete users --recursive --force on khok-kloi-backhoe-engineering with the owner account, exit 0, after the console delete had failed. admins and companies were not targeted. No cloud backup was taken; an earlier file copy of local site data is in Documents/ConstructionOps-Recovery/2026-11-28-chrome-profile1 (restore NOT VERIFIED). Emptiness of the collection and removal of local browser data are NOT VERIFIED. Drive files were not touched.

## Simpler report filters and fleet screen - 2026-11-28

User request (low-tech users): report page has an all-dates button and type-ahead boxes for team and plate/driver; the team filter now matches the team report grouping. Trucks and drivers are one list with one search, add buttons under the list, driver edit on the same row; import tools moved below the list. Storage and Rules unchanged. Full npm run check exit status recorded at delivery: frontend 423/423, E2E 77/77. Not tried with real data or by an end user. No commit or push.

## Team trip report and team autofill - 2026-11-28

User request: trips per truck per day by team, project totals and trip pay. Picking a truck now fills the team (latest daily row for that truck in the project, else its only tag). New report type team (truck by date matrix, team subtotals, grand total, CSV/Excel/print). Pay reuses existing finance truck rates, shown to owner/manager only; unpriced trips are counted, never guessed. Rate maths moved to financeRates.ts. No data model, sync or Rules change. Full gate exit 0: frontend 419/419, backend 20/20, Rules 16/16, integration 11/11, E2E 77/77. Run from an upper-case C: path (a lower-case drive letter made Vitest fail). Real data, real account and printed layout with many dates NOT VERIFIED. No commit or push.

## Canonical origin back to localhost — 2026-11-28

User instruction: use this machine only, with `http://localhost:5173/`. Read-only size check of Chrome/Edge/Brave profiles found site storage only for `localhost:5173` (Chrome "Profile 1"), none for `127.0.0.1`; sizes, not record counts, were inspected. Copied that storage folder to `Documents/ConstructionOps-Recovery/2026-11-28-chrome-profile1` (file copy, restore NOT VERIFIED). Reversed the origin redirect, moved dev/preview/E2E hosts to `localhost`, updated AGENTS.md and removed the push trigger from the Pages workflow (manual dispatch kept; takes effect only once pushed). Binding `localhost` in Vite refused `127.0.0.1` (74/76 E2E), so servers keep listening on `127.0.0.1` and only the browser address changed. Final `CI=true npm run check` **exit 0**: frontend 413/413, backend 20/20, Rules 16/16, integration 11/11, E2E 76/76. No commit, push or deploy.

## Repository tidy-up and gate recheck — 2026-11-28

Baseline/latest commit `5407060`. Before changes: unit, Rules, build, smoke and browser E2E passed; `format:check` and `lint` failed (all lint errors in the committed, unreferenced `dist-pages/` build output; two source files unformatted). Removed `dist-pages/` from Git (recoverable from history) and ignored it; applied Prettier to `ReportsPanel.tsx` and `SoilPricesPanel.tsx`; the Pages workflow now passes repository variables `VITE_*` to the build (variables themselves NOT set or verified).

After changes, `CI=true npm run check` **exit 0**: frontend 413/413, backend 20/20, Node Rules/storage 16/16, emulator integration 11/11, E2E 76/76, tooling 4/4, 59 lint warnings, zero errors. `npm run clean` run; the two regenerated Phase 2 screenshots restored. No commit, push or deploy.

NOT VERIFIED: publication of the current `firestore.rules` (soil prices, driver claims) to the real project; real Drive/Sheets; the deployed Pages site. Open decision: pushing `main` still auto-deploys. Next: publish Rules with the user's authorization, then real sign-in and Drive acceptance. Physical Android remains deferred.

## Missing data recovery and canonical origin checkpoint — 2026-11-12

Current task: fix missing-parent sync and locate imported masters; use only `127.0.0.1:5173`. Baseline/latest existing commit `f39c3ea`; preserve earlier connection-review edits. **Real recovery succeeded**: original same-account Chrome Profile 2 localhost data matched the missing IDs. Saved create-only backup outside Git: `C:/Users/jane_/Documents/ConstructionOps-Recovery/2026-11-12/localhost-recovered-1.json`. Validated on an offline copy, then applied existing guarded missing-only restoration to empty canonical workspaces. Actual server reads: **2 projects, 92 masters, 3 trips**; both responding canonical contexts: **97 acknowledged, 0 pending, 0 conflicts, 0 failed**. Three historical file records retain Drive IDs but have no recovered local Blobs; private bytes/access remain NOT VERIFIED.

Prevention: strict port 5173, LocalOriginGate before business UI, empty-alias navigation, same-account legacy backup and no redirect on read failure. Diagnostic counts/cloud reads remain read-only. No cloud integrity bypass/reset/invented parents; temporary recovery command removed. Targeted **26/26**, exit 0. Full Windows `$env:CI = 'true'; $env:XDG_CONFIG_HOME = Join-Path $env:TEMP 'construction-ops-firebase-config'; npm.cmd run check`, **exit 0**: frontend **392/392** (63 files), backend **20/20**, Node Rules/storage **14/14**, integration **10/10**, E2E **73/73** (2.9 minutes), tooling **4/4**. Format/lint/typecheck/build/HTTP smoke PASS, 59 existing warnings/zero errors, no skips. [Detailed evidence, source/backup location and exact next actions](DATA_RECOVERY_2026-11-12.md).

Intended changes: AGENTS canonical-URL rule, package.json, main.tsx, new LocalOriginGate/localOrigin/storageDiagnostics, devDiagnostics, cloudSync regression, new unit/E2E tests, recovery report and Phase 1/8 evidence. Earlier Phase 4/connection-review changes preserved. `npm.cmd run clean` **exit 0**, known pre-test Phase 2 images restored; strict-port negative check **exit 1 as expected**, no fallback. Source baseline remains `f39c3ea` until the validated local checkpoint below. No new phase completion, push/deployment or environment/credential change. Next: review restored data at the canonical URL and verify historical Drive files separately. Keep external backup/legacy data/originals; full manual acceptance remains open, Android deferred.

Validated local source/documentation commit **`31dfcaf`** (`fix: preserve legacy storage and enforce the canonical local origin`). The earlier connection-review evidence was included intentionally; no source/user configuration was overwritten. Final post-clean full-tree formatting and whitespace checks **exit 0**; localhost review URL HTTP **200**. A final actual server read at approximately 20:59 Asia/Bangkok still confirms 2 projects/92 masters/3 trips, both canonical contexts 97 acknowledged/0 pending/0 conflicts/0 failed. No push/deployment. This documentation-only hash checkpoint follows the validated source; find its hash using Git history.

## Localhost / Render connection review checkpoint — 2026-11-12

Task: check newly supplied configuration and recommend the next test location. Baseline/latest existing commit **`f39c3ea`**, source correction **`75f0a30`**; initial working tree clean. All six effective frontend fields are present, backend URL active, and local frontend/backend client IDs and Firebase projects match. This does not establish the effective Render secret/configuration. No environment or application source was changed.

Real read-only checks: Render health **200** with expected service JSON; exact CORS for both port-5173 local hostnames **204** including `X-Company-ID`; no-bearer session **401**, unlisted origin **403**. Firebase Auth public config and handler **200**; numeric project identity matches the app and both hostnames are authorized. ENV-003 transport symptom resolved; actual deployed revision, authenticated Rules/membership, Drive/Sheets consent, exchange, renewal and original-file restore remain **NOT VERIFIED**. Fresh isolated Edge opens configured login with zero page errors at **http://127.0.0.1:5173/**; the dev server was started for user review. Keep the existing origin/browser data intact.

Windows command: `$env:CI = 'true'; $env:XDG_CONFIG_HOME = Join-Path $env:TEMP 'construction-ops-firebase-config'; npm.cmd run check`, **exit 0** on 2026-11-12. Frontend **383/383** (60 files), backend **20/20**, Node Rules/storage emulator **14/14**, frontend emulator integration **10/10**, browser E2E **71/71** (3.7 minutes), editor tooling **4/4**. Format/lint/typecheck/build/HTTP smoke **PASS**, 59 existing warnings/zero errors, no skipped/disabled tests. The existing temporary Java 21 runtime was selected by the Rules runner. Providers/identities remain synthetic or emulator based; these counts do not verify real OAuth or authenticated cloud operations. Application source remained unchanged; documentation added during E2E separately passed full-tree formatting.

`npm.cmd run clean` **exit 0**; only generated results/build metadata/emulator log removed, two known Phase 2 screenshots restored from pre-test copies. Credentials, user data and originals preserved. Modified files: this checkpoint, BUG_TRACKER.md, PHASE_4_REPORT.md and new [LOCAL_CONNECTION_REVIEW_2026-11-12.md](LOCAL_CONNECTION_REVIEW_2026-11-12.md). No phase completed, local commit, push, deployment or production-data mutation. Physical Android remains deferred. Next: user signs in/selects company/connects Drive freshly at localhost, then verifies real renewal/upload/download/restore and role restrictions with controlled records; retain failures and pending originals. No need to start a local backend when using Render. Restart Vite after process/machine restart rather than assuming it survives.

Final post-clean localhost HTTP **200**; targeted formatting of all four review documents and `git diff --check` **exit 0**. Only the four intended documentation files remain modified/untracked; no application, environment or lockfile changes.

## Backend OAuth binding correction checkpoint — 2026-11-11

Current task: fix BUG-021 before Render continuation. Baseline/latest pre-task commit `978a1ae`; initial tracked tree clean. User independently selected a new dedicated personal client in ignored `.env.local` and reports configuring Render. Local comparison confirms that client and inactive optional backend URL. Source adds per-client storage, sealed attribution and frontend deployment-pair validation. Legacy originals, pending data and account/company namespaces are retained. No environment file was edited by this task.

Validated local source commit **`75f0a30`** (`fix: bind backend Drive credentials to OAuth clients`). Full-tree formatting and staged whitespace checks passed; this handoff is a documentation-only follow-up. No remote push or deployment. BUG-021 is fixed in source; ENV-005 real consent/configuration/Render acceptance remains open. This is a bug-fix checkpoint, not completion of outstanding roadmap phase acceptance.

Full Windows `npm.cmd run check`, **exit 0**: frontend **383/383** (60 files), backend **20/20**, Node Rules/storage emulator **14/14** (11 existing Rules, 2 backend Admin SDK/storage integration, 1 credential Rules denial), frontend emulator integration **10/10**, browser **71/71** (3.6 minutes), tooling **4/4**. Format/lint/typecheck/build/HTTP smoke PASS, 59 existing warnings/zero errors, no skipped tests. Targeted backend **20/20** and frontend adapter **13/13** passed; the initial four-suite **55 passed / 2 failed** run exposed a consumed mock Response, corrected without relaxing assertions. `npm.cmd run clean` exit **0**, two pre-test Phase 2 screenshots restored. Final full-tree format/whitespace checks exit **0**. Commands, exact next actions and evidence boundaries: [DRIVE_OAUTH_BINDING_2026-11-11.md](DRIVE_OAUTH_BINDING_2026-11-11.md).

Committed files: backend/driveCredentialStore.mjs (new), driveService.mjs, server.mjs, test/drive.test.mjs, README.md; src/driveBackend.ts and its test; rules-test/driveCredentials.test.mjs (new); BUG_TRACKER, this checkpoint, Phase 4/8 reports, personal OAuth handoff and detailed report. No dependencies/lockfiles, secrets/key, frontend env, Rules/indexes, operational records or IndexedDB changed. No push/deploy. Real OAuth/Render/private-file acceptance NOT VERIFIED; physical Android deferred. Next: separately authorize source push/backend rollout, verify the actual deployed revision/configuration/preflight, then restore frontend backend URL and complete fresh real consent/renewal/private-file acceptance. Keep the existing server encryption key, legacy records and pending bytes. Do not use an old deployment or clear storage to bypass reconnection.

## Personal OAuth client local switch checkpoint — 2026-11-11

The user supplied the personal Web Client ID after the ENV-005 diagnosis. Baseline **`83914fa`**; prior uncommitted BUG_TRACKER/ROADMAP_PROGRESS diagnosis notes are retained. Updated ignored `.env.local` to the supplied personal client and temporarily blanked the optional backend URL, retaining its previous value in a comment. Localhost uses the existing direct Google authorization path; Firebase project/owner namespaces and all operational/original data remain unchanged. Remote backend client/secret/grant identity cannot be verified from this session, so automatic backend renewal remains inactive locally pending coordinated acceptance. No remote environment/deployment was performed.

Validated local source checkpoint **`476a7e32678be08c944003fe30ce399020f90495`**; final full-tree formatting/staged whitespace checks passed. `.env.local` is ignored and excluded from the commit; its authorized changes apply only to this machine. No remote push or deployment.

BUG-020 is fixed: browser credentials are scoped by configured OAuth client and backend transport, so legacy/company tokens cannot establish the personal app's connection. Other contexts and legacy credentials are retained. BUG-021 is a separate OPEN server grant-migration prerequisite, reproduced using synthetic data only; do not restore the backend URL merely after changing environment values. Concrete review/configuration handoff: [PERSONAL_OAUTH_SWITCH_2026-11-11.md](PERSONAL_OAUTH_SWITCH_2026-11-11.md).

Actual Windows `npm.cmd run check`, **exit 0**: frontend **381/381**, backend **15/15**, Rules **11/11**, emulator integration **10/10**, E2E **71/71** (5.6 minutes), tooling **4/4**; format/lint/typecheck/build/smoke PASS, 59 warnings/zero errors, no skipped tests. Targeted four-suite run **60/60**, exit **0**, preceded the final reload assertion and full gate. `npm.cmd run clean` **exit 0**; restored the two pre-test Phase 2 screenshots. The live module uses the personal client and no previous company client; optional backend URL is inactive. A fresh unauthenticated Edge popup made the actual Google authorization request with the supplied client, but no sign-in/consent was submitted and neither app's branding was shown at that stage.

Changed files: ignored `.env.local`; tracked src/driveSession.ts, src/test/driveSession.test.ts, README, BUG_TRACKER, this checkpoint, Phase 1/4/8 reports and the detailed report. No secret, dependency/lockfile, server code/configuration, grant revocation, data deletion, push or hosting deployment. Real OAuth authorization, personal branding, Drive file access/renewal and other real-service/device acceptance remain **NOT VERIFIED**; physical Android deferred. This is a validated local correction, not completion of an original roadmap phase.

Next: refresh the existing localhost tab with Ctrl+F5 and connect Drive using the same account as Firebase. It must authorize the supplied personal client in a new context; review the actual branding/account/API result. For automatic backend renewal, complete the documented client/secret and legacy-grant review through secure server settings and a separately authorized rollout. Preserve old encrypted records, encryption key, Drive IDs/mappings and pending originals; verify access to files associated with the old app rather than resetting mappings.

## OAuth project ownership diagnosis checkpoint — 2026-11-11

Current user task: Drive renewal must use the personal `khok-kloi-backhoe-engineering` project rather than the reported **TQM App Beta** consent application. Baseline/latest source checkpoint **`83914fa`**, initial working tree clean. ENV-005 records read-only evidence: local Firebase is set to the intended project; the configured OAuth client's numeric prefix differs from the Firebase app's project number. The source uses that configured client for Drive/Sheets consent. Google Auth Platform branding supplies the consent name; renaming the company's app is not the requested ownership correction.

Commands/results: inspected only named public environment fields, hid all other values; `.env.local` remains ignored. No local backend environment or gcloud/Firebase executable is available on PATH. Installed Firebase CLI `projects:list --json --non-interactive` returned error/exit **1**, so authenticated project/client discovery is unavailable. No tokens, secrets or complete provider configuration response was requested or exposed. Remote backend OAuth pairing and actual personal client branding remain **NOT VERIFIED**.

Missing prerequisite: the personal project's **public Web OAuth Client ID**, requested asynchronously from the user at Google Auth Platform → Clients with the exact target project selected. The private client secret must stay on the server/secure environment. Dependent configuration changes are pending that identifier; do not guess it, change a company project, clear tokens/storage or overwrite cloud/user data. After identifying the correct client, review frontend and backend pairing, supported origins and real reconnect/renewal, preserving pending data and existing Drive file mappings.

Modified files in this diagnostic checkpoint: only BUG_TRACKER.md and ROADMAP_PROGRESS.md. No application code, environment draft, dependencies, credentials, cloud configuration, user data, push or deployment changed. No new automated gate was run for this unresolved read-only diagnosis; the previous validated application gate remains **378 frontend / 15 backend / 11 Rules / 10 integration / 71 E2E**, exit **0** on source `d93c24b`, and does not validate the new OAuth project. Physical Android remains deferred. Next action is to receive/verify the personal public Client ID and prepare the exact coordinated configuration change; the local server remains available.

## Sheets URL/tab discovery checkpoint — 2026-11-11

Current user task: the entered Google URL reaches a missing `Trucks` range error. Baseline `7de0e34`; initial tree clean. Input file-ID propagation was correct, but the adapter hardcoded the tab. BUG-019 is corrected locally with metadata/header discovery, explicit gid, quoted/clamped ranges, unambiguous populated-table selection, source-tab notice and atomic per-account file/tab preferences. Legacy preference/reader interfaces and all pending/original data are preserved. Details: [SHEETS_TAB_DISCOVERY_2026-11-11.md](SHEETS_TAB_DISCOVERY_2026-11-11.md).

Validated source checkpoint **`d93c24b314aac3b366328f476365975b598b5df1`**, local commit only. Final full-tree formatting and staged whitespace checks passed; no remote push or deployment.

Changed files: src/truckSheets.ts, src/TruckSheetsPanel.tsx, their two existing unit suites, new src/test/truckSheetDiscovery.test.ts, e2e/truck-sheets-harness.html and e2e/truck-sheets.spec.ts; README, BUG_TRACKER, this checkpoint, Phase 1/8 reports and the detailed report. No environment, credentials, dependency/lockfile, cloud permission or real operational records changed.

Actual final `npm.cmd run check`, **exit 0**: frontend **378/378**, backend **15/15**, Rules **11/11**, emulator integration **10/10**, E2E **71/71** (4.2 minutes), tooling **4/4**; format/lint/typecheck/build/smoke PASS, 59 warnings/zero errors, no skipped tests. Initial browser-only import typecheck failure was fixed and included in the full gate; targeted unit **49/49** and browser **2/2** runs are documented. Mock Google providers are separate from emulator and real services. `npm.cmd run clean` **exit 0**; restored the two pre-test Phase 2 screenshots. Localhost updated module HTTP **200**; server retained.

Real-service boundary: anonymous read of the user's exact Google file returns **401**; no private contents were obtained. The supplied URL/error is user-reported evidence, not an authenticated API PASS. Actual Google sheet titles/content and signed-in import remain **NOT VERIFIED**, and original real-service phase acceptance stays open. Physical Android/tablet remains deferred. No push/deploy or phase-completion claim.

Next: refresh the existing localhost tab with Ctrl+F5, paste the same URL and import. The success notice names the tab/count before confirmation. If several populated tables are found, open the intended tab in Google Sheets and paste its URL containing gid. If a real error persists, inspect that exact message/stage without clearing storage, collecting tokens, renaming/writing the Google file or widening sharing permissions.

## Local branding and import fixes checkpoint — 2026-11-11

User task: restore missing login artwork/logo; correct truck Excel reading and the Drive denial encountered before Sheets reading. Baseline `f0bb5deec2e35352a896ed9d2a279b2079168b78`. Initial uncommitted BUG_TRACKER/ROADMAP_PROGRESS localhost notes were preserved. Application fixes are validated locally; real Google acceptance remains open. Full details: [LOCAL_IMPORT_FIXES_2026-11-11.md](LOCAL_IMPORT_FIXES_2026-11-11.md).

Validated source checkpoint: **`1479afb4f3136497c03fa2deaf0aaf9e907267b5`** (local commit only). Post-commit localhost verification HTTP **200**; final formatting and staged whitespace checks passed. This is a bug-fix checkpoint, not completion of outstanding real-service phase acceptance.

Changed source: vite.config.ts, src/branding.ts, LoginPage.tsx, main.tsx, drive.ts, googleSheetsAuth.ts, TruckSheetsPanel.tsx, truckExcel.ts; public/manifest.webmanifest, public/sw.js, precachePlugin.ts, scripts/smoke.mjs, playwright.config.ts. Regression changes: branding/Google identity/Sheets panel/Excel/worker unit tests, new asset-paths E2E, renamed/ambiguous truck Excel E2E and existing production PWA URLs. Documentation: README, this checkpoint, BUG_TRACKER, Phase 1/8 reports and detailed report. No credentials, environment, dependencies/lockfiles, real records or original files changed.

Actual `npm.cmd run check` **exit 0**: frontend **354**, backend **15**, Rules **11**, emulator integration **10**, E2E **69** (4.4 minutes), tooling **4**; format/lint/typecheck/build/smoke PASS, 59 warnings/zero errors, no skipped tests. Real supplied Excel read-only parser and isolated Edge preview: **64 rows, zero errors**; confirmation not clicked. Local page/logo/artwork HTTP **200**. `npm.cmd run clean` **exit 0**; restored the two pre-test Phase 2 screenshots. No push/deployment or full phase-completion claim.

Next: refresh the existing `localhost:5173` tab, review artwork/logo and preview the original Excel file. Confirm import only after reviewing the 64 proposed entries. Retry Sheets using the signed-in Google account and grant requested identity/Sheets permissions; current actual Google consent, API enablement and file access remain **NOT VERIFIED**. If a Sheets-specific error persists, inspect its actual stage/message without collecting tokens or clearing browser storage. Existing real-service acceptance/physical-device prerequisites remain open; Android deferred. The local development server is retained.

## Localhost session checkpoint — 2026-11-11

User request: start localhost only. Baseline/latest commit `f0bb5deec2e35352a896ed9d2a279b2079168b78`; initial working tree clean. Started `npm.cmd run dev -- --port 5173 --strictPort`; server retained at `http://localhost:5173/construction-ops/`. HTTP verification: page, React entry, CSS and Vite client all **200**. No application source, configuration, credentials or user data changed. Session documentation changes: this file and BUG_TRACKER.md.

`npm.cmd run check` exited **1**: format/lint/typecheck/build PASS, tooling **4/4**, frontend **330/330**, backend **15/15**, Rules **11/11**, emulator integration **10/10**; lint has 59 warnings and zero errors. Production smoke **FAIL**, root logo request 404 with configured subpath; see **BUG-015**. E2E **NOT RUN** because the gate stopped at smoke. No tests disabled. Real Firebase/Google/Drive/Sheets and physical devices **NOT VERIFIED**; Android acceptance remains deferred. This is a localhost startup checkpoint, not a completed phase or cloud acceptance.

Next action: use the running local URL for desktop review. For a subsequent production validation task, review application/PWA/test asset paths for the configured base, fix BUG-015, then rerun the full gate. Existing real-service acceptance prerequisites remain in their dated reports; no push/deploy or phase commit was performed. `npm.cmd run clean` exited **0**, `git diff --check` passed and the local page still returned **200** afterward. The development server and existing data are retained.

## Current delivery priority — Desktop web first

ผู้ใช้กำหนดให้รีวิวฟีเจอร์บนเว็บ/เดสก์ท็อปก่อน และเลื่อน physical Android acceptance ออกไป ไม่ต้องรอ Android เพื่อเปิดดู desktop features. คงสถานะ hardware เป็น deferred/NOT VERIFIED โดยไม่อ้างว่า PASS. Real Firebase/Drive integration เป็นงานแยกที่ยังจำเป็นสำหรับ login/sync/upload/restore จริงบน desktop. ดู DESKTOP_REVIEW.md สำหรับ workflow, local mode และข้อจำกัดการเผยแพร่เว็บ ไม่ได้ deploy จากการ push GitHub โดยอัตโนมัติ

อัปเดต 2026-11-10 (Asia/Bangkok). Latest implementation `222ab69`; Requirements: [MASTER_ROADMAP.md](MASTER_ROADMAP.md). UX/DEMO baseline `48adc66` (application `aec9592`); security-task baseline `cbef922`; original roadmap baseline `949711e`, original upstream baseline `ad490a8`. ผู้ใช้อนุมัติ UX/UI, ลำดับเมนู, ระยะห่างปุ่ม/ช่องเลือก/หัวข้อ, โครงการ DEMO พร้อม commit/push ไม่มีการ deploy หรือแก้ไข/publish environment

## Approved additions after the original roadmap

ผู้ใช้อนุมัติข้อเสนอเพิ่มเติม 9 ข้อแล้ว ดู [APPROVED_EXTENSIONS.md](APPROVED_EXTENSIONS.md) และ [EXTENSIONS_REPORT.md](EXTENSIONS_REPORT.md). ข้อ 1–3 และ 5–9 มี implementation และผ่าน full regression gate ใน commit `246a174` (frontend 294, backend 11, rules 8, integration 9, E2E 55). ข้อ 4 ใช้ข้อมูลบริษัทเดียวกันตามคำตอบผู้ใช้แล้ว โค้ด membership, Rules/backend enforcement และ actor/company/role cache อยู่ใน `7fae411` และผ่าน full gate: frontend 310, backend 14, Rules 9, integration 10, E2E 58. ทั้ง 9 ข้อมี implementation/isolated acceptance; รายละเอียดใน COMPANY_ACCESS.md. Baseline ของงานเพิ่มเติมคือ `cebef1c`; ห้ามตีความ Android ที่เลื่อนออกไปว่า PASS

## Current phase matrix

COMPLETE หมายถึง implementation + isolated automated gate ตามขอบเขต phase นั้น ไม่ใช่คำรับรอง production ทั้งระบบ ผล mock/emulator/browser simulation ต้องแยกจากบริการและอุปกรณ์จริงเสมอ

| Phase | Status   | Current evidence                                                                                                                                                                | Remaining limitations                                                                                                                         |
| ----- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| 0     | COMPLETE | Git/source/architecture/data/security/dependency audit and durable roadmap established                                                                                          | Re-audit when source/scope changes                                                                                                            |
| 1     | PARTIAL  | Offline/outbox/idempotency/conflict/account/clean-profile restore pass; new mid-sync auth expiry preserves acknowledged and pending records                                     | Real application auth expiry/cloud restore NOT VERIFIED; app config/approved test identity not available                                      |
| 2     | COMPLETE | Stable daily trips, saved capacities, rapid taps, corrections, next-day copy, offline/tablet/timezone tests retained in every full gate                                         | Real service/device claims remain separate                                                                                                    |
| 3     | COMPLETE | Evidence/signature/blank rejection/replacement/changed totals/offline/closeout regression passes                                                                                | Real Android camera/stylus and OAuth not verified                                                                                             |
| 4     | PARTIAL  | Read-only owner-scoped inventory, missing/mismatch/unmapped candidates, pending protection, OAuth/queue/retry/cache and independent-profile tests pass                          | Real Google/Drive/second physical device not verified; inventory only sees files granted to this app                                          |
| 5     | COMPLETE | Correction reasons enforced on open days, normal increments stay fast; owner/context guards, verify/close/reopen/reclose, audit and historical sync/rules pass                  | Production service acceptance remains unverified                                                                                              |
| 6     | COMPLETE | Daily/week/month and project/truck/driver/source/reconciliation/cumulative reports, filters, CSV/XLSX/PDF/offline, metadata/optional references and loose-volume semantics pass | Real Android/Excel/printing acceptance not verified                                                                                           |
| 7     | COMPLETE | BM/TP/grid/slope/cut-fill/history, validated CSV/XLSX preview/import/export, Y-up grid and bounded linear contours pass                                                         | Optional 3D deferred; estimates are not field certification, physical inputs require measurement checks                                       |
| 8     | PARTIAL  | Tablet target/keyboard/overflow tests, 10k trips/5k daily+evidence indexing, PWA/quota/backup-export/cloud-restore/security regression and dependency audit pass                | Physical Android/real cloud, screen-reader/manual accessibility and production acceptance pending; 23 moderate dev dependency findings remain |

## Current validated gate

From `/workspace/construction-ops`:

```sh
CI=true XDG_CONFIG_HOME=/workspace/.cache/config \
npm_config_cache=/workspace/.npm-cache \
FIREBASE_EMULATORS_PATH=/workspace/.cache/firebase/emulators \
PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium npm run check
```

Latest complete command on `222ab69`, 2026-11-10, exit **0**: frontend **330/330** (57 files), backend **15/15**, rules **11/11**, emulator integration **10/10**, Playwright **67/67** (2.5 minutes); lint tooling **4/4**, formatting/typecheck/build/HTTP smoke PASS. No skipped tests, failed assertions or unhandled rejections in the final run. Lint retains 59 warnings and zero errors. Previous application gate `aec9592`: 327 frontend / 15 backend / 11 Rules / 10 integration / 64 E2E. See UX_UI_REPORT.md for changes, intermediate failures/retests and screenshots; SECURITY_SCAN_2026-11-09.md, COMPANY_ACCESS.md and EXTENSIONS_REPORT.md retain earlier evidence. Original real-service and physical-device acceptance remains open.

Security audit checkpoint from 2026-11-09 (not rerun for this UX task; lockfiles unchanged): frontend/backend runtime zero findings; full dev tree **23 moderate**, zero high/critical (earlier 31 is historical). Compatible dry-run proposed zero installed version changes; no forced override. Semgrep 176 rules/88 targets: GCM finding fixed, four reviewed escaped-HTML warnings and one parser limitation remain. Redacted Gitleaks scans found zero findings within their documented scope. See SECURITY_SCAN_2026-11-09.md and PHASE_8_FINAL_QA_REPORT.md.

## Local commit checkpoints

| Commit    | Scope                                                                                                                                       |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `ba6ad8c` | Freeze sealed evidence/context, start new closure generations, combine company proof, select current report references and enforce GCM tags |
| `7fae411` | Shared company membership/roles, preserved namespaces, isolated caches/uploads, per-user credential authorization and restore provenance    |
| `246a174` | Approved extensions: immutable finance, safe JSON merge, duplicate review, preferred project and sync cancellation                          |
| `94671ba` | P1 mid-batch auth expiry preserves durable queue and idempotency                                                                            |
| `5dd6722` | P4 read-only private Drive document audit and tests                                                                                         |
| `f1de5ac` | P5 correction reasons, stale guards and audit regression                                                                                    |
| `3c1612a` | P6 calendar summaries, export metadata/reference context                                                                                    |
| `6d2dcc4` | P7 validated imports, orientation and bounded contours                                                                                      |
| `83fb12d` | P8 tablet target/report scaling/QA and production smoke plan                                                                                |

Earlier work: P2 `d13a2fb`, P3 `bd884dc`, original restore `335daa2`; previous local fixes `aa18632`, `4ad0958`, `f7a6266`; roadmap persistence `949711e`. Final checkpoint documentation commit is discoverable using `git log -1 -- docs/ROADMAP_PROGRESS.md` rather than embedding its own hash

## Resume checkpoint and exact next actions

- Current phase/task: all nine approved extension implementations are validated; latest source `ba6ad8c` includes the completed bug/security follow-up. No role-scope question remains. Original Phase 8 real-service/release acceptance and Phase 1/4 production checks remain open
- Preserve current local commits. Inspect `git status`, recent log, AGENTS, Master, Bug Tracker, phase reports and actual source before proceeding. Do not rebuild working features or repeat obsolete fixes
- Remaining external prerequisites: no public VITE app config, OAuth client/secret/encryption bindings or .env.local files were present. GOOGLE_APPLICATION_CREDENTIALS selector exists but was not treated as authorization for this app/unknown project. Do not print credentials or request their values in chat
- Configure a dedicated Firebase/Google/Drive test project/account and authorized origins through secure settings, verify precise network destinations and consent, then follow PRODUCTION_SMOKE_PLAN.md and the Phase 4 physical-device checklist. Keep production and real user data intact
- Run actual real-service expiry/revocation/restore and Android camera/stylus/PWA/printing checks. Record device/browser, exact test outcome and failures. Update PARTIAL/NOT VERIFIED only after those checks actually run
- Follow upstream compatible development dependency fixes, especially core/uuid/glob/minimatch; runtime audit currently has no findings. Do not force incompatible upgrades or disable verification/tests just to remove audit output
- Same-account JSON preview/atomic missing-only restore is implemented, including attachment bytes, conflict/tombstone preservation, quota retry, daily re-verification and explicit financial provenance. Preserve source backups and heed documented file/count/ownership limits; do not clear site storage to test restoration
- Before new phase acceptance run affected checks/full gate, then update reports/bugs and commit locally. User authorized this task's GitHub push to main; deployment remains unauthorized. Reconcile current remote Git state before assuming a later push is needed
- Final cleanup: run npm run clean and restore only generated screenshots changed by our E2E; never remove user files/data. Snapshot processes are not assumed to survive a new task
- No usage limit was reported. This checkpoint records completed independent work and external acceptance prerequisites, not a fabricated quota event

แชตใหม่ที่ใช้ checkout นี้อ่านเอกสารได้ทันที; งานนี้ได้รับอนุญาตให้ push checkpoint ไป GitHub แล้ว ตรวจ remote Git เพื่อยืนยันผลจริง

## Security checkpoint — 2026-11-08 (historical)

Follow-up review after `1591e17`: pre-fetch UID guard, XLSX structural/expanded-resource preflight, per-process authenticated request budgets, correct 413 response and truthful token-storage docs. Full gate 275 frontend / 11 backend / 7 rules / 8 integration / 46 E2E PASS; source/scan/completeness details in SECURITY_REVIEW.md. Current phase statuses and external acceptance remain unchanged; this is not a vulnerability-free certification. No push/deploy; use git log for the new local review commit.

Desktop-first final validation 2026-11-08: cloud npm run check exit 0; frontend 275, backend 11, rules 7, emulator integration 8, E2E 47 (1.7 minutes), format/lint/typecheck/build/smoke PASS. Gallery: 10 actual desktop screens at 1440×1000 with synthetic local data, no page errors, no cloud verification or production upload. Android hardware remains deferred/NOT VERIFIED

## Latest bug/security handoff

Source `ba6ad8c`, current-task baseline `cbef922`, company source `7fae411`, preceding extensions `246a174`. Complete final full gate exit 0 on 2026-11-09; counts and command above. `npm run clean` removed generated test results/build metadata/emulator log; only generated Phase 2 screenshots were restored. Source, lockfiles, credentials and user data/originals remain intact. Source push to `origin/main` is explicitly authorized for this task; no force push, deployment or environment publication. The documentation checkpoint is discoverable with `git log -1 -- docs/ROADMAP_PROGRESS.md`; compare `git ls-remote --heads origin main` with HEAD to verify delivery. Next: configure/verify dedicated real-service acceptance through secure settings and a separately authorized coordinated release of client, Rules/index and backend. Member Google Drive sharing and physical-device acceptance are separate. Do not repeat completed implementation or interpret browser/emulator PASS as production acceptance.

## Local Windows review — 2026-11-09 (Asia/Bangkok)

User requested a review of earlier instructions, actual phase completion and a running localhost for desktop testing. Baseline/latest existing commit `5001edd`, implementation `ba6ad8c`; no application source or lockfile changes were needed. The only pre-existing untracked directory was `.claude/`; it was preserved without changing its contents. This session does not complete another phase: Phase 1/4/8 real-service/manual acceptance remains PARTIAL, physical Android remains deferred/NOT VERIFIED, and all nine approved additions retain isolated implementation acceptance.

Environment: Windows, Node `v24.21.0`, npm `11.19.0`, Java `25`, Playwright headless Microsoft Edge. Initial `npm.cmd run check` exited **1** because ESLint was absent from the installed dependencies. Root `npm.cmd ci --no-audit --no-fund` initially exited **1** on sandbox npm-registry EACCES; the permission-approved retry exited **0**. `npm.cmd --prefix backend ci --no-audit --no-fund` exited **0**. Both tracked lockfiles remained unchanged.

After installation, the sandbox check passed frontend/backend tests but exited **1** when Firebase CLI could not read its configuration (`EPERM`). The permission-approved final full command used a separate temporary CLI configuration and exited **0**:

```powershell
$env:CI = 'true'
$env:XDG_CONFIG_HOME = Join-Path $env:TEMP 'construction-ops-firebase-config'
npm.cmd run check
```

Actual final results: frontend **314/314** (53 files), backend **15/15**, Firestore Rules **10/10**, emulator integration **10/10**, browser E2E **58/58** (3.0 minutes), lint tooling **4/4**. Format, lint, typecheck, build and HTTP smoke **PASS**; lint retains **59 warnings, zero errors**. No tests were disabled or skipped. Rules/integration use only `demo-construction-ops`; browser cloud responses and role identities remain synthetic. This is fresh Windows evidence, not verification of real Firebase/Google/Drive identities, permissions, OAuth, production services or physical devices. The captured final command output is in the temporary file `construction-ops-check-20261109-local.log` and is not assumed to survive a later session.

Local review command: `npm.cmd run dev -- --port 5173 --strictPort`; URL **http://127.0.0.1:5173/**. HTTP **200** and an independent fresh Edge context rendered all **10** navigation items with the local-mode banner and **zero page errors**. The first ad-hoc browser probe had a PowerShell stdin encoding issue with a Thai selector; the corrected CSS-selector probe exited **0** without any product change. No real cloud configuration was present; pending/local records stay unverified. Use the same origin consistently to retain access to the same browser storage. Browser tests used separate profiles and ports 5174/5175.

Cleanup completed: `npm.cmd run clean` exited **0**, removing only generated test results, TypeScript build metadata and the emulator log. Both known Phase 2 screenshots were restored from their pre-test copies. The running port-5173 review server, source, lockfiles, credentials, original files, user IndexedDB and `.claude/` were preserved. Only this progress document has an intended tracked change; its targeted Prettier check passed. No new commit, push, deployment or environment publication is part of this localhost review.

Next actions: user reviews desktop workflows at the URL above; record and reproduce any reported issue without clearing site storage. Dedicated Firebase/Google/Drive test configuration, actual OAuth lifecycle/cloud restore/company sharing and manual production acceptance remain prerequisites for closing Phase 1/4/8. Physical Android remains deferred by explicit instruction. After a process or machine restart, rerun the local review command; do not assume the server survives a new session.

## Real-service connection preparation — 2026-11-09 (Asia/Bangkok)

The user now requests testing all phases against real Firebase/Drive. Existing source and latest commit remain `ba6ad8c` / `5001edd`; the earlier local-review change to this progress document was preserved. New checklist/evidence file: [REAL_SERVICE_ACCEPTANCE.md](REAL_SERVICE_ACCEPTANCE.md), covering Phase 0–8, controlled numeric fixtures, privacy/original preservation, real OAuth/backend/role scenarios and exact next actions.

Actual prerequisites inspected: frontend/backend `.env.local` absent, no relevant process configuration, no signed-in Firebase CLI account, and no Google ADC at its standard Windows path. Public HTTP probes of the documented project's Hosting root and Firebase initialization endpoint returned **404**; this does not prove Firebase Auth/Firestore are unavailable and does not require a Hosting deployment for localhost testing. No authenticated cloud API calls, test-data writes or permission changes were performed. An ignored `.env.local` was created from `.env.example` with empty values, preserving existing data. The user has been asked for the intended project and the path to existing configuration, or to populate the local file securely; backend URL/configuration is also required for actual backend renewal acceptance.

Current real-service state: **WAITING FOR CONFIGURATION / NOT VERIFIED**, not another completed phase. The local server remains at `http://127.0.0.1:5173/`. Full same-day Windows automated evidence above remains valid for unchanged application source; it must not be presented as real-service acceptance. Only documentation and the ignored local configuration template changed in this preparation. Targeted documentation formatting is checked; no application changes require repeating the previously passed full regression gate at this point.

Resume: inspect configuration presence without printing values, apply the user's chosen project, restart/verify Vite, have the user complete actual Google login/Drive consent, inspect live permissions/deployed compatibility, and execute REAL_SERVICE_ACCEPTANCE.md sequentially on test-owned records. Request any necessary deployment authorization only for a concrete reviewed Rules/index/backend rollout. Keep existing data and encryption keys, avoid self-admin grants and preserve the earlier physical-Android deferral. No new commit, push, deployment or environment publication has been performed.

## Real configuration supplied and checked — 2026-11-09 (Asia/Bangkok)

The user populated the ignored `.env.local` and asked whether connection works. Baseline/latest existing commit remains `5001edd`, source `ba6ad8c`. All six supplied configuration fields are present; the real configured app at `http://127.0.0.1:5173/` loads Firebase/Drive/backend settings, shows Google login, has no local-mode banner and renders without page errors in a fresh headless Edge context. No restart or source change was needed. Public Firebase configuration and Auth handler return HTTP **200**; numeric API project identity matches the Firebase app number and both local hostnames are authorized. Backend `/health` returns HTTP **200** and the expected service JSON. Real owner CORS preflight passes; real shared-company preflight **fails** because `X-Company-ID` is missing from remote allowed headers, despite its presence in current local backend source. This is ENV-003 (Medium), tracked with reproduction and actual retest criteria in BUG_TRACKER.md and REAL_SERVICE_ACCEPTANCE.md. No deployed revision was inferred from health alone.

Actual Google user login/Drive consent, backend token exchange, Firestore reads/writes, uploads, restore and multi-account acceptance remain **NOT VERIFIED**; no live user tab responded to the read-only diagnostic observation. The OAuth client has a different project-number prefix from the Firebase app; this is an observation requiring actual client/backend pairing verification, not proof that the client is invalid. Do not change its value automatically. The user has been asked to sign in at the existing local URL and connect Drive from Settings, then report any visible error. Pending/local originals remain unchanged.

Only existing documentation/checkpoint files were updated, preserving earlier local-review/preparation changes; `.env.local` remains ignored. Application source and lockfiles are unchanged, so the earlier same-day full Windows gate remains the isolated regression evidence; no redundant full rerun is claimed for this read-only preflight. Next: observe user login/error, verify actual role and Drive authorization, resolve the real shared-company CORS mismatch through a separately authorized reviewed backend rollout if needed, then continue the all-phase controlled real-service matrix. Physical Android remains deferred. No commit, push, deploy, credential disclosure or production-data mutation was performed.

## Interactive Google login and company-permission checkpoint — 2026-11-09

The user reports actual Google login succeeding, with their Firebase identity shown on company selection, followed by the generic Firestore permission error. Mark login **PASS (user-reported)** and company access **BLOCKED pending diagnosis**, not all-phase/Drive acceptance. Source inspection confirms two possible owner paths to that message: missing/disabled `admins/{ownUid}`, or deployed Rules denying the later `companies/{ownUid}` read. Actual remote admin data/Rules have not been inspected, so do not claim either cause as confirmed. A member needs an existing owner's company code and enabled membership instead. Explain owner bootstrap through Firebase Console only for the intended original owner; preserve existing namespaces and never grant client self-admin or public database access.

Baseline/latest existing commit remains `5001edd` / source `ba6ad8c`; prior documentation edits are preserved. Only acceptance/checkpoint documentation changed in this diagnosis, with formatting checked; no new source test or redundant full gate is claimed. No user tokens, secrets, remote writes, owner promotions, deployment, source push or data deletion occurred. Next: administrator inspects intended owner enablement/member access and deployed company Rules, user retries company selection, then continue actual Drive consent and sequential real-service testing. ENV-003 shared-company backend CORS remains open; physical Android remains deferred. Details and exact next steps: REAL_SERVICE_ACCEPTANCE.md.

Screenshot clarification: `enabled: true` is visible in `_driveCredentials/{ownUid}`, while owner authorization is read from `admins/{ownUid}`. The screenshot does not reveal the actual admin document state. Instruct the user to inspect the matching document under `admins`, copying the UID directly from the app and preserving all Drive credential fields. Correct admin enablement and deployed company Rules remain the two checks before retrying; no cloud permission or credential was changed by the agent. Application source is unchanged.

## Owner enabled; legacy published Rules confirmed — 2026-11-09

The user's latest screenshot confirms the enabled admin record in the correct collection. Their supplied published Rules explicitly deny all client reads of `admins`, omit company access and omit current project/master/workspace paths. This confirms ENV-004 (High availability impact); the first admin GET and later company GET cannot succeed under that supplied policy. Do not ask the user to recreate the same admin document again or add a frontend bypass.

The unchanged root `firestore.rules` is ready as a reviewed publication candidate; exact SHA-256, old supplied Rules archive, compatibility boundaries and manual Console steps are in `docs/deployment/FIRESTORE_COMPANY_UPDATE_2026-11-09.md`. Fresh `npm.cmd run test:rules` exited **0** on 2026-11-09: **10 Rules + 10 integration tests passed**, no skips, including legacy trip migration preserving IDs. Full same-day isolated gate remains above for unchanged source. Baseline/latest commit `5001edd`, source `ba6ad8c`; only documentation/archived configuration evidence was added, preserving existing changes. No client/Rules source mutation, remote write, auto-promotion, commit, push or deploy was performed.

Next: authorized administrator reviews/publishes that candidate in the correct project's default database and retries owner company access; record the actual result before proceeding to real Drive consent and the remaining phase matrix. ENV-003 backend CORS and member index publication remain separate release requirements. Physical Android remains deferred. Do not claim production acceptance from the fresh emulator gate. Cleanup uses only `npm.cmd run clean`; preserve source, current/archived Rules, local configuration, credentials, user data and pending originals.

## Dedicated sync navigation checkpoint — 2026-11-09 (Asia/Bangkok)

Current task: user requested removing the large security/sync panel from every business page. **Completed UX-005**, local commit **`398f648`**, baseline **`5001edd`** / preceding implementation **`ba6ad8c`**. The **ซิงก์และสำรองข้อมูล** menu now owns status, retry/restore, backup download, integrity and conflict details. A red, accessibly labeled menu dot indicates failures/conflicts/broken references; ordinary pending/offline data does not imply an error or verified cloud acknowledgement. Automatic sync continues across navigation. Daily/survey guidance points to the new menu; sidebar wrapping/scrolling preserves access on smaller viewports.

Final Windows command: `$env:CI = 'true'; $env:XDG_CONFIG_HOME = Join-Path $env:TEMP 'construction-ops-firebase-config'; npm.cmd run check`, **exit 0**. Frontend **319/319** (54 files), backend **15/15**, Rules **10/10**, emulator integration **10/10**, E2E **61/61** (3.4 minutes), lint/editor tooling **4/4**; formatting/lint/typecheck/build/HTTP smoke **PASS**, 59 lint warnings/zero errors, no skipped/disabled tests. New viewport cases pass at 1440×900, 800×1280 and 390×844. Initial type-selector and existing deferred-test timing failures were fixed and rerun; exact attempts/evidence are in [SYNC_NAVIGATION_REPORT.md](SYNC_NAVIGATION_REPORT.md), with corresponding Phase 1/8 report updates.

`npm.cmd run clean` **exit 0** removed generated test results, build metadata and emulator log. The two known generated Phase 2 screenshots were restored from pre-test copies; `git diff --check` passed. Source commit stages only this task's application/tests/reports and UX-005 bug entry. Pre-existing changes to BUG_TRACKER/ROADMAP_PROGRESS and untracked REAL_SERVICE_ACCEPTANCE/deployment evidence remain preserved and uncommitted; this appended checkpoint is also uncommitted so its source hash can be recorded. No dependency/lockfile, Rules, environment, credential, browser-profile, IndexedDB or pending-original changes; no push/deployment.

Next: review the new menu on desktop (refresh the existing localhost tab if needed). The reported cloud restore error involving missing project/truck/driver/source references remains an actual separate diagnosis/acceptance item; this UI change retains its error and protects pending data. Real Firebase/Google/Drive/OAuth recovery was **NOT VERIFIED in this task**; preserve the earlier ENV-003/ENV-004 acceptance evidence and compare actual remote state before any rollout. Original Phase 1/4/8 remain PARTIAL for external/manual acceptance, physical Android/tablet remains deferred/NOT VERIFIED. No additional phase or production acceptance is claimed.

## Page ownership and duplicate UI checkpoint — 2026-11-09 (Asia/Bangkok)

Current user task **completed**, local source commit **`480a686`**, baseline **`398f648`**: review repeated content/actions across all ten current navigation areas and consolidate by task. One **รายงาน** menu owns operational summaries/volumes/reconciliation/calendar outputs. The original trip table, editing, original CSV/PDF and duplicate review belong only to **บันทึกเที่ยวรถ**. JSON restore now sits beside backup export in **ซิงก์และสำรองข้อมูล**, with existing role guards. Remove unrelated trip-create actions and the large repeated local-mode banner; retain a compact header status and storage guidance only in Sync. Task notices clear on navigation; cloud failures stay in their sync channel, and initial storage-load errors remain visible while not ready. Overview summaries and distinct daily/evidence, survey and finance workflows remain in place without merging records or cloud verification states.

Final Windows command: `$env:CI = 'true'; $env:XDG_CONFIG_HOME = Join-Path $env:TEMP 'construction-ops-firebase-config'; npm.cmd run check`, **exit 0**. Frontend **322/322** (55 files), backend **15/15**, Rules **10/10**, emulator integration **10/10**, E2E **64/64** (3.1 minutes), tooling **4/4**; format/lint/typecheck/build/HTTP smoke PASS, 59 lint warnings/zero errors, no skipped/disabled tests. New ownership cases pass at 1440×1000, 800×1280 and 390×844; original print metadata/CSV, restore failures/quota, role restrictions, duplicate decisions and pending/original preservation remain asserted. Targeted App/UI tests passed 23/23. Intermediate scope adjustment and exact-label failure/retest are recorded in [PAGE_OWNERSHIP_REPORT.md](PAGE_OWNERSHIP_REPORT.md), with UX-006 and Phase 6/8 evidence.

`npm.cmd run clean` **exit 0**; two generated Phase 2 screenshots restored from their pre-test copies. `git diff --check` and targeted documentation formatting PASS. Source commit contains only this task's intended code/tests/reports and UX-006 entry. Pre-existing BUG_TRACKER/ROADMAP_PROGRESS changes and untracked REAL_SERVICE_ACCEPTANCE/deployment documents remain preserved/uncommitted; this source-hash checkpoint is also uncommitted. No environment, Rules, credential, dependency/lockfile, user-profile, IndexedDB or pending-original changes. No push or deployment.

Next actions: refresh the existing desktop tab and review Reports, Trips → มุมมองเที่ยวรถ and Sync/Backup; confirm the new homes match daily use. The real cloud restore error with missing references, ENV-003/ENV-004 remote acceptance and actual Google/Drive/OAuth remain separate unresolved prerequisites; compare real remote state before any coordinated authorized rollout. No service/device acceptance was fabricated. Original Phase 1/4/8 remain PARTIAL for real-service/manual acceptance; physical Android/tablet remains deferred/NOT VERIFIED. No usage limit was reported and no further source work is left for this UI consolidation.

## Cloud / VS Code handoff — 2026-11-09

Fetched GitHub and fast-forwarded the initially clean cloud checkout from `5001edd` to `aec9592`, including Sync/page consolidation and the later Sheets/nickname/OAuth changes. No earlier fix was reapplied. The user reports Firebase and Drive now connect on their VS Code machine; Sheets import still says it cannot connect to the account when **นำเข้าจาก Google Sheets** is pressed. The exact error, browser origin and failing popup/account/API stage remain unknown. See the latest section of REAL_SERVICE_ACCEPTANCE.md; retain this as user-reported evidence rather than independent real-service PASS.

Fresh cloud full command documented above: `npm run check`, **exit 0** on `aec9592`: frontend **327/327** (56 files), backend **15/15**, Rules **11/11**, emulator integration **10/10**, E2E **64/64** (2.4 minutes); format/lint/tooling **4/4**/typecheck/build/HTTP smoke PASS, 59 lint warnings and zero errors. Targeted Sheets/OAuth/nickname/navigation suites: **54/54**. No tests skipped or disabled. This gate uses isolated identities/responses/emulator; it does not reproduce the current real Sheets-account failure. Temporary full log: `/tmp/vscode-handoff-check.log`.

No application code, Google configuration, credentials or cloud permission was changed. Neither `.env.local` nor `backend/.env.local` or relevant frontend shell settings are present in the cloud checkout. Git synchronizes committed files; ignored configuration, local browser sessions/data and the VS Code conversation remain on that machine. After the gate, run safe cleanup and restore only the two regenerated Phase 2 screenshots; preserve originals/user data. Documentation-only handoff records current evidence; source remains `aec9592`.

Next: obtain the visible error screenshot/text and current page origin; determine whether the additional Sheets consent, same-account check or Sheets API is failing before changing configuration/code. Do not repeat owner bootstrap/Rules publication merely because older reports list them as pending. Do not clear browser storage, collect OAuth tokens, deploy or claim the current Sheets error is fixed without a real retest. Physical Android remains deferred.

## Latest handoff — novice UX and whole-project DEMO, 2026-11-10

**Completed source `222ab69`**, baseline `48adc66`; upstream documentation `5e5ea60`/`63a8277` preserved by merge `7a5fd71` without application changes. The same workspace resumed after suspension; no previous fixes were reapplied or user data reset. Workflow menu groups, contextual Thai help, readable typography/spacing, explicit status labels, filter recovery, accessible table scrolling and correct daily-inclusive project counts are implemented. UI guidance and real screenshot gallery: UX_UI_GUIDE.md and UX_UI_REPORT.md.

**ภาพรวม → สร้างโครงการ DEMO และดูรายงาน** adds a clearly named example project only when clicked, using the current account's atomic storage/outbox path. Example: 80 trips/1,200 m³, estimated difference 49,200 baht, fictitious survey fill 100 m³; proof/verified totals remain zero. Existing records and pending originals remain intact; repeated opening retains edits/draft status. Reports warn when fictitious DEMO data is included. Owner/manager creation only; this is not an automatic write to production from the cloud assistant.

Final full cloud command above, exit **0**: 330 frontend (57 files), 15 backend, 11 Rules, 10 emulator integration and 67 browser E2E (2.5 minutes), plus 4 tooling tests. Initial 63/67 and 66/67 browser attempts were diagnosed/fixed; 48 px controls and all meaningful success/error/retention assertions are preserved. Latest temporary log `/tmp/novice-ux-delivery-check.log`; do not assume /tmp survives later sessions. Final post-merge documentation formatting/whitespace and remote HEAD verification are part of delivery.

`npm run clean` completed and restored only the two existing Phase 2 screenshots regenerated by E2E. Four reviewed screenshots with synthetic DEMO data are intentionally retained in docs/screenshots. No dependencies/lockfiles, environment configuration, cloud Rules/backend/Hosting deployment, credentials or user uploads changed. Source/documentation commit and normal GitHub push are explicitly authorized. Find the documentation checkpoint via `git log -1 -- docs/ROADMAP_PROGRESS.md`; verify `git ls-remote --heads origin main` against HEAD.

Next: pull the delivered commits in VS Code, refresh the app, open the overview DEMO action and review Reports/Finance/Survey; set the DEMO project to draft through Projects when desired. Preserve this implementation. The separate real Google Sheets account error still needs the actual visible error and page origin; no actual account OAuth/Drive/Sheets retest was performed in this UX task. Earlier Phase 1/4/8 real-service/manual acceptance remains open and physical Android remains deferred. No usage limit was reported.

## VS Code extension setup checkpoint — 2026-12-08 (Asia/Bangkok)

User confirmed the request concerns VS Code. Baseline/latest commit `760d818`;
this is editor configuration work, with no roadmap phase completion or new commit.
VS Code 1.147.0 already had Material Icon Theme 5.41.0, ESLint 3.0.34,
Prettier 12.4.0, Error Lens 3.30.0 and Playwright 1.1.19. Installed and verified
EditorConfig 0.18.2 through the official VS Code CLI. Changed only
`.vscode/extensions.json` and `.vscode/settings.json` for the editor: recommend
EditorConfig, activate `material-icon-theme` instead of the workspace's Seti
override, and use short parent-folder labels on editor tabs. Existing Prettier
and ESLint save configuration remains in place. The open VS Code UI was not
visually inspected; the user can run `Developer: Reload Window` if needed.

Verification: installed-extension listing PASS; `node --test
scripts/editor-config.test.mjs` exit **0**, 4/4 success/error tooling checks;
`npm.cmd run check` exit **1** at Firestore emulator startup, missing Java
(`spawn java ENOENT`, ENV-006). Before failure: format PASS, lint PASS (65
warnings, zero errors), tooling 4/4, typecheck PASS, frontend 506/506 and backend
20/20 PASS. Rules/integration, build, smoke and E2E were NOT RUN by this gate.
Real services and physical devices NOT VERIFIED; physical Android remains deferred.

Pre-existing changes in `e2e/daily-workflow.spec.ts`, application panels/domain/
report code and tests were preserved; additional changes in
`src/test/App.pageOwnership.test.tsx` and `src/test/teamReport.test.ts` appeared
during the session and were also left untouched. This task also updates this
checkpoint and `docs/BUG_TRACKER.md`. No application/credential/browser-storage
change, commit, push or deployment was performed. Next: user reviews file icons
and tabs in VS Code; configure Java and rerun the full gate when resuming
application work. `npm.cmd run clean` exit **0** removed only generated
`test-results` and `tsconfig.tsbuildinfo`; `git diff --check` exit **0**.

## Daily page cleanup and camera capture checkpoint — 2026-11-29

Branch feat/operation-first-ui, baseline 644ef39, changes not committed. UX-012 in BUG_TRACKER.md records scope and gate results. Next: user reviews the page and tries a real camera; commit and deploy only when authorized.

## Simplified confirmation checkpoint — 2026-11-29

Branch feat/operation-first-ui, baseline 644ef39, uncommitted. UX-013 supersedes the day-closing and upload-before-confirm behaviour described in earlier phase reports. Next: user tries the page, confirm one real upload to Drive, then commit and deploy only when authorized.
