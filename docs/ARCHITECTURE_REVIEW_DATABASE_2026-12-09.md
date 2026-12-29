# Architecture Review — Google Drive / Sheets Dependencies และทางเลือกฐานข้อมูล (2026-12-09)

> **อัปเดตสถานะ (ภายหลังการอนุมัติ):** ผู้ใช้อนุมัติและสั่งการให้ implement ให้ครบในวันเดียวกัน ("ทำให้ใช้งานได้จริง อันไหนไม่จำเป็นเอาออก") แผนเฟส 1–4 ด้านล่างถูกดำเนินการครบถ้วนแล้วเป็น commit `42b63b9` (เฟส 1), `f067809` (เฟส 2) และ commit เฟส 3–4 ตามรายการใน [ROADMAP_PROGRESS.md](ROADMAP_PROGRESS.md) หัวข้อล่าสุด — รวมการลบ backend บน Render ออกจาก repository ส่วนตัวเลือก "เฟส 4 หลังระยะเฝ้าดู 30 วัน" ได้รับการอนุมัติให้ดำเนินการทันทีตามคำสั่งผู้ใช้ เนื้อหาด้านล่างคงต้นฉบับการวิเคราะห์ไว้เพื่อการอ้างอิง

สถานะเดิม: **Proposal รออนุมัติ** — เอกสารนี้เป็นการวิเคราะห์เท่านั้น ไม่มีการแก้โค้ด ไม่แตะข้อมูลจริง/production database และไม่เปิดเผย secrets ใด ๆ ทุกข้อสรุปอ้างอิงไฟล์/บรรทัดของซอร์สปัจจุบัน (commit `099cc39`, 9 ธ.ค. 2569) และเอกสารเหตุการณ์จริงใน `docs/`

ผู้รีวิว: Codex agent · ประเภทงาน: Architecture / data-integrity / auth review (Critical) ตาม `docs/MODEL_ROUTING.md`

---

## 0. บทสรุปผู้บริหาร (Executive Summary)

1. **"ฐานข้อมูลเดิม" มีอยู่แล้วและไม่ใช่ Google Drive** — ข้อมูลธุรกิจทั้งหมด (โครงการ ข้อมูลพื้นฐาน เที่ยวรถ งานประจำวัน หลักฐาน-ลายเซ็น (metadata) การเงิน งานสำรวจ) เก็บใน **IndexedDB เครื่องผู้ใช้ (local-first)** และซิงก์ไป **Cloud Firestore** ใน namespace `users/{companyId}/...` แบบ revision/tombstone/conflict (`src/syncModel.ts`, `src/cloudSync.ts`) — โครงสร้างนี้ทำงานได้ดี ผ่าน gate อัตโนมัติล่าสุด 532 frontend / 87 E2E
2. **Google Drive เก็บเฉพาะ byte ของไฟล์ภาพ/PDF** หลักฐาน ไม่เก็บข้อมูลธุรกิจใด ๆ (`src/uploads.ts` โครงสร้างคิว; `src/firebase.ts:84-128` metadata อยู่ Firestore) และหลัง UX-013 (29/11/2569) **การยืนยันยอดไม่รอ Drive อยู่แล้ว** — Drive ตกจาก critical path ของการบันทึกงานแล้วโดยพฤตินัย เหลืออยู่เฉพาะการอัปโหลดไฟล์ (ทำทีหลังได้) และการดูไฟล์ย้อนหลัง
3. **ต้นตอความไม่เสถียรแทบทั้งหมดคือ Google OAuth ของ Drive/Sheets + backend บน Render ที่มีไว้เพื่อ Drive token อย่างเดียว** — จากเอกสารเหตุการณ์: ENV-005 (consent โชว์แอปผิด "TQM App Beta"), 401 `no registered origin`, ENV-003 (CORS `X-Company-ID`), BUG-021 (token vault ไม่ผูก client), UX-014 (token <1 ชม. + tab-scoped), BUG-018/019 (Sheets พึ่ง Drive `/about`, hardcode แท็บ) — เทียบกับฝั่ง Firestore ที่พบปัญหาแค่ 2 ตอน (Rules เก่าค้าง ENV-004/BUG-024, และการสูญหายจาก origin split ซึ่งเป็นเรื่อง browser ไม่ใช่ Firestore)
4. **ข้อเสนอหลัก (KISS/YAGNI): ไม่เปลี่ยน database** คง Firestore+IndexedDB เป็น single source of truth ต่อไป (ตามข้อกำหนด "ไม่เพิ่มบริการหรือ Database ใหม่หากของเดิมรองรับได้ดีอยู่แล้ว") แล้ว **ถอด Google ที่ไม่จำเป็นออกจากวงจร**: ปิดช่องว่าง backup ไฟล์ → แทนที่การนำเข้า Sheets ด้วย Excel/CSV ที่มีอยู่แล้ว (+ ตัวอ่านไฟล์เล็กสำหรับแหล่งดิน/ชนิดดิน) → ลด Drive เหลือ optional archive → ปิด backend Render เมื่อไม่มีผู้ใช้งาน Drive token แล้ว
5. แผน 4 เฟส มี reconciliation จำนวน record ก่อน/หลังทุกเฟส, staging (branch + ข้อมูลทดสอบ), backup ก่อนเริ่ม, rollback เป็น git revert (ทุกเฟสไม่เขียนทับ/ไม่ลบข้อมูลเดิม) และ automated tests ครบทุกขั้น

---

## 1. สถาปัตยกรรมปัจจุบัน (ตามหลักฐานในซอร์ส)

### 1.1 แผนภาพข้อมูลปัจจุบัน

