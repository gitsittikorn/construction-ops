import { useEffect, useState } from 'react';
import type { Data } from './models';
import { integrityIssues, type CloudRecord } from './syncModel';
import { exportLocalBackup } from './backup';
import { workDate, workTimestamp, displayDate } from './domain';
import { listUploads, type UploadRecord } from './uploads';
import { waitingForDatabase } from './photoCloud';
import { getSessionIdentity } from './firebase';
import { legacyDriveFiles, recoverDriveOriginals } from './driveRecovery';

function title(record: CloudRecord, data: Data) {
  const p = record.payload;
  return 'name' in p
    ? p.name
    : `${displayDate(p.date)} ${data.masters.find((m) => m.id === p.truckId)?.name ?? p.truckId}`;
}
function Version({ record, data }: { record: CloudRecord | null; data: Data }) {
  if (!record) return <p>ไม่พบฉบับ Cloud</p>;
  const p = record.payload;
  const rows: [string, string][] = [
    ['รายการ', title(record, data)],
    ['สถานะข้อมูล', record.deletedAt ? 'ลบออกจากการใช้งานแล้ว' : 'ยังใช้งานอยู่'],
    ['แก้ไขล่าสุด', workTimestamp(record.updatedAt)],
  ];
  if ('recordType' in p)
    return (
      <div>
        <p>
          {p.name} · {workTimestamp(record.updatedAt)}
        </p>
        <pre>{JSON.stringify(p.body, null, 2)}</pre>
      </div>
    );
  if ('projectId' in p)
    rows.push(
      ['โครงการ', data.projects.find((v) => v.id === p.projectId)?.name ?? p.projectId],
      ['เวลา', p.time],
      ['คนขับ', data.masters.find((v) => v.id === p.driverId)?.name ?? p.driverId],
      ['แหล่งดิน', data.masters.find((v) => v.id === p.sourceId)?.name ?? p.sourceId],
      ['ชนิดดิน', p.soilType],
      ['หมายเหตุ', p.notes],
    );
  else if ('kind' in p)
    rows.push(
      ['รายละเอียด', p.detail],
      ['ความจุ', String(p.capacity)],
      ['เปิดใช้งาน', p.active ? 'ใช่' : 'ไม่'],
      ['จังหวัด', p.province ?? ''],
      ['เบอร์โทร', p.phone ?? ''],
      ['ชื่อเล่น', p.nickname ?? ''],
      ['ประเภทรถ', p.truckType ?? ''],
      [
        'ทีม',
        (p.tagIds ?? []).map((id) => data.masters.find((m) => m.id === id)?.name ?? id).join(', '),
      ],
    );
  else
    rows.push(
      ['ลูกค้า', p.customer],
      ['เบอร์โทรลูกค้า 1', p.customerPhone ?? ''],
      ['เบอร์โทรลูกค้า 2', p.customerPhone2 ?? ''],
      ['LINE ID ลูกค้า', p.customerLine ?? ''],
      ['สถานที่', p.location],
      ['วันเริ่มต้น', displayDate(p.startDate ?? '')],
      ['วันสิ้นสุด', displayDate(p.endDate ?? '')],
      ['สถานะโครงการ', p.status],
      ['รายละเอียด', p.description],
      ['พิกัด', p.latitude === undefined ? '' : `${p.latitude}, ${p.longitude}`],
    );
  return (
    <table>
      <tbody>
        {rows.map(([label, value]) => (
          <tr key={label}>
            <th>{label}</th>
            <td>{value || '—'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function CloudSyncPanel({
  owner,
  data,
  configured,
  online,
  busy,
  status,
  failure,
  onSync,
  onResolve,
}: {
  owner: string;
  data: Data;
  configured: boolean;
  online: boolean;
  busy: boolean;
  status: string;
  failure?: string;
  onSync: () => Promise<void>;
  onResolve: (key: string, choice: 'local' | 'remote') => Promise<void>;
}) {
  const [error, setError] = useState('');
  const [legacy, setLegacy] = useState<UploadRecord[]>([]);
  const [recovering, setRecovering] = useState(false);
  const [recoverResult, setRecoverResult] = useState('');
  const [photos, setPhotos] = useState<UploadRecord[]>([]);
  useEffect(() => {
    let alive = true;
    const refresh = () => {
      void listUploads(owner)
        .then((files) => {
          if (alive) setPhotos(files.filter(waitingForDatabase));
        })
        .catch(() => {});
      void legacyDriveFiles(owner)
        .then((files) => {
          if (alive) setLegacy(files);
        })
        .catch(() => {});
    };
    refresh();
    window.addEventListener('construction-uploads-changed', refresh);
    return () => {
      alive = false;
      window.removeEventListener('construction-uploads-changed', refresh);
    };
  }, [owner]);
  const entries = Object.entries(data.sync?.entries ?? {});
  const pending = entries.filter(([, entry]) => entry.status === 'pending');
  const conflicts = entries.filter(([, entry]) => entry.status === 'conflict');
  const issues = integrityIssues(data);
  async function recover() {
    setRecovering(true);
    setRecoverResult('');
    try {
      const identity = getSessionIdentity();
      if (!identity?.email) throw Error('กรุณาเข้าสู่ระบบด้วยบัญชีที่ใช้อัปโหลดไฟล์เดิม');
      const result = await recoverDriveOriginals(owner, identity.email);
      const left = await legacyDriveFiles(owner);
      setLegacy(left);
      setRecoverResult(
        `ดาวน์โหลดกลับมาในเครื่องแล้ว ${result.recovered.length} ไฟล์${
          result.failed.length
            ? ` · ไม่สำเร็จ ${result.failed.length} ไฟล์ (${result.failed
                .map((item) => `${item.name}: ${item.reason}`)
                .join(' · ')})`
            : ''
        }`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'กู้คืนไฟล์เดิมไม่สำเร็จ');
    } finally {
      setRecovering(false);
    }
  }
  async function download() {
    setError('');
    try {
      const blob = await exportLocalBackup(owner),
        url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `construction-ops-backup-${workDate()}.json`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'สำรองข้อมูลไม่สำเร็จ');
    }
  }
  return (
    <section
      className="panel padded cloud-sync-panel content-stack"
      aria-label="ความปลอดภัยและซิงก์ข้อมูล"
    >
      <h2>ความปลอดภัยและซิงก์ข้อมูล</h2>
      <p aria-live="polite">
        {!configured
          ? 'บันทึกในเครื่อง ยังไม่ได้เชื่อมต่อ Cloud'
          : !online
            ? 'ออฟไลน์ — เก็บข้อมูลและคิวไว้ในเครื่อง'
            : status || 'กำลังตรวจสอบสิทธิ์และข้อมูล Cloud'}
      </p>
      <p>
        รอซิงก์ {pending.length} รายการ · ขัดแย้ง {conflicts.length} รายการ
      </p>
      {configured && photos.length > 0 && (
        <p>รูปรอส่งเข้าฐานข้อมูล {photos.length} ไฟล์ (ตอนนี้มีอยู่ในเครื่องนี้เท่านั้น)</p>
      )}
      {photos
        .filter((photo) => photo.error)
        .map((photo) => (
          <p role="alert" key={photo.id}>
            {photo.name}: {photo.error}
          </p>
        ))}
      {configured && (
        <button className="primary" disabled={busy || !online} onClick={() => void onSync()}>
          ซิงก์และกู้คืนจาก Cloud
        </button>
      )}
      <button className="secondary" onClick={() => void download()}>
        ดาวน์โหลดข้อมูลสำรองพร้อมไฟล์แนบ
      </button>
      {Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID) && legacy.length > 0 && (
        <section aria-label="กู้คืนไฟล์เดิมจาก Google Drive" className="content-stack">
          <h3>กู้คืนไฟล์เดิมจาก Google Drive</h3>
          <p>
            พบ {legacy.length} ไฟล์ที่มีต้นฉบับอยู่บน Google Drive เท่านั้น (อัปโหลดสมัยก่อน)
            กดดาวน์โหลดกลับมาเก็บในเครื่องครั้งเดียว จากนั้นไฟล์จะอยู่ในข้อมูลสำรอง JSON ทุกฉบับ
          </p>
          <button className="secondary" disabled={recovering} onClick={() => void recover()}>
            {recovering ? 'กำลังดาวน์โหลด…' : `ดาวน์โหลดไฟล์เดิม ${legacy.length} ไฟล์`}
          </button>
          {recoverResult && <p role="status">{recoverResult}</p>}
        </section>
      )}
      <p>
        ข้อมูลบันทึกในอุปกรณ์ก่อนซิงก์ Cloud การล้างข้อมูลเว็บไซต์อาจทำให้ข้อมูลในเครื่องสูญหาย
        ควรดาวน์โหลดข้อมูลสำรอง JSON พร้อมไฟล์แนบสม่ำเสมอ
      </p>
      {data.sync?.restoredAt && (
        <p>ตรวจข้อมูลจาก Cloud ล่าสุด: {workTimestamp(data.sync.restoredAt)}</p>
      )}
      {error && <p role="alert">{error}</p>}
      {failure && <p role="alert">{failure}</p>}
      {pending
        .filter(([, entry]) => entry.error)
        .map(([key, entry]) => (
          <p role="alert" key={key}>
            {title(entry.desired, data)}: {entry.error}
          </p>
        ))}
      {!!issues.length && (
        <details>
          <summary>พบความสัมพันธ์ข้อมูลที่ต้องตรวจสอบ {issues.length} รายการ</summary>
          {issues.map((issue) => (
            <p key={issue}>{issue}</p>
          ))}
        </details>
      )}
      {conflicts.map(([key, entry]) => (
        <details key={key}>
          <summary>ตรวจสอบข้อมูลขัดแย้ง: {title(entry.desired, data)}</summary>
          <p>ข้อมูลทั้งสองฉบับยังถูกเก็บไว้ กรุณาตรวจสอบก่อนเลือก</p>
          <h3>ฉบับในเครื่อง</h3>
          <Version record={entry.desired} data={data} />
          <h3>ฉบับ Cloud</h3>
          <Version record={entry.conflict?.remote ?? null} data={data} />
          {'recordType' in entry.desired.payload &&
          entry.desired.payload.recordType === 'finance' ? (
            <p>
              ประวัติการเงินเดิมแก้ทับไม่ได้ กรุณาตรวจทั้งสองฉบับแล้วเลือกฉบับ Cloud
              หากต้องแก้ยอดให้เพิ่มเรตฉบับใหม่หรือรายการกลับพร้อมเหตุผล
            </p>
          ) : (
            <button disabled={busy || !online} onClick={() => void onResolve(key, 'local')}>
              เก็บฉบับในเครื่องแล้วส่งใหม่
            </button>
          )}
          <button
            disabled={busy || !online || !entry.conflict?.remote}
            onClick={() => void onResolve(key, 'remote')}
          >
            ใช้ฉบับ Cloud
          </button>
        </details>
      ))}
    </section>
  );
}
