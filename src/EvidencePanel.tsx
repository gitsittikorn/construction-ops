import { useEffect, useRef, useState } from 'react';
import type { Data } from './models';
import type { DailySession, DailyRow } from './workspaceModels';
import { evidenceFor, verificationState, dailyRowVolume } from './daily';
import { managesBusiness } from './workspaceIdentity';
import { confirmRow, storageWarning } from './evidence';
import { listUploads, type UploadRecord } from './uploads';
import { workTimestamp, displayDate } from './domain';
import SignaturePad from './SignaturePad';
import CameraCapture from './CameraCapture';
import { connectionMessage } from './async';
import { readCachedOriginal } from './documentCache';

function Preview({ file, name }: { file: Blob; name: string }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const value = URL.createObjectURL(file);
    setUrl(value);
    return () => URL.revokeObjectURL(value);
  }, [file]);
  return <img className="evidence-preview" src={url} alt={name} />;
}
export default function EvidencePanel({
  owner,
  data,
  session,
  row,
}: {
  owner: string;
  data: Data;
  session: DailySession;
  row: DailyRow;
}) {
  const lock = useRef(false);
  const [photo, setPhoto] = useState<File | null>(null),
    [redo, setRedo] = useState(false),
    [uploads, setUploads] = useState<UploadRecord[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [warning, setWarning] = useState('');
  const [originals, setOriginals] = useState<{ owner: string; files: Record<string, Blob> }>({
    owner,
    files: {},
  });
  useEffect(() => {
    let alive = true;
    const refresh = () => {
      void listUploads(owner)
        .then(async (files) => {
          const cached = await Promise.all(
            files.map(async (file) => [file.id, await readCachedOriginal(owner, file)] as const),
          );
          if (alive) {
            setUploads(files);
            setOriginals({
              owner,
              files: Object.fromEntries(
                cached.filter((entry): entry is readonly [string, Blob] => entry[1] !== null),
              ),
            });
          }
        })
        .catch((error) => {
          if (alive) setError(connectionMessage(error));
        });
    };
    refresh();
    window.addEventListener('construction-uploads-changed', refresh);
    const timer = setInterval(refresh, 3000);
    void storageWarning()
      .then(setWarning)
      .catch(() => {});
    return () => {
      alive = false;
      clearInterval(timer);
      window.removeEventListener('construction-uploads-changed', refresh);
    };
  }, [owner, data]);
  const current = evidenceFor(data, session, row).at(-1);
  const files =
    current?.recordType === 'evidence'
      ? current.body.files
          .map((f) => uploads.find((u) => u.id === f.uploadId))
          .filter((u): u is UploadRecord => !!u)
      : [];
  const verified = verificationState(session, row) === 'VERIFIED';
  const canVerify = managesBusiness(owner);
  const closed = session.body.state === 'closed';
  const saved = files.some((f) => f.category === 'signature') && files.length > 1;
  const driver = data.masters.find((m) => m.id === row.driverId)?.name;
  const truck = data.masters.find((m) => m.id === row.truckId)?.name;
  const capturing = !!row.driverId && !closed && ((!verified && !saved) || redo);
  async function confirm(proof?: { photo: File; signature: File }) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await confirmRow(owner, session.id, row.id, proof);
      setPhoto(null);
      setRedo(false);
      setNotice(canVerify ? 'ยืนยันเรียบร้อย' : 'บันทึกรูปและลายเซ็นแล้ว รอผู้จัดการยืนยัน');
    } catch (e) {
      setError(connectionMessage(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <section className="panel padded content-stack" aria-label="หลักฐานประจำรถ">
      <h2>ยืนยันงาน {truck}</h2>
      <p>
        {driver ?? 'ยังไม่ระบุคนขับ'} · {displayDate(session.body.date)} · {row.tripCount} เที่ยว ·{' '}
        {dailyRowVolume(row)} m³
      </p>
      {verified && <p role="status">✓ รถคันนี้ยืนยันแล้ว</p>}
      {warning && <p role="alert">{warning}</p>}
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {!row.driverId && <p role="alert">กดแก้ไขที่แถวรถ แล้วเลือกคนขับก่อน</p>}
      {!verified && saved && canVerify && !closed && (
        <button className="primary" disabled={busy} onClick={() => void confirm()}>
          ยืนยันจากรูปและลายเซ็นที่บันทึกไว้
        </button>
      )}
      {(verified || saved) && !redo && !closed && (
        <button className="secondary" onClick={() => setRedo(true)}>
          ถ่ายรูปและเซ็นใหม่
        </button>
      )}
      {capturing && (
        <>
          <h3>1. ถ่ายรูป</h3>
          <CameraCapture disabled={busy} onCapture={setPhoto} />
          <label>
            หรือเลือกรูปจากเครื่อง
            <input
              aria-label="เลือกหลักฐานจากแกลเลอรี"
              type="file"
              accept="image/*"
              disabled={busy}
              onChange={(e) => setPhoto(e.target.files?.[0] ?? null)}
            />
          </label>
          {photo && <Preview file={photo} name={photo.name} />}
          <h3>2. ให้คนขับเซ็น แล้วกดยืนยัน</h3>
          <SignaturePad
            className="primary"
            saveLabel={canVerify ? 'ยืนยันงาน' : 'บันทึกรูปและลายเซ็น'}
            disabled={busy}
            onSave={async (signature) => {
              if (!photo) throw Error('ถ่ายรูปหรือเลือกรูปก่อนยืนยัน');
              await confirm({ photo, signature });
            }}
          />
        </>
      )}
      {current?.recordType === 'evidence' && current.body.signature && (
        <p>
          ผู้ลงลายเซ็น: {current.body.signature.signerName} ·{' '}
          {workTimestamp(current.body.signature.signedAt)}
        </p>
      )}
      {files.map((f) => (
        <div key={f.id}>
          {(f.blob || (originals.owner === owner && originals.files[f.id])) && (
            <Preview file={f.blob ?? originals.files[f.id]} name={`ภาพที่บันทึก ${f.name}`} />
          )}
          <p>
            {f.name} ·{' '}
            {f.status === 'synced'
              ? 'เก็บในเครื่องแล้ว (มีสำเนาบน Google Drive)'
              : f.status === 'error'
                ? f.error
                : 'เก็บในเครื่องแล้ว · อยู่ในข้อมูลสำรอง JSON'}{' '}
            {f.status === 'synced' && (
              <a
                href={`https://drive.google.com/file/d/${encodeURIComponent(f.driveId)}/view`}
                target="_blank"
                rel="noopener noreferrer"
              >
                เปิดสำเนาบน Google Drive
              </a>
            )}
          </p>
        </div>
      ))}
    </section>
  );
}