```
                         ┌───────────────────────────── Browser (PWA) ─────────────────────────────┐
                         │  React/TS/Vite (src/App.tsx + panels)                                   │
                         │                                                                         │
   บันทึกงานทุกชนิด ───▶  │  IndexedDB "construction-ops" v3 (src/storage.ts)                       │
   (local-first)         │   ├─ state            : Data ต่อ owner (projects/masters/trips/         │
                         │   │                     workspaces/audit + sync outbox)                  │
                         │   ├─ uploads          : UploadRecord + Blob ต้นฉบับ (รอส่ง)               │
                         │   ├─ scopedUploads    : เหมือนกันแต่แยกตามบัญชีบริษัท                    │
                         │   └─ driveSettings    : UI drafts, project default, Drive folder map    │
                         │                                                                         │
   outbox sync ───────▶  │  prepareSync/mergeCloud (src/syncModel.ts, src/cloudSync.ts)              │
   (revision/opId/       │   4 collections: projects, masters, trips, workspaces                     │
   tombstone/conflict)   └───────────────┬─────────────────────────┬───────────────────────────────┘
                                         │ Firebase JS SDK         │ Google Identity Services
                                         ▼                         ▼ (token client, drive.file)
                    ┌────────────────────────────────┐   ┌──────────────────────────────┐
                    │ Cloud Firestore                │   │ Google Drive (ไฟล์เท่านั้น)     │
                    │ users/{companyId}/             │   │ .../Projects/{proj}/Documents│
                    │  projects masters trips        │   │ /{date}/{driver - truck}/... │
                    │  workspaces (daily/evidence/   │   │ + Firestore เก็บ folder map: │
                    │           survey/finance)      │   │   driveFolders/evidenceFolders│
                    │  documents driveFolders        │   │   documents/{id}→driveId      │
                    │  evidenceFolders audit         │   └──────────────▲───────────────┘
                    │ companies/{id}/members admins  │                │ refresh token
                    │ _driveCredentials (backend เท่านั้น)│   ┌────────┴────────────────┐
                    └───────────────┬────────────────┘   │ Backend บน Render (free)   │
                                    │ ID token           │ backend/app.mjs:           │
                                    │                    │ /api/drive/exchange|session│
                                    │                    │ /api/drive/connection      │
                                    │                    │ = มีไว้เพื่อ Drive token อย่างเดียว │
                                    │                    └─────────────────────────────┘
   Hosting: Firebase Hosting https://khok-kloi-backhoe-engineering.web.app (firebase.json, --base=/)
            + GitHub Pages (manual dispatch, base /construction-ops/) — คนละ base, domain ไม่อยู่ใน
              authorized domains
   นำเข้า:   Google Sheets (รถ + แหล่งดิน/ชนิดดิน, scope spreadsheets*) ─ Excel .xlsx (รถ, survey) ─
            backup JSON
   ส่งออก:   CSV/XLSX รายงาน·รถ·survey·การเงิน, พิมพ์ A4, JSON backup — ทำใน browser ทั้งหมด
```

### 1.2 องค์ประกอบหลัก

| ส่วน          | ไฟล์หลัก                                                                                    | หน้าที่                                                                                                                        | สังเกต                                                                |
| ------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| Frontend      | `src/App.tsx`, panels ใน `src/`                                                             | React 18 + Vite, PWA (`public/sw.js`)                                                                                          | 5 เมนูหลัก + เครื่องมือเพิ่มเติม                                      |
| Local DB      | `src/storage.ts`                                                                            | IndexedDB transactional read-modify-write, BroadcastChannel ข้ามแท็บ, migration backup อัตโนมัติ (`phase1-backup`,`v4-backup`) | เขียนทุกครั้ง enqueue sync — ไม่มีทาง "ลืมซิงก์"                      |
| Sync engine   | `src/syncModel.ts`, `src/cloudSync.ts`, `src/cloudFirestore.ts`                             | outbox, revision+operationId (idempotent), tombstone, conflict surfacing, `integrityIssues()` ตรวจความสมบูรณ์อ้างอิง           | ใช้กับ 4 collections เท่านั้น — **ไม่มี Drive ปน**                    |
| Cloud DB      | Firestore (`src/firebase.ts`)                                                               | SSOT ระดับบริษัท + realtime listener                                                                                           | Rules ป้องกันที่ `firestore.rules` (default deny)                     |
| Auth          | `src/firebase.ts` (Google popup), `src/companyAccess.ts`                                    | Firebase Auth + admins/companies/members                                                                                       | ทำงานจริงและผู้ใช้ยืนยันแล้ว                                          |
| ไฟล์/หลักฐาน  | `src/uploads.ts` (คิว), `src/evidence.ts` (ยืนยัน), `src/drive*.ts`, `src/DrivePanel.tsx`   | คิวในเครื่องก่อนเสมอ → อัปโหลด Drive ทีหลัง → metadata ลง Firestore `documents`                                                | **หลัง synced เครื่องจะทิ้ง blob** (`uploads.ts:153-155`) — ดูข้อ 4.2 |
| Sheets import | `src/truckSheets.ts`, `src/nameImport.ts`, `src/sheetsReader.ts`, `src/googleSheetsAuth.ts` | นำเข้ารถ + แหล่งดิน/ชนิดดินจากชีต                                                                                              | ต้อง consent เพิ่ม scope `spreadsheets*` + email                      |
| Backend       | `backend/app.mjs`, `backend/driveService.mjs`, `render.yaml`                                | แลก/ต่ออายุ Drive refresh token, เข้ารหัส AES-256-GCM เก็บใน `_driveCredentials`                                               | **endpoint มีแค่ `/health` + `/api/drive/*` 3 ตัว** — ไม่มีบทบาทอื่น  |
| Hosting       | `firebase.json`, `.github/workflows/deploy.yml`                                             | Hosting (manual, base=/) + Pages (manual, base=/construction-ops/)                                                             | Rules เผยแพร่ล่าสุด `393966b4` (28/11/2569)                           |

### 1.3 Source of truth ปัจจุบัน

- **ข้อมูลธุรกิจ**: Firestore เมื่อซิงก์แล้ว (สถานะ `synced` ต่อ record), IndexedDB คือสำเนาทำงาน local-first — ทั้งคู่ผ่าน outbox เดียวกัน ไม่มีที่สาม
- **ไฟล์ภาพ/PDF**: byte อยู่ในเครื่องจนกว่าจะอัปโหลดสำเร็จ → ย้ายไป Drive (เครื่องทิ้ง blob) → metadata ใน Firestore `documents/{id}` + `driveId` เท่านั้นที่ชี้หา byte ได้
- **Google Sheets**: ไม่เคยเป็นแหล่งเก็บ — เป็นช่องทางนำเข้าอย่างเดียว

---

## 2. Root Cause ของปัญหา (จากหลักฐานจริง)

รวมเหตุการณ์จาก `docs/BUG_TRACKER.md` + เอกสาร incident 5 ฉบับ — จุดร่วม: **ปัญหาเกือบทั้งหมดอยู่รอบวงจร OAuth ของ Drive/Sheets และ backend ที่ต้องดูแลให้มัน** ไม่ใช่ตัวฐานข้อมูลธุรกิจ

