import { useRef, useState, type ChangeEvent } from 'react';
import { connectionMessage } from './async';
import {
  applyNameImport,
  createNameWorkbook,
  nameSheets,
  planNameImport,
  readNameImportFile,
  type NameKind,
  type NameRow,
} from './nameImport';
import type { Data, Master } from './models';

const actions = { create: 'เพิ่มใหม่', rename: 'เปลี่ยนชื่อ', skip: 'ข้าม', error: 'ผิดพลาด' };

export default function NameImportPanel({
  kind,
  data,
  actor,
  onChange,
}: {
  kind: NameKind;
  data: Data;
  actor: string;
  onChange: (change: (data: Data) => Data) => Promise<void>;
}) {
  const config = nameSheets[kind];
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [rows, setRows] = useState<NameRow[] | null>(null),
    [snapshot, setSnapshot] = useState<Master[]>([]);
  const lock = useRef(false);
  const plan = rows ? planNameImport(kind, rows, data.masters) : [];
  const count = (action: keyof typeof actions) =>
    plan.filter((row) => row.action === action).length;

  async function run(work: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await work();
    } catch (e) {
      setError(connectionMessage(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function read(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    await run(async () => {
      setRows(null);
      const source = await readNameImportFile(file, kind);
      setRows(source.rows);
      setSnapshot(structuredClone(data.masters));
      setNotice(`อ่านจากแท็บ “${source.title}” ${source.rows.length} รายการ ตรวจก่อนยืนยัน`);
    });
  }
  async function template() {
    await run(async () => {
      const blob = await createNameWorkbook(kind);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${config.tab}-template.xlsx`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice('ดาวน์โหลดไฟล์ตัวอย่างแล้ว กรอกข้อมูลในแท็บที่กำหนด');
    });
  }
  const confirm = () =>
    run(async () => {
      const summary = `นำเข้า${config.title}สำเร็จ เพิ่ม ${count('create')} เปลี่ยนชื่อ ${count('rename')} ข้าม ${count('skip')}`;
      await onChange((old) => applyNameImport(old, kind, rows!, actor, snapshot));
      setRows(null);
      setNotice(summary);
    });

  return (
    <details className="panel padded">
      <summary>นำเข้า{config.title}จากไฟล์ Excel / CSV</summary>
      <div className="content-stack">
        <p>
          อ่านแท็บ “{config.tab}” จากไฟล์ .xlsx (ไฟล์ Google Sheets ที่สั่งดาวน์โหลดเป็น .xlsx
          ใช้ได้ทันที) หรือไฟล์ .csv ที่มีคอลัมน์ “{config.name[0]}” · ไม่มีการเชื่อมต่อ Google
        </p>
        <div className="drive-actions">
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() => void template()}
          >
            ดาวน์โหลด Excel ตัวอย่าง
          </button>
          <label className="field">
            <span>เลือกไฟล์ .xlsx หรือ .csv</span>
            <input
              type="file"
              accept=".xlsx,.csv"
              disabled={busy}
              aria-label={`เลือกไฟล์${config.title}`}
              onChange={(event) => void read(event)}
            />
          </label>
        </div>
        {busy && <p role="status">กำลังประมวลผล…</p>}
        {error && (
          <p className="alert error" role="alert">
            {error}
          </p>
        )}
        {notice && <p role="status">{notice}</p>}
        {rows && (
          <>
            <p>
              เพิ่ม {count('create')} · เปลี่ยนชื่อ {count('rename')} · ข้าม {count('skip')} ·
              ผิดพลาด {count('error')} · คอลัมน์ “ลำดับ” ไม่ถูกเก็บ
            </p>
            <div className="table-wrap preview-table">
              <table>
                <thead>
                  <tr>
                    <th>แถว</th>
                    <th>ชื่อ</th>
                    <th>การดำเนินการ</th>
                    <th>ข้อสังเกต</th>
                  </tr>
                </thead>
                <tbody>
                  {plan.map((row) => (
                    <tr key={row.row}>
                      <td>{row.row}</td>
                      <td>{row.name}</td>
                      <td>{actions[row.action]}</td>
                      <td>{row.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="drive-actions">
              <button
                type="button"
                className="primary"
                disabled={busy || count('error') > 0 || count('create') + count('rename') === 0}
                onClick={() => void confirm()}
              >
                ยืนยันนำเข้า{config.title}
              </button>
              <button type="button" className="secondary" onClick={() => setRows(null)}>
                ยกเลิกนำเข้า
              </button>
            </div>
          </>
        )}
      </div>
    </details>
  );
}
