import { useEffect, useRef } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import type { DriveAutoSyncOutcome } from './driveAutoSync';

export default function DriveSyncDialog({
  outcome,
  running,
  onClose,
}: {
  outcome: DriveAutoSyncOutcome | null;
  running: boolean;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  const success = outcome?.status === 'success';
  return (
    <dialog
      ref={dialog}
      className="modal padded drive-sync-dialog"
      aria-labelledby="drive-sync-title"
      aria-describedby="drive-sync-description"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      {running || !outcome ? (
        <>
          <h2 id="drive-sync-title">กำลังซิงก์ Google Drive อัตโนมัติ</h2>
          <p id="drive-sync-description">
            กำลังตรวจสิทธิ์และส่งไฟล์ที่รออัปโหลดขึ้น Google Drive อยู่เบื้องหลัง
          </p>
          <p>กดซ่อนได้หากต้องการใช้งานทันที ระบบจะแจ้งผลอีกครั้งเมื่อซิงก์เสร็จ</p>
          <div className="drive-actions">
            <button className="secondary" onClick={onClose}>
              ซ่อนระหว่างซิงก์
            </button>
          </div>
        </>
      ) : (
        <>
          <h2 id="drive-sync-title" className={success ? 'dialog-success' : 'dialog-error'}>
            {success ? (
              <CheckCircle2 size={20} aria-hidden="true" />
            ) : (
              <XCircle size={20} aria-hidden="true" />
            )}
            {success ? 'ซิงก์ Google Drive สำเร็จ' : 'ซิงก์ Google Drive ไม่สำเร็จ'}
          </h2>
          <p id="drive-sync-description" role={success ? 'status' : 'alert'}>
            {outcome.message}
          </p>
          {outcome.pending > 0 && (
            <p>
              มีไฟล์ {outcome.pending} ไฟล์รอส่งอยู่ในเครื่อง — ยังไม่ถือว่าบันทึกบนคลาวด์แล้ว
              สามารถกดประมวลผลคิวซ้ำได้ที่หน้า Google Drive
            </p>
          )}
          <div className="drive-actions">
            <button className="primary" autoFocus onClick={onClose}>
              รับทราบ
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}