| #   | อาการที่เกิดจริง                                                                 | Root cause                                                                                                                                                              | สถานะ                                                                                           | อ้างอิง                                                                      |
| --- | -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| R1  | ผู้ใช้เจอ consent แอป "TQM App Beta" ทั้งที่ตั้งใจใช้โปรเจกต์ส่วนตัว             | การกำหนดค่า OAuth client ผูกผิดโปรเจกต์ (คนละ project-number) — เรื่อง configuration ไม่ใช่โค้ด                                                                         | แก้ฝั่ง client แล้ว; renewal บน Render ยังไม่ verify                                            | ENV-005; `docs/PERSONAL_OAUTH_SWITCH_2026-11-11.md`                          |
| R2  | `401 invalid_client: no registered origin` เมื่อเชื่อม Drive                     | ไม่ได้ลงทะเบียน origin ของ OAuth client ใน Google Cloud Console                                                                                                         | เพิ่ม origin แล้ว (08/12) ตาม screenshot ผู้ใช้ — ยังไม่ได้ทดสอบเชื่อมจริง                      | BUG_TRACKER "Drive OAuth client has no registered origin"                    |
| R3  | Member บริษัทร่วมส่ง token ไป backend ไม่ได้ (preflight โดน block)               | Render ที่ deploy ไว้ไม่มี header `X-Company-ID` ใน CORS (ENV-003)                                                                                                      | อาการหายไปเมื่อ 12/11 — แต่เป็นปัญหาของบริการที่มีไว้เพื่อ Drive อย่างเดียว                     | `docs/LOCAL_CONNECTION_REVIEW_2026-11-12.md`                                 |
| R4  | Grant ของแอปเก่าปนกับแอปใหม่ในตู้เซ็บ token                                      | vault เก็บตาม UID โดยไม่ผูก OAuth client (BUG-021)                                                                                                                      | แก้ในโค้ดแล้ว (ผูก sha256(clientId) + ซีลใน ciphertext) — rollout จริงยังไม่เกิด                | `docs/DRIVE_OAUTH_BINDING_2026-11-11.md`                                     |
| R5  | ต้องกด "เชื่อมต่อ Drive" ใหม่บ่อย; sync หลัง login สำเร็จแต่หน้า Drive ไม่รู้ตัว | access token Google อายุ <1 ชม. + session ผูกแท็บ; backend renewal ถูกปิดระหว่างรอแก้ R1–R4                                                                             | UX-014 แก้การแจ้งเตือนแล้ว; ต้นเหตุ (token สั้น+backend ปิด) ยังอยู่                            | UX-014; `docs/ROADMAP_PROGRESS.md` 08–09/12/2569                             |
| R6  | "นำเข้าจาก Google Sheets" ติดต่อบัญชีไม่ได้ซ้ำ ๆ                                 | ครั้งแรกพึ่ง Drive `/about` (BUG-018) แก้แล้ว; ครั้งหลัง hardcode แท็บ `Trucks` (BUG-019) แก้แล้ว — แต่ **ไม่เคยมี record ว่า import จากชีตจริงสำเร็จแม้แต่ครั้งเดียว** | โค้ดผ่าน test จำลอง; real-service ยัง NOT VERIFIED                                              | `docs/SHEETS_TAB_DISCOVERY_2026-11-11.md`, `docs/REAL_SERVICE_ACCEPTANCE.md` |
| R7  | ข้อมูลหาย (0 projects/0 masters)                                                 | ไม่ใช่ Firestore — เกิดจากเปิดแอปคนละ origin (localhost vs 127.0.0.1) จึงอ่าน IndexedDB คนละชุด; กู้คืน 97 records จาก profile เก่าได้ครบ                               | แก้ด้วย strict port + LocalOriginGate; **ไฟล์แนบเก่า 3 ไฟล์เหลือ driveId ไม่มี blob ในเครื่อง** | `docs/DATA_RECOVERY_2026-11-12.md`                                           |
| R8  | Render Free cold start ~22 วินาทีตอนยิง `/health`                                | แผนฟรีหลับ 15 นาที                                                                                                                                                      | ยอมรับได้ถ้า backend สำคัญ — แต่มันมีไว้เพื่อ Drive เท่านั้น                                    | `docs/LOCAL_CONNECTION_REVIEW_2026-11-12.md`                                 |

สัดส่วนความเจ็บปวด (นับจาก `docs/` 38 ไฟล์): บรรทัดที่พรรณนาปัญหา Drive/Sheets/OAuth ≈ 41 จุดใน 13 ไฟล์ + เอกสาร incident เฉพาะ 5 ฉบับ เทียบกับ Firestore ≈ 15 จุดใน 12 ไฟล์ + เอกสารเฉพาะ 1 ฉบับ (และเป็นเรื่อง Rules ค้าง deployment ไม่ใช่ตัวฐานข้อมูล)

> ข้อสังเกตที่ต้องตรวจยืนยัน: เอกสาร 09/12 บอกว่า `VITE_DRIVE_BACKEND_URL` ถูกปิด (ค่าว่าง) แต่ไฟล์ `.env.local` ปัจจุบันมีคีย์นี้**พร้อมค่า https URL** — ทั้งสองอย่างขัดกัน ควรยืนยันกับผู้ใช้ว่าตอนนี้เปิดหรือปิดจริง (ไม่พิมพ์ค่าในเอกสารนี้)

---

## 3. Database เดิม: มีอะไร ใช้ทำอะไร ถอด Drive ออกได้ไหม

### 3.1 ตอบข้อ 2 ของโจทย์โดยตรง

- **มี database อยู่แล้ว 2 ชั้น**: (ก) IndexedDB `construction-ops` (เครื่องผู้ใช้, local-first, ทุกการเขียนผ่าน transaction เดียวพร้อม enqueue sync — `src/storage.ts:70-113`) และ (ข) **Cloud Firestore** (SSOT ต่อบัญชีบริษัท, sync idempotent + conflict detection — `src/cloudSync.ts:40-100`) ทั้งคู่รองรับข้อมูลธุรกิจครบทุกเมนู รวมการใช้หลายเครื่องพร้อมกัน (revision/operationId) และ offline (outbox)
- **ใช้เป็น Primary Database ได้ไหม**: ได้อยู่แล้ว — Firestore คือ primary ของทุกอย่างยกเว้น byte ไฟล์; หลักฐาน: `src/cloudSync.ts` ไม่มีการอ้าง Drive เลยแม้แต่บรรทัดเดียว, Rules ครอบคลุม 4 collections หลัก, มี `integrityIssues()` ตรวจอ้างอิงข้าม record ก่อนยอมรับ merge
- **ถอด Drive ออกจาก critical path ได้ไหม**: **ได้ และถอดไปกว่าครึ่งแล้ว** — การยืนยันยอด/บันทึกเที่ยว/ปิดวัน (หลัง UX-013) ไม่รอ Drive; คิวไฟล์เก็บในเครื่องก่อนเสมอ; การลบ record เพียงถูก block ถ้ามีไฟล์อ้างถึง (กันเด็ดขาดเท่านั้น) สิ่งที่ยังผูกกับ Drive มี 3 อย่าง: (1) ที่เก็บ byte หลังอัปโหลด, (2) ปุ่ม/หน้าอัปโหลดและดูไฟล์, (3) backend Render + OAuth client ที่ดูแลยาก (R1–R5)
- **ข้อจำกัดเดียวที่ต้องแก้ก่อนถอด**: ช่องว่าง backup — เมื่อไฟล์ synced แล้ว เครื่อง**ทิ้ง blob** (`src/uploads.ts:153-155`) และ JSON backup เก็บเฉพาะ record ที่ยังมี blob (`src/backup.ts:47-59`) ดังนั้นถ้าถอด Drive โดยไม่แก้ ไฟล์เก่าที่ synced แล้วจะหา byte ไม่ได้จากที่ไหนเลย (กรณีเดียวกับ R7 ที่เจอตัวจริงแล้วกับ 3 ไฟล์)

