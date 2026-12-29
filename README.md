# Khok Kloi Backhoe Engineering · Construction Operations

## เว็บไซต์ Production

- เปิดใช้งานที่ [Firebase Hosting](https://khok-kloi-backhoe-engineering.web.app/) (URL หลัก)
- โดเมน `firebaseapp.com` ของโปรเจกต์ไม่ใช่ที่อยู่ใช้งาน แอปจะส่งต่อไป URL หลัก ถ้าเครื่องนั้นยังมีข้อมูลค้างจะแสดงหน้าสำรองข้อมูลก่อน (โดเมนนี้ยังใช้สำหรับ Google login จึงลบไม่ได้)
- URL GitHub Pages เดิม (`https://gitsittikorn.github.io/construction-ops/`) ตอบ HTTP 404 ณ 2026-12-18 และไม่ใช่ Production สำหรับ Google login
- การ push เข้า `main` ไม่ได้ deploy Firebase Hosting อัตโนมัติ ดูวิธี build และเผยแพร่ที่ [Roadmap progress](docs/ROADMAP_PROGRESS.md)

## การทำงานต่อทุก Codex session

อ่าน [AGENTS.md](AGENTS.md), [Master Roadmap Phase 0–8](docs/MASTER_ROADMAP.md),
[สถานะและ checkpoint](docs/ROADMAP_PROGRESS.md), [Bug Tracker](docs/BUG_TRACKER.md)
และรายงาน phase ที่เกี่ยวข้อง แล้วตรวจ Git/source ก่อนทำงานต่อ เอกสารเหล่านี้เก็บข้อกำหนดถาวร
แต่ต้องเทียบผลทดสอบจริงเสมอ ไม่ใช้สถานะจากแชตเก่าแทนหลักฐาน และห้าม push/deploy โดยไม่ได้รับอนุญาต

ระบบบริหารงานถมดินรุ่นเริ่มต้น React / TypeScript / Vite ออกแบบสำหรับแท็บเล็ต ภาษาไทย

ผลตรวจ Phase 1 ล่าสุด (2026-11-06): ดู [Phase 1 audit and E2E report](docs/PHASE_1_E2E_REPORT.md) สำหรับ coverage, บั๊กที่แก้ และข้อจำกัด ข้อความขอบเขต/roadmap ด้านล่างบางส่วนเป็นบันทึกรุ่นเก่า: ปัจจุบันมี project/master sync, durable outbox, conflict handling และ cloud restore แล้ว การผ่าน Emulator ไม่ใช่การยืนยันบริการจริงหรือความพร้อม production

## ดูฟีเจอร์บน Desktop web ก่อน

เป้าหมายรอบนี้คือดูและใช้งานฟีเจอร์บนเว็บเดสก์ท็อปก่อน การตรวจ Android เลื่อนไปภายหลัง ดู [คู่มือ Desktop Review](docs/DESKTOP_REVIEW.md) สำหรับลำดับทดลองฟีเจอร์และความต่างระหว่าง local mode กับบริการ Firebase/Drive จริง

## เริ่มใช้งาน

Node.js 22.12 ขึ้นไป (เครื่อง Windows ที่จำกัด PowerShell scripts ให้ใช้ `npm.cmd`)

```sh
npm install
npm run dev
npm run check
```

## ฟีเจอร์ในรุ่นนี้

เพิ่มจาก roadmap continuation: รายงานสัปดาห์/เดือนพร้อม metadata และเลขอ้างอิงหลักฐาน, ตรวจไฟล์ Drive แบบอ่านอย่างเดียว, correction reasons และนำเข้า CSV/XLSX สำรวจแบบ preview พร้อมกริด Y-up/contour ประมาณ ดูสถานะที่ทดสอบจริงและข้อจำกัดใน [Roadmap Progress](docs/ROADMAP_PROGRESS.md)

- ภาพรวมโครงการและจำนวนเที่ยวรถรายวัน ตามวันที่ประเทศไทย
- เพิ่ม แก้ไข ค้นหา และเปลี่ยนสถานะโครงการ รวมถึง Archive
- ระบุพิกัดในช่องเดียวรูปแบบ `lat, lng` เช่น `13.7563, 100.5018` (ไม่บังคับ แต่ต้องกรอกครบคู่) และกดตัวเลขบนการ์ดเพื่อเปิด Google Maps ไม่ต้องมี Maps API key ข้อมูลยังเก็บ latitude/longitude แยกใน model เพื่อรองรับโครงการเดิม
- ข้อมูลรถ คนขับ แหล่งดิน ลูกค้า พร้อมปิดใช้งานแทนการลบ
- ข้อมูลรถเพิ่มจังหวัดทะเบียน เบอร์โทร ประเภทรถหกล้อ/สิบล้อ/อื่น ๆ และแท็กทีม พร้อมค้นหา/กรองแท็กและประเภทรถ
- Excel .xlsx สำหรับรถ: ไฟล์ตัวอย่าง นำเข้าแบบตรวจรายการก่อนบันทึก และส่งออกตามตัวกรอง
- ข้อมูลพื้นฐานชนิดดิน: เพิ่ม/แก้ไข/ปิดใช้งาน และเลือกจาก dropdown ในเที่ยวรถ โดยเก็บชื่อเดิมในประวัติเที่ยวรถแม้แก้ชื่อหรือปิดรายการภายหลัง
- บันทึก/แก้ไขเที่ยวรถใน IndexedDB พร้อมประวัติและ UUID ป้องกัน retry ซ้ำ
- โหลดข้อมูลกลับหลัง refresh และแยกข้อมูลตามบัญชี
- รายงานกรองวันที่/โครงการ/ทะเบียน ส่งออก CSV ภาษาไทย และพิมพ์ A4 ผ่าน Browser PDF
- เครื่องคำนวณระดับจุดตั้งกล้องเดียวและปริมาตรความสูงสม่ำเสมอ (ยังไม่บันทึกผล)
- Firebase Google login และซิงก์เที่ยวรถแบบ transaction เมื่อมี configuration
- รูปหลักฐาน/ลายเซ็นเก็บในเครื่องถาวรพร้อม byte ต้นฉบับ และรวมอยู่ในไฟล์ข้อมูลสำรอง JSON เสมอ
- กู้คืนไฟล์เดิมที่เคยอัปโหลด Google Drive กลับมาเก็บในเครื่องแบบครั้งเดียว (เครื่องมือในเมนูซิงก์และสำรองข้อมูล)
- Web app manifest และ service worker สำหรับ production build

## ขอบเขตและข้อจำกัด

มีงานรายวัน รายเที่ยวพร้อมความจุย้อนหลัง รูปหลักฐาน และลายเซ็น ดูขอบเขตและหลักฐานทดสอบใน [Phase 2 report](docs/PHASE_2_REPORT.md) และ [Phase 3 report](docs/PHASE_3_REPORT.md) การซิงก์อัตโนมัติเกิดเมื่อเปิดแอป/กลับมาออนไลน์ ใช้ปุ่มซิงก์สำหรับรายการใหม่ระหว่างออนไลน์ การบันทึกในเครื่องไม่ใช่การยืนยัน Cloud การยืนยันยอด (UX-013) คือรูปหนึ่งใบ + ลายเซ็น บันทึกในเครื่องทันทีโดยไม่รออัปโหลดใด ๆ

ยังไม่ถือว่าตรวจรับ production: Google/Firebase จริงและ Android hardware ยัง NOT VERIFIED ผล Firebase ใน automated tests ใช้ local emulator เท่านั้น

## ไฟล์หลักฐานและการสำรองข้อมูล (2026-12-09)

Google Drive และ Google Sheets ออกจากแอปแล้ว ข้อมูลธุรกิจทั้งหมดเก็บในเครื่อง (IndexedDB) และซิงก์ไป Cloud Firestore ซึ่งเป็น single source of truth เพียงแหล่งเดียว รูปหลักฐานและลายเซ็นเป็นข้อมูลชั้นหนึ่งในเครื่อง: แอปเก็บ byte ต้นฉบับไว้ถาวรและรวมอยู่ใน "ดาวน์โหลดข้อมูลสำรองพร้อมไฟล์แนบ" (JSON) ที่เมนู **ซิงก์และสำรองข้อมูล** เสมอ กู้คืนด้วยไฟล์สำรองจะเพิ่มเฉพาะรายการที่ขาด ไม่ทับข้อมูลเดิม

ไฟล์เก่าที่เคยอัปโหลด Google Drive (ก่อน 09/12/2569): เมนู **ซิงก์และสำรองข้อมูล** มีปุ่ม **กู้คืนไฟล์เดิมจาก Google Drive** ซึ่งดาวน์โหลดต้นฉบับกลับมาเก็บในเครื่องครั้งเดียว (ต้องมี `VITE_GOOGLE_CLIENT_ID` และอนุญาตด้วยบัญชีเดิม) ปุ่มนี้ปรากฏเฉพาะเมื่อยังมีไฟล์ลักษณะนั้นอยู่ ไฟล์ในบัญชี Drive ของผู้ใช้ไม่ถูกลบหรือแก้ไข และ backend บน Render ที่เคยใช้ต่ออายุ token ไม่จำเป็นอีกต่อไป (ปิดหรือลบ service ได้จาก dashboard ของ Render)

การนำเข้าข้อมูลใช้ไฟล์ในเครื่องล้วน: รถและคนขับผ่าน Excel (.xlsx) พร้อม template และการส่งออกตามตัวกรองเดิม, แหล่งดิน/ชนิดดินผ่าน .xlsx หรือ .csv (แท็บ "แหล่งดิน"/"ชนิดดิน" — ไฟล์ Google Sheets ที่สั่ง Download เป็น .xlsx ใช้ได้ทันที), และงานสำรวจผ่าน CSV/XLSX เดิม รายงานส่งออก CSV/Excel/พิมพ์ PDF ได้ทุกชนิดเหมือนเดิม

โหมด local ไม่ใช่การยืนยันตัวตน เก็บข้อมูลบนอุปกรณ์ของผู้ใช้เท่านั้น การล้าง site data จะลบ IndexedDB — ควรดาวน์โหลดไฟล์ข้อมูลสำรอง JSON เป็นประจำ ใช้งานหนึ่งแท็บต่อบัญชีในรุ่นนี้เพื่อหลีกเลี่ยง concurrent local writes

## Firebase

คัดลอก `.env.example` เป็น `.env.local` แล้วกรอก public web app configuration เปิด Google provider ใน Firebase Authentication และเพิ่ม authorized domain

สร้างเอกสาร `admins/{uid}` ผ่าน Firebase Console สำหรับเจ้าของเพียงคนเดียว ก่อนใช้งานคลาวด์ ต้องตรวจสอบและ deploy `firestore.rules` ไปยังโปรเจกต์จริง (แอปไม่สร้างสิทธิ์ admin เอง) ห้ามใส่ service account private key หรือ OAuth client secret ใน `VITE_*`

กฎที่แนบเป็นจุดเริ่มต้น ยังต้องทดสอบด้วย Firebase Emulator และขยาย validation ของข้อมูลอ้างอิงเมื่อเพิ่ม project/master cloud sync ก่อนเปิด production

## คุณภาพและไฟล์ชั่วคราว

`npm run check` รัน format check, typecheck, tests, build, HTTP smoke test และ Playwright E2E ตามลำดับในทุกการเปลี่ยนแปลงฟีเจอร์ ทดสอบ duplicate retry, revision, validation, timezone, CSV injection, คำนวณ, IndexedDB และ flow UI โปรเจกต์→รถ→เที่ยวรถ→reload รวมถึง Firebase SDK จำลองและ service worker cache policy จำลอง

E2E ใช้ Edge แบบ headless บน Windows และ Chromium บนระบบอื่น (`npx playwright install chromium` หากยังไม่มี) เปิด server แยกบน port 5174 พร้อม override Firebase/Google env เฉพาะ process ทดสอบเป็นค่าว่าง ไม่เปลี่ยน `.env.local` ไม่อ่านข้อมูล browser profile ของผู้ใช้ และไม่ส่งข้อมูลไป cloud จริง

ข้อมูลพื้นฐานอัปเดตข้ามแท็บผ่าน BroadcastChannel และเมื่อกลับมา focus พร้อม transaction อ่านข้อมูลล่าสุดก่อนเขียนเพื่อป้องกันทับข้อมูลแท็บอื่น ข้อมูลยังแยกตามบัญชีและ origin: `localhost` กับ `127.0.0.1` เป็นคนละที่เก็บ ไม่ควรสลับ URL ระหว่างทำงาน

ช่องเลือกโครงการในเที่ยวรถและเอกสารแสดงทุกโครงการพร้อมสถานะ แต่บันทึกงานใหม่ได้เฉพาะโครงการที่กำลังดำเนินการ หากเป็น Draft ให้เปิดหน้าโครงการ → ดู/แก้ไข → เปลี่ยนสถานะเป็นกำลังดำเนินการแล้วบันทึก ช่องเลือกจะอัปเดตตามข้อมูลโดยไม่เปลี่ยนสถานะอัตโนมัติ

เพิ่มชนิดดินได้ที่ **ข้อมูลพื้นฐาน → ชนิดดิน → เพิ่มข้อมูล** กรอกชื่อและรายละเอียด แล้วเลือกใช้งานในฟอร์มเที่ยวรถได้ทันที ฟิลด์นี้ยังเว้นว่างได้เพื่อไม่ขัดขวางงานหน้างาน รายการปิดใช้งานจะไม่ปรากฏสำหรับเที่ยวใหม่ ส่วนเที่ยวเดิมยังเก็บและแก้ไขข้อมูลอื่นได้โดยคงชื่อชนิดดินเดิม โครงสร้าง Master เพิ่ม `kind: soilType` และ Trip ยังคงเก็บ `soilType` เป็นชื่อ snapshot จึงไม่ต้องลบหรือ migrate ข้อมูลเดิม

ไฟล์หลักฐานทุกไฟล์เก็บในเครื่องถาวรและติดไปในไฟล์ข้อมูลสำรอง JSON ไม่มีการอัปโหลดอัตโนมัติไปบริการภายนอกอีกต่อไป

`npm run clean` ล้างเฉพาะ cache ติดตั้ง, coverage, test reports และ TypeScript build metadata ที่กำหนดไว้ โดยเก็บ production build ใน `dist/` ไว้สำหรับ preview คำสั่งปฏิเสธ symlink และ path ที่อยู่นอกโปรเจกต์

`node_modules/`, `dist/`, coverage, test reports, logs และ tsbuildinfo ถูก ignore ไม่เก็บใน Git ไม่ลบ IndexedDB หรือไฟล์ผู้ใช้ในขั้นตอน cleanup เก็บ lockfile สำหรับ reproducible installs ไม่สร้าง screenshot หรือไฟล์ debug ถาวรโดยไม่จำเป็น

ยังต้องทดสอบกับ Android Chrome จริง, installation/offline service worker, Firebase Emulator, Google login/permission denied และ server sync ก่อนใช้ข้อมูลจริง

## Roadmap

1. ทดสอบ Emulator rules และเพิ่ม cloud persistence ของ project/master/audit พร้อม restore และ conflict handling
2. ตรวจรับเครื่องมือกู้คืนไฟล์เดิมจาก Google Drive กับบัญชีจริง และกล้อง/ลายเซ็นบน Android จริง (browser ที่ไม่รองรับ Web Locks ต้องใช้หนึ่งแท็บ)
3. Daily evidence/reconciliation/verification และรายงานยืนยันที่แยกจาก pending
4. Survey sessions, turning points, grid/slope calculations, assumptions persistence
5. Excel export, PDF reports, Android E2E และ production security review

ยังไม่มีการ deploy หรือ commit อัตโนมัติ

## รถ แท็กทีม และ Excel

1. สร้างทีมที่ **ข้อมูลพื้นฐาน → แท็กทีม → เพิ่มข้อมูล** ตั้งชื่อ เช่น ทีม A หรือทีมผู้รับเหมาช่วง แท็กใช้ร่วมกับรถ คนขับ แหล่งดิน ลูกค้า และชนิดดินได้
2. ที่หมวดรถ กรอกทะเบียน จังหวัดทะเบียน เบอร์โทร ประเภทรถ ความจุ และเลือกแท็กได้หลายรายการ ค้นหาจากทะเบียน/จังหวัด/โทรศัพท์/ชื่อแท็ก และใช้ตัวกรองแท็กหรือประเภทรถร่วมกันได้
3. ดาวน์โหลดตัวอย่างจากปุ่ม **ดาวน์โหลด Excel ตัวอย่าง** หรือ `public/templates/trucks-import-template.xlsx` กรอกชีต `Trucks` คงหัวคอลัมน์ 10 ช่องรวมชื่อเล่น (ยังรองรับไฟล์เดิม 9 ช่อง) หากเปลี่ยนชื่อชีต เช่น `รถบรรทุก` ระบบอ่านได้เมื่อมีชีตข้อมูลรถที่หัวคอลัมน์ครบเพียงชีตเดียว ถ้ามีหลายชีตให้ตั้งชื่อชีตที่ต้องการเป็น `Trucks` ชีต `Examples`, `Instructions` และ `Tags` ไม่ถูกนำเข้าแทนชีตข้อมูล
4. นำเข้า .xlsx → ตรวจรายการเพิ่ม/ข้าม/อัปเดต/ข้อผิดพลาด → ยืนยันบันทึก ทะเบียนเป็นข้อมูลบังคับ เบอร์โทรและทะเบียนต้องเป็นข้อความ เพื่อไม่ทำเลข 0 นำหน้าหาย แท็กทีมในเซลล์คั่นด้วย comma แท็กที่ยังไม่มีจะสร้างหลังยืนยัน
5. ค่าเริ่มต้นข้ามรถเดิม การอัปเดตต้องเลือก checkbox โดยตั้งใจ และแทนทุกคอลัมน์จากไฟล์ รวมถึงล้างช่องที่เว้นว่าง ใช้รหัสรถจากไฟล์ส่งออกเพื่อรักษา ID และความสัมพันธ์เที่ยวรถ
6. ตรวจรถซ้ำด้วยทะเบียน+จังหวัด รถเก่าที่ไม่ระบุจังหวัดจะจับทะเบียนเพื่อให้ตรวจอัปเดต ถ้าในไฟล์มีแถวผิด/ซ้ำจะไม่บันทึกแม้แต่บางแถว หากข้อมูลเปลี่ยนในอีกแท็บหลัง preview ต้องกดตรวจรายการใหม่ก่อนยืนยัน
7. ส่งออก Excel จะใช้รถตามตัวกรองปัจจุบัน พร้อม ID และข้อมูลแท็ก จำกัดนำเข้า 1,000 แถว/5 MB ต่อครั้ง ข้อมูลพื้นฐานยังเก็บใน IndexedDB ตามสถาปัตยกรรมปัจจุบัน ไม่ได้เพิ่ม cloud sync ในงานนี้

Excel ใช้ read-excel-file/write-excel-file แบบ lazy load โดยเขียนทะเบียน โทรศัพท์ และข้อความเป็น String cells รวมถึงข้อความขึ้นต้น `=` ไม่สร้างสูตร Excel จากข้อมูลผู้ใช้ ต้องการสร้าง template ใหม่ให้รัน `node scripts/generate-truck-template.mjs`

## Local development diagnostics

Vite dev server มีตัวตรวจสถานะอัปโหลดแบบอ่านอย่างเดียว ใช้เฉพาะ localhost ส่งเฉพาะจำนวนรายการ/สถานะ/ข้อผิดพลาด/การมีต้นฉบับและ mapping ไม่ส่ง token, email, UID, ชื่อโครงการ/ไฟล์ หรือ binary เก็บผลในหน่วยความจำ dev server สูงสุด 5 requests และปฏิเสธ Origin อื่น ไม่มีใน production build

# เมนูและการบันทึกเที่ยวดิน (2026-11-28)

- เมนูหลัก 5 หมวด: บันทึกเที่ยวดิน, โครงการ, ข้อมูลพื้นฐาน, รายงานและสรุปยอด, การตั้งค่า ส่วนภาพรวม การเงินโครงการ และสำรวจและคำนวณ อยู่ใน “เครื่องมือเพิ่มเติม”
- หน้าแรกคือบันทึกเที่ยว: เลือกโครงการ ค้นหารถหรือกรองทีม แล้วกด +1 เลิกทำได้ทันที ตรวจยอดและปิดวันที่ “ตรวจยอดและปิดวัน” ส่วนรายการแบบเดิมอยู่ที่ “ประวัติแบบเดิม” (ดู แก้ไข ลบ ไม่เพิ่มใหม่)
- รายการต่าง ๆ เลือกหลายรายการแล้วลบพร้อมกันได้ ใช้กฎตรวจข้อมูลอ้างอิงเดียวกับการลบทีละรายการ
- แหล่งดินและชนิดดิน: ข้อมูลพื้นฐาน → เลือกหมวด → "นำเข้า…จากไฟล์ Excel / CSV" อ่านแท็บ "แหล่งดิน" / "ชนิดดิน" จากไฟล์ .xlsx หรือ .csv มีปุ่มดาวน์โหลด Excel ตัวอย่าง ชื่อที่มีอยู่แล้วจะข้าม คอลัมน์ลำดับไม่ถูกเก็บ
- การนำเข้ารถ: เปิดจาก ข้อมูลพื้นฐาน → รถและคนขับ → "นำเข้ารถ Excel" ช่องว่างในไฟล์คงค่าเดิม เว้นแต่ติ๊กให้ล้างข้อมูล

## Approved extensions

See [the nine-item scope](docs/APPROVED_EXTENSIONS.md) and [implementation, usage and validation](docs/EXTENSIONS_REPORT.md) for project finance estimates, JSON restore, duplicate review and preferred projects. Real-service/physical-device acceptance remains separate; shared company roles and rollout requirements are documented in [Company Access](docs/COMPANY_ACCESS.md).

Latest validated source `7fae411` (2026-11-09): shared company membership is implemented; frontend 310, backend 14, Rules 9, integration 10 and browser E2E 58 passed. See [Company Access](docs/COMPANY_ACCESS.md) for owner/member setup and coordinated client/backend/Rules/index release prerequisites. This milestone has not been pushed or deployed.