### 3.2 ข้อเท็จจริงที่ควรระวังก่อนตัดสินใจ

- Firestore เป็นเพียงบริการเดียวที่ app ต้องมีเพื่อทำงานข้ามเครื่อง — ปิด Drive/Sheets/Render แล้ว ยังเหลือ dependency ภายนอกแค่ **Firebase Auth + Firestore + Hosting** (same vendor, same console, auth ที่ใช้งานจริงอยู่แล้ว)
- ข้อมูลธุรกิจใหญ่สุดต่อ record ถูกจำกัดที่ 750 KB/workspace (`src/daily.ts` commitWorkspace) — เพียงพอกับงานจริง (≈680 เที่ยว/โครงการ/วัน ตามการวัดใน `docs/UI_UX_REFACTOR_PROGRESS.md`)

---

## 4. เปรียบเทียบทางเลือกฐานข้อมูล (ข้อ 3 ของโจทย์)

| ทางเลือก                                          | เสถียรภาพ                                                                       | ความซับซ้อนที่ต้องเพิ่ม/แก้                                                                                                   | ค่าใช้จ่าย/เดือน (โดยประมาณ)                | หลายเครื่องพร้อมกัน                        | Offline                             | Backup/Restore                                  | ความปลอดภัย                                         | เข้ากับ hosting ปัจจุบัน               |
| ------------------------------------------------- | ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- | ------------------------------------------ | ----------------------------------- | ----------------------------------------------- | --------------------------------------------------- | -------------------------------------- |
| **A. ของเดิม: Firestore + IndexedDB (แนะนำ)**     | ดีมาก — ใช้งานจริงมาแล้ว, sync ผ่าน gate 532+87, ปัญหาที่เคยเกิดไม่เกี่ยวตัว DB | **ศูนย์** (ไม่แต่โครงสร้าง)                                                                                                   | $0 (ช่วง Spark) — Blaze ตามใช้งานจริง       | มีแล้ว (revision+conflict+realtime)        | มีแล้ว (outbox ทดสอบเฉพาะเรื่องนี้) | JSON backup/restore มีแล้ว + ต้องเติม byte ไฟล์ | Rules ต่อบริษัท + default deny, ผ่าน emulator 17/17 | ตรงเป๊ะ (same project)                 |
| B. A + Firebase Storage แทน Drive (ทางเลือกอนาคต) | ดี (same SDK/auth)                                                              | น้อย–ปานกลาง: เขียน sink ใหม่ที่ call site เดิม (`processUpload` รับ dependencies อยู่แล้ว `src/uploads.ts:126-131`)          | Spark: 5 GB ฟรี; Blaze ≈ $0.026/GB + egress | ไฟล์ข้ามเครื่องได้โดยไม่ต้องมี OAuth เพิ่ม | คง outbox เดิม                      | ง่ายขึ้น (ไม่ต้องเก็บ blob ใน backup ทั้งหมด)   | ใช้ Firebase Auth token เดิม, ไม่มี client secret   | ดีมาก                                  |
| C. PostgreSQL (self-host / managed)               | ดีมากเมื่อดูแลถูก                                                               | **สูงมาก**: เขียน sync engine/API/auth ใหม่ทั้งวง (ต้องมี API server, migrations, connection pooling), เขียน test ใหม่ทั้งชุด | VPS/managed $5–25 + เวลาทีม                 | ต้องเขียนเอง (ตอนนี้ได้ฟรีจาก Firestore)   | ต้องเขียน outbox ใหม่               | ต้องเขียนใหม่                                   | ต้องดูแล TLS/secrets เอง                            | ต้องเพิ่ม service บน Render/VPS        |
| D. Supabase (Postgres + Auth + Storage)           | ดี แต่เพิ่ม vendor ใหม่                                                         | สูง: เปลี่ยน auth (จาก Firebase) + sync + storage + rules ทั้งชุด                                                             | Free tier แล้ว $25+                         | ผ่าน Postgres row-level — ต้องออกแบบใหม่   | ต้องเขียนใหม่/ใช้ lib เพิ่ม         | มีเครื่องมือแต่ต้อง map โมเดลใหม่               | ดี แต่ต้อง config ใหม่ทั้งชุด                       | เพิ่ม dependency ภายนอกใหม่ (ขัด KISS) |
| E. MySQL / MariaDB                                | ดี                                                                              | สูงเท่า C + ต้องดูแล schema/typing เอง                                                                                        | $5–25                                       | ต้องเขียนเอง                               | ต้องเขียนใหม่                       | ต้องเขียนใหม่                                   | ดูแลเอง                                             | เพิ่ม service                          |
| F. SQLite บนเซิร์ฟเวอร์                           | ดีเฉพาะ 1 writer                                                                | สูง + ขัดธรรมชาติแอป (หลายเครื่อง/หลายแท็บ)                                                                                   | ต่ำ                                         | **ไม่เหมาะ** (lock ทั้งไฟล์)               | —                                   | คัดลอกไฟล์ง่าย                                  | ง่าย                                                | ต้องมี API server ใหม่                 |
| G. IndexedDB อย่างเดียว (ตัดคลาวด์)               | อันตราย: ข้อมูลอยู่กับเครื่องเดียว (เห็นผลจริงจาก R7)                           | น้อย แต่**เสีย** ความสามารถข้ามเครื่อง/สูญหาย                                                                                 | $0                                          | ไม่มี                                      | ดีที่สุด                            | พึ่ง export มือ                                 | ดี                                                  | ไม่ต้อง                                |

**สรุปการเปรียบเทียบ**: ทุกทางเลือก C–G ต้องเขียนสิ่งที่มีอยู่แล้วใหม่ทั้งวง (sync, conflict, offline, auth, rules, ทดสอบ 500+ เคส) เพื่อแลกกับคุณสมบัติที่ Firestore ปัจจุบันให้อยู่แล้ว — ขัดทั้ง KISS, YAGNI และข้อกำหนด "ไม่เพิ่ม Database ใหม่หากของเดิมรองรับได้ดี" อีกทั้งปัญหาความไม่เสถียรที่ผู้ใช้เจอมาตลอด (ข้อ 2) **ไม่ได้มาจาก Firestore** ดังนั้นการเปลี่ยน database ไม่แก้อะไรที่เจ็บ และยังเพิ่มความเสี่ยง migration ข้อมูลจริงโดยไม่จำเป็น

---

## 5. Target Architecture ที่เสนอ (ข้อ 4 ของโจทย์)

### 5.1 หลักการ

1. **Firestore = single source of truth ของข้อมูลธุรกิจทุกชนิด** (เป็นอยู่แล้ว — ยืนยันด้วยโค้ด sync ที่ไม่มี Drive ปน) การเพิ่ม/แก้ไข/ลบ/อ่านข้อมูลหลัก**ไม่ต้องผ่าน Google Drive เลยแม้แต่บรรทัดเดียว** และ**ไม่ต้อง sync กับ Google Sheets** เพื่อให้ข้อมูลมีผล
2. **Google Drive → optional integration แล้วถอดออกเมื่อพร้อม**: ระยะแรกคงไว้เป็น archive อ่านอย่างเดียว (download ไฟล์เก่าได้) จนกว่า backup ครบและผู้ใช้ยืนยัน → ถอดโค้ดอัปโหลด/เชื่อมต่อออก ส่วนไฟล์ที่เคยอัปโหลดไว้ใน Drive **ไม่ลบ** (แอปไม่มีคำสั่ง DELETE กับ Drive อยู่แล้ว — ตรวจแล้วทั้ง `src/drive.ts`)
3. **ไฟล์หลักฐาน = ข้อมูลชั้นหนึ่งในเครื่อง**: เลิกทิ้ง blob หลังอัปโหลด → byte อยู่ใน IndexedDB + รวมอยู่ใน JSON backup เสมอ → กู้คืนข้ามเครื่องด้วย backup ได้ไม่พึ่ง Drive
4. **Import/Export ผ่าน Excel/CSV ล้วน**: รถ (Excel มีครบแล้ว), survey (CSV/XLSX มีแล้ว), **เพิ่มตัวอ่าน XLSX/CSV ให้แหล่งดิน/ชนิดดิน** (reuse `parseNameRows`/`planNameImport`/`applyNameImport` ที่เป็น pure functions อยู่แล้ว `src/nameImport.ts:30-109`), ส่งออกรายงาน/รถ/การเงิน/survey ครบอยู่แล้ว
5. **ไม่เปลี่ยน UI/Business logic โดยไม่จำเป็น**: ฟอร์ม การคำนวณ รายงาน สิทธิ์ คงเดิม เปลี่ยนเฉพาะชั้นขนส่งไฟล์/การนำเข้า และป้ายสถานะที่อ้าง Drive

### 5.2 แผนภาพ target (หลังครบทุกเฟส)

```
   Browser (PWA, local-first) ── IndexedDB (Data + uploads รวม blob ถาวร)
        │ outbox sync (เดิมทั้งหมด)
        ▼
   Cloud Firestore  ◀── SSOT เดียว: projects/masters/trips/workspaces
        │                  (+ documents/evidenceFolders เหลือเป็นข้อมูลอ้างอิงอดีต, ไม่ลบ)
        │ Firebase Auth (Google login เดิม)          [Drive/Sheets/Render ออกจากวงจร]
        ▼
   Firebase Hosting (เดิม)

   ไฟล์หลักฐาน: IndexedDB (blob ถาวร) ── รวมใน JSON backup/restore (ไม่พึ่ง Drive)
   นำเข้า: Excel .xlsx (รถ + แหล่งดิน/ชนิดดินใหม่) · CSV/XLSX (survey เดิม)
   ส่งออก: CSV/XLSX/PDF (เดิม) + JSON backup ฉบับครบไฟล์
   Google Drive: (ช่วงเปลี่ยนผ่าน) archive อ่านอย่างเดียว → ปิดการเชื่อมต่อ → ไฟล์เดิมคงอยู่ในบัญชี Drive ของผู้ใช้
   ทางเลือกอนาคตหากต้องการภาพข้ามเครื่องจริง: Firebase Storage (แทน Drive) — ยังไม่ทำตอนนี้ตาม YAGNI
```

### 5.3 ออกแบบให้ Drive เป็น optional ที่ถอดได้ (รายละเอียด)

- **คง `src/uploads.ts` เป็นแกนคิวเดิม** (เปลี่ยนเฉพาะ: หยุดทิ้ง blob, `driveId/folderId` กลายเป็น optional archive pointer) เพราะ `processUpload` รับ dependencies แบบ inject (`src/uploads.ts:126-131`) จุดผูกกับ Drive จริงอยู่แค่ call site ใน `DrivePanel`/`driveAutoSync`
- ปุ่ม/ส่วนที่เกี่ยว Drive ทั้งหมดอยู่หลัง feature check เดียว (`driveConfigured && driveEnabled`) → ปิดค่าเดียวทั้ง UI หาย (ไม่ต้องลบโค้ดทันที — ลบในเฟสสุดท้าย)
- ป้ายสถานะหลักฐานเปลี่ยนคำจาก "รอส่งขึ้น Drive" เป็น "เก็บในเครื่อง (สำรองในไฟล์ backup)" — ความหมายเชิงธุรกิจไม่เปลี่ยน (UX-013 กำหนดไว้แล้วว่าการยืนยันไม่ใช่การรับรองการอัปโหลด)

---

## 6. ผลกระทบต่อทุกเมนู (ข้อ 5 ของโจทย์)

| เมนู                                  | ผลกระทบ               | รายละเอียด                                                                                                                                                                                                                                                                                                                |
| ------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| โครงการ                               | **ไม่มี**             | ไม่มีโค้ดอ้าง Drive (`src/` ฝั่ง project สะอาด) — เหลือแค่ปุ่ม "เตรียมโฟลเดอร์ Drive" ในหน้า Settings ที่จะถูกซ่อนตามเฟส 3                                                                                                                                                                                                |
| บันทึกเที่ยวดิน (QuickRecord)         | **ไม่มี**             | `src/quickRecord.ts` ไม่มี reference ถึง uploads/Drive เลย (ยืนยันด้วย import grep)                                                                                                                                                                                                                                       |
| ยืนยันยอดประจำวัน                     | ต้องแก้ **เล็กน้อย**  | การยืนยันรูป+เซ็นเป็น local อยู่แล้ว (`src/evidence.ts:287-291` `fileIds: []`); เปลี่ยนแค่ข้อความสถานะไฟล์ (`src/EvidencePanel.tsx:173-187`) และถอด `<details>` ส่งรูปขึ้น Drive (`src/DailyPanel.tsx:797-807`); ฟังก์ชัน legacy `verifyDaily/closeDaily/evidenceFiles` ที่บังคับ Drive (เหลือแต่ test เรียก) ลบได้ตามแผน |
| รถบรรทุก/คนขับ                        | แก้ **ปานกลาง**       | การนำเข้า/ส่งออก Excel ครบทดแทน Sheets แล้ว (parser/planner/preview ร่วมกัน `src/truckImport.ts`); เอาปุ่ม "นำเข้า/ซิงก์ Google Sheets" ออก; เวิร์กโฟลว์ผู้ใช้ชีตเดิม: ทำ Export → .xlsx ใน Google Sheets แล้วเลือกไฟล์นั้น                                                                                               |
| ทีม (tags)                            | **ไม่มี**             | ไม่พบ reference Drive/Sheets                                                                                                                                                                                                                                                                                              |
| อัตราค่าขนส่ง/การเงินโครงการ          | **ไม่มี**             | `src/finance*.ts` สะอาด; append-only ตามดีไซน์เดิม                                                                                                                                                                                                                                                                        |
| รายงานและสรุปยอด                      | **ไม่มี**             | รายงานอ้างหลักฐานด้วย id (`src/reports.ts:225,242`) ไม่ดึงไฟล์; CSV/XLSX/PDF ทำในเครื่อง                                                                                                                                                                                                                                  |
| สิทธิ์ผู้ใช้ (owner/manager/operator) | **ไม่มี**             | สิทธิ์อยู่บน Firestore companies/members + Rules; middleware บน backend ที่จะปิดนั้นใช้เฉพาะทาง Drive token                                                                                                                                                                                                               |
| การนำเข้าข้อมูล                       | แก้ **หลักของงานนี้** | รถ: Excel อย่างเดียว; **แหล่งดิน/ชนิดดิน: เพิ่มตัวอ่าน XLSX/CSV** (วันนี้ Sheets เป็นทางเดียว — `src/nameImport.ts`); survey: เดิม; backup JSON: เติม byte ไฟล์                                                                                                                                                           |
| ซิงก์และสำรองข้อมูล                   | แก้ **สำคัญ**         | backup ต้องรวม blob ทุกไฟล์ (รวมที่เคย synced), restore ตั้ง status ใหม่เป็น "เก็บในเครื่อง" แทน `error` ที่ต้องต่อ Drive (`src/backupRestore.ts:176-183`)                                                                                                                                                                |
| ภาพรวม (overview)                     | เล็กน้อย              | ตัวชี้วัด "ไฟล์รอส่ง/ล้มเหลว" (`src/OperationsDashboard.tsx`) เปลี่ยนความหมายเป็นจำนวนไฟล์ในเครื่อง/สำรองแล้ว                                                                                                                                                                                                             |

---

## 7. Migration Plan (ข้อ 6 ของโจทย์)

หลักการนำ: **ทุกเฟสไม่เขียนทับและไม่ลบข้อมูลเดิม** การเปลี่ยนแปลงเชิงข้อมูลมีแค่ "เพิ่ม" (เก็บ blob ต่อไป, เพิ่ม byte ใน backup) ID ทุกตัวคงเดิมทั้งหมดเพราะไม่มีขั้นตอนใดสร้าง record ใหม่หรือ map ID — ดังนั้นความสัมพันธ์/วันที่/จำนวนเที่ยว/ราคา/ยอดเงิน อนุรักษ์โดยโครงสร้าง

### เฟส 0 — Pre-migration audit & staging (ครึ่งวัน)

- นับ baseline ทุกชุด: `projects/masters/trips/workspaces` (+tombstones), `uploads` แยกตาม status, เอกสารใน Firestore `users/{companyId}/documents` — ด้วยสคริปต์อ่านอย่างเดียว (reuse `loadData`, `listUploads`, `integrityIssues()`)
- ตรวจ `integrityIssues(data)` ต้องว่างก่อนเริ่ม; ถ้าไม่ว่างแก้ที่ต้นเหตุก่อน
- **Backup ก่อนทุกอย่าง**: สั่ง "ดาวน์โหลดข้อมูลสำรองพร้อมไฟล์แนบ" ของทุกบัญชี + export ข้อมูลอ้างอิงจาก Firestore console (staging แยก)
- ยืนยันกับผู้ใช้: สถานะจริงของ `VITE_DRIVE_BACKEND_URL` (ข้อ 2 ท้ายตาราง R), แผน Firebase (Spark/Blaze), จำนวนเครื่องที่ใช้งาน

### เฟส 1 — ปิดช่องว่าง backup ไฟล์ (1–2 วัน + tests) — **ทำก่อนแตะ Drive**

1. เลิกทิ้ง blob เมื่อ synced (`src/uploads.ts:153-155`) — เก็บ byte ไว้ถาวรใน IndexedDB
2. `exportLocalBackup` รวม blob ของ record ที่ synced ด้วย + รวมสำเนาใน `document-cache` ที่มี blob ตรงกัน (`src/backup.ts:47-59`)
3. เพิ่มเครื่องมือ **"ดาวน์โหลดไฟล์เดิมทั้งหมดจาก Drive กลับมาในเครื่อง"** (ใช้ `downloadVerifiedOriginal` เดิม `src/drive.ts:364-377`) สำหรับไฟล์เก่าที่ blob ถูกทิ้งไปแล้ว — รวม 3 ไฟล์จากเหตุการณ์ R7
4. `applyLocalRestore`: ไฟล์ที่กู้คืนมาตั้ง status "เก็บในเครื่อง" แทน `error`+ต้องต่อ Drive
5. Tests: backup ขนาดใหญ่ round-trip (record/byte เท่ากัน bit-for-bit), restore ไม่เขียนทับ, จำนวน record ครบ, E2E reload

- **Reconciliation**: จำนวน uploads ที่มี byte ก่อน/หลัง = เอกสารใน Firestore `documents` (สำหรับ synced ชุดเก่า) + สร้าง backup ใหม่แล้ว restore บน staging ต้องได้จำนวนเท่าเดิม
- Rollback: git revert (พฤติกรรมเดิมกลับมา; ข้อมูลไม่ถูกแตะ)

### เฟส 2 — ถอด Google Sheets ออกจากการนำเข้า (1–2 วัน + tests)

1. เพิ่มตัวอ่าน XLSX/CSV สำหรับแหล่งดิน/ชนิดดิน ป้อนเข้า `parseNameRows/planNameImport/applyNameImport` เดิม (+ ปุ่มดาวน์โหลดเทมเพลต 2 แท็บ "แหล่งดิน"/"ชนิดดิน")
2. หน้ารถ: เอาปุ่ม/แผง "นำเข้า / ซิงก์ Google Sheets" ออก (Excel import/export เดิมครบ) — เตรียมคู่มือสั้น: "จาก Google Sheets กด File → Download → .xlsx แล้วนำเข้าตามปกติ"
3. ลบ `spreadsheets*` scopes จาก consent (เหลือ `drive.file` ระหว่างเฟส 3)
4. Tests: นำเข้าแหล่งดิน/ชนิดดินจากไฟล์จริง (สร้าง/ข้ามชื่อซ้ำ/แจ้งเตือน), นำเข้ารถ Excel ยังผ่านชุดเดิมทั้งหมด

- **ไม่มีการย้ายข้อมูลในเฟสนี้** — ลิงก์ชีตที่เคยบันทึกใน `driveSettings` เก็บไว้เฉย ๆ ไม่ลบ
- Rollback: git revert

### เฟส 3 — Google Drive ลดเป็น optional archive (2–3 วัน + tests)

1. ตั้งค่า `VITE_DRIVE_ENABLED=false` (ค่าใหม่): ซ่อน DrivePanel/ปุ่มเชื่อมต่อ/auto-sync หลัง login; **คงเฉพาะโหมด "ดูไฟล์เก่า (อ่านอย่างเดียว)"** จนกว่าจะเข้าเฟส 4 เพื่อให้ดึงไฟล์เก่าจาก Drive ได้ระหว่างเปลี่ยนผ่าน
2. แก้ป้ายสถานะ/ข้อความที่อ้าง "รอส่งขึ้น Drive" → "เก็บในเครื่อง · สำรองใน backup"; ตัวชี้วัด overview ปรับความหมาย
3. ลบ dead code ที่บังคับ Drive ในกระบวนการปิดวันเดิม (`evidenceFiles/verifyDaily/closeDaily` — หลังยืนยันว่าไม่มี caller นอก test)
4. ปิด backend Render: หยุดตั้ง `VITE_DRIVE_BACKEND_URL` → เมื่อไม่มี usage จริง ให้ suspend/delete service บน Render (ตัด ENV-003/R4/R8 ออกจากระบบถาวร)
5. Tests: E2E ยืนยันว่าบันทึกงาน/ยืนยัน/รายงานทำงานครบโดยไม่มี UI Drive; ไฟล์เก่ายังเปิดดูได้ในโหมดอ่าน; ลบเคส Drive-upload spec ที่เกี่ยวอัปโหลด แล้วแท้ unit tests ที่เกี่ยว archive อ่านอย่างเดียว

- Reconciliation: จำนวน record ทั้ง 4 collections ไม่เปลี่ยนแม้แต่รายการเดียว vs เฟส 0; ยอดเที่ยว/ปริมาตร/เงินในรายงาน diff ก่อน-หลัง = 0
- Rollback: เปิดค่า `VITE_DRIVE_ENABLED=true` + git revert

### เฟส 4 — ลบโค้ด Drive/Sheets ที่เหลือ (หลังระยะเฝ้าดู เช่น 30 วัน)

1. ลบโมดูล: `src/drive.ts` (ย้าย `loadGoogleIdentity/requestGoogleToken` ออกก่อนถ้ายังใช้ที่อื่น — หลังเฟส 2 ไม่มีผู้ใช้แล้ว), `src/driveSession.ts`, `src/driveBackend.ts`, `src/driveAutoSync.ts`, `src/evidenceFolders.ts`, `src/documentAudit.ts`, `src/DrivePanel.tsx`, `src/DriveConnectionDialog.tsx`, `src/DriveSyncDialog.tsx`, `src/documentRecovery.ts`, `src/truckSheets.ts`, `src/sheetsReader.ts`, `src/googleSheetsAuth.ts`, `backend/`, `render.yaml` + tests/e2e ที่ตายไป
2. Firestore: **ไม่ลบ collection ใด** — `documents/driveFolders/evidenceFolders/_driveCredentials` เหลือเป็นข้อมูลอดีตอ่านได้ (และ `_driveCredentials` ปิดจาก client อยู่แล้วโดย Rules catch-all); ตัด Rules match ที่เกี่ยว Drive ได้เมื่อโค้ดไม่ใช้แล้ว (ต้อง publish Rules รอบใหม่ — ต้องอนุมัติแยกตามนโยบาย)
3. ไฟล์ในบัญชี Drive ของผู้ใช้: **คงอยู่ทั้งหมด** ผู้ใช้จัดการเองผ่าน Google Drive ได้ตามปกติ

- รวมไฟล์ที่ต้องแก้ทั้งโครงการ: ดูรายการเต็มในหัวข้อ 8.3

### การันตีความถูกต้องข้อมูลข้ามเฟส (ทุกเฟส)

- ก่อน/หลังแต่ละเฟส: (1) จำนวน records ต่อ collection + tombstones เท่าเดิม, (2) `integrityIssues()` = ว่าง, (3) ยอดรวมจาก `reportRows/reportTotals` (เที่ยว/ปริมาตร/เงิน) เท่าเดิม, (4) backup ใหม่ restore บน staging ได้จำนวนเดิม, (5) `npm run check` exit 0
- ไม่มีขั้นตอนใดในแผนที่เขียน Firestore เป็น batch เปลี่ยน schema — ความเสี่ยง migration ข้อมูลจึงเหลือเพียง "เผลอเขียนทับ" ซึ่งป้องกันด้วยธรรมชาติ local-first + การไม่ใช้คำสั่งเขียนเลยนอก flow ปกติของแอป

---

## 8. สรุป ความเสี่ยง ค่าใช้จ่าย ไฟล์ที่ต้องแก้ (ข้อ 7 ของโจทย์)

### 8.1 ตารางสรุปทางเลือก

| ทางเลือก                                   | แก้ปัญหาที่เจ็บจริง (R1–R8)?                                      | งาน               | ความเสี่ยงข้อมูล                                    | ค่าใช้จ่าย                    | คำเสนอ                                                           |
| ------------------------------------------ | ----------------------------------------------------------------- | ----------------- | --------------------------------------------------- | ----------------------------- | ---------------------------------------------------------------- |
| คง Firestore + ถอด Drive/Sheets ตามเฟส 1–4 | **ใช่ — ตัด R1–R6, R8 ออกทั้งหมด**                                | ~5–8 วันทำงาน     | ต่ำมาก (ไม่แต่ข้อมูลเดิม, มี reconciliation ทุกเฟส) | $0 เพิ่ม (Render หายไป)       | ✅ **แนะนำ**                                                     |
| คง Firestore + Firebase Storage แทน Drive  | ใช่ (ไม่มี OAuth เพิ่ม)                                           | +2–3 วันจากแผน    | ต่ำ                                                 | Spark 5GB ฟรี แล้ว ~$0.026/GB | เก็บไว้เป็นทางเลือกเมื่อต้องการภาพข้ามเครื่องจริง (YAGNI วันนี้) |
| เปลี่ยนไป PostgreSQL/Supabase/MySQL/SQLite | **ไม่แก้อะไรที่เจ็บ** (ปัญหาอยู่ที่ Drive OAuth ไม่ใช่ Firestore) | หลายสัปดาห์–เดือน | สูง (ย้ายข้อมูลจริงทั้งระบบ)                        | $5–25+/เดือน + เวลาทีม        | ❌ ไม่แนะนำ                                                      |

### 8.2 ความเสี่ยงของแผนที่แนะนำ และการรับมือ

| ความเสี่ยง                                                                    | ระดับ | การรับมือ                                                                                                                                                                                |
| ----------------------------------------------------------------------------- | ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ภาพหลักฐานอยู่แค่ในเครื่อง+backup (สูญถ้าเครื่องพร้อมไฟล์ backup หายพร้อมกัน) | กลาง  | กำหนดเวลาสำรองเป็นกิจวัตร (แจ้งเตือนเมื่อ backup ล่าสุดเกิน N วัน — เพิ่มได้ถ้าต้องการ); ระหว่างเปลี่ยนผ่านไฟล์ยังมีสำเนาบน Drive; ทางออกถาวรคือ Firebase Storage เมื่อมีความต้องการจริง |
| ขนาด backup โตขึ้น (base64 +33%)                                              | ต่ำ   | ตัวเล็กมากเทียบเพดาน restore 150 MB; เพิ่มตัวเลือก "แยกไฟล์แนบเป็น zip คู่ JSON" ได้ภายหลังถ้าจำเป็น                                                                                     |
| ผู้ใช้เคยชินนำเข้าจากลิงก์ชีตโดยตรง                                           | ต่ำ   | Google Sheets สั่ง Download → .xlsx ได้ในสองคลิก; ใส่คู่มือในหน้านำเข้า                                                                                                                  |
| ไฟล์ synced เก่าบางไฟล์อาจถูกลบจาก Drive ไปก่อนแล้ว                           | ต่ำ   | เครื่องมือดาวน์โหลดกลับ (เฟส 1 ข้อ 3) รายงานรายการที่ดึงไม่ได้ให้ตรวจก่อนปิด archive                                                                                                     |
| ปิด Render แล้วผู้ใช้กลับมาอยากใช้ Drive                                      | ต่ำ   | เฟส 3 ใช้ feature flag กลับได้ทันที; ยืนยันระยะเฝ้าดูก่อนเฟส 4                                                                                                                           |

### 8.3 ไฟล์ที่ต้องแก้ (รวมทุกเฟส)

- **แก้ไข**: `src/uploads.ts` (เลิกทิ้ง blob), `src/backup.ts` (รวม byte ทุกไฟล์), `src/backupRestore.ts` (สถานะไฟล์กู้คืน), `src/EvidencePanel.tsx`, `src/DailyPanel.tsx` (ถอดส่วน Drive), `src/App.tsx` (auto-sync/DrivePanel/ป้าย), `src/OperationsDashboard.tsx`, `src/evidence.ts` (ข้อความ), `src/localOrigin.ts`, `src/devDiagnostics.ts`, `src/NameImportPanel.tsx` (เปลี่ยนเป็นไฟล์), `.env.example`/`.env.local` (ธง `VITE_DRIVE_ENABLED`)
- **เพิ่ม**: โมดูลอ่าน XLSX/CSV สำหรับแหล่งดิน/ชนิดดิน + เทมเพลต 2 แท็บ, เครื่องมือดาวน์โหลดไฟล์ Drive กลับเครื่อง, สคริปต์ audit นับ record (dev-only)
- **ลบ (เฟส 4)**: `src/{drive,driveSession,driveBackend,driveAutoSync,evidenceFolders,documentAudit,documentRecovery,DrivePanel,DriveConnectionDialog,DriveSyncDialog,truckSheets,sheetsReader,googleSheetsAuth}.ts(x)`, `src/documentCache.ts` (ปรับให้เสริม cache ในเครื่อง), `backend/`, `render.yaml`, `e2e/{drive-upload,document-restore}.spec.ts` + unit tests ที่เกี่ยว
- **ไม่แตะ**: `src/{cloudSync,cloudFirestore,syncModel,storage,firebase,quickRecord,daily,dailyTrips,reports,finance*,companyAccess,workspaceIdentity,domain}.ts` แกนธุรกิจ/ซิงก์ทั้งหมด

### 8.4 ค่าใช้จ่าย

- แผนที่แนะนำ: **เพิ่ม $0** — ลด dependency ภายนอกจาก 5 (Firebase Auth/Firestore/Hosting, Drive, Sheets, Render) เหลือ 3 (Firebase ทั้งหมด); ยอด Firestore ปัจจุบันเล็กมากเมื่อเทียบโควตา
- ทางเลือกอื่น: ดูตาราง 4 — เพิ่มต้นทุนรายเดือนและต้นทุนทีมหลายเท่าโดยไม่ตอบปัญหาใดที่เกิดจริง

---

## 9. ข้อจำกัดของการรีวิวนี้ / สิ่งที่ต้องการการตัดสินใจ

1. การรีวิวอิงหลักฐานใน repo + เอกสารเหตุการณ์เท่านั้น — **ไม่ได้ตรวจสอบบัญชี Google Cloud/Render จริง** (จำนวนไฟล์ใน Drive จริง, แผน Firebase, สถานะ service Render ต้องยืนยันใน console)
2. ค่า "เวลาทำงาน" เป็นการประมาณจากขนาดไฟล์ที่ต้องแก้ + มาตรฐาน test ของ repo (ทุกเฟสต้องผ่าน `npm run check` เต็ม)
3. **จุดรอการอนุมัติก่อนลงมือ**: (ก) ทิศทางหลัก — คง Firestore + ถอด Drive/Sheets ตามเฟส 1–4, (ข) เฟส 1 ทำก่อนเพื่อปิดความเสี่ยงการสูญของ byte ไฟล์ หรือรอทั้งแผน, (ค) ระยะเฝ้าดูก่อนเฟส 4 (เสนอ 30 วัน), (ง) การ publish Firestore Rules ชุดตัด Drive (ต้องอนุมัติแยกตามนโยบาย deploy)
4. ตามข้อกำหนดของงาน: ยังไม่มีการแก้โค้ด ไม่ migrate ข้อมูล และไม่ publish อะไรทั้งสิ้นจนกว่าจะได้รับอนุมัติ
