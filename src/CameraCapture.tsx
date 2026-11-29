import { useEffect, useRef, useState } from 'react';
import { Camera } from 'lucide-react';

function cameraError(error: unknown) {
  const name = error instanceof Error || error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError')
    return 'เบราว์เซอร์ไม่ได้รับอนุญาตให้ใช้กล้อง กดไอคอนกล้องหรือแม่กุญแจที่แถบที่อยู่ แล้วอนุญาตกล้อง';
  if (name === 'NotFoundError' || name === 'OverconstrainedError')
    return 'ไม่พบกล้องในอุปกรณ์นี้ ใช้ปุ่มเลือกรูปจากเครื่องแทน';
  if (name === 'NotReadableError') return 'เปิดกล้องไม่ได้ อาจมีโปรแกรมอื่นกำลังใช้กล้องอยู่';
  return 'เปิดกล้องไม่สำเร็จ ใช้ปุ่มเลือกรูปจากเครื่องแทน';
}

function CameraDialog({
  facing,
  onCapture,
  onClose,
}: {
  facing: 'user' | 'environment';
  onCapture: (file: File) => void;
  onClose: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const [mode, setMode] = useState(facing);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    close.current?.focus();
    return () => previous?.focus?.();
  }, []);
  useEffect(() => {
    let alive = true;
    let stream: MediaStream | null = null;
    const stop = () => stream?.getTracks().forEach((track) => track.stop());
    setReady(false);
    setError('');
    async function start() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw Error('unsupported');
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: mode, width: { ideal: 3840 }, height: { ideal: 2160 } },
        });
        // The dialog may have closed while the permission prompt was still open.
        if (!alive) return stop();
        const element = video.current!;
        element.srcObject = stream;
        stream.getTracks().forEach((track) => {
          track.onended = () => {
            if (alive) setError('กล้องหยุดทำงาน กดปิดกล้องแล้วเปิดใหม่');
          };
        });
        await element.play();
      } catch (e) {
        if (alive) setError(cameraError(e));
      }
    }
    // Deferred so an effect that is immediately cleaned up (React Strict Mode) never opens the
    // device: stopping that extra stream can end the one that is actually shown.
    const timer = setTimeout(() => void start());
    return () => {
      alive = false;
      clearTimeout(timer);
      stop();
    };
  }, [mode]);
  function shoot() {
    const element = video.current!;
    const canvas = document.createElement('canvas');
    canvas.width = element.videoWidth;
    canvas.height = element.videoHeight;
    const context = canvas.getContext('2d');
    const failed = () => setError('บันทึกภาพจากกล้องไม่สำเร็จ ลองถ่ายใหม่');
    if (!context || !canvas.width || !canvas.height) return failed();
    context.drawImage(element, 0, 0);
    canvas.toBlob(
      (blob) => {
        if (!blob) return failed();
        const stamp = new Date().toISOString().replace(/\D/g, '');
        onCapture(new File([blob], `camera-${stamp}.jpg`, { type: 'image/jpeg' }));
        onClose();
      },
      'image/jpeg',
      0.92,
    );
  }
  return (
    <div
      className="modal-backdrop"
      onKeyDown={(event) => {
        if (event.key === 'Escape') onClose();
      }}
    >
      <section className="modal camera-dialog" role="dialog" aria-modal="true" aria-label="กล้อง">
        <h2>ถ่ายภาพด้วยกล้อง</h2>
        {error && <p role="alert">{error}</p>}
        {!error && !ready && <p role="status">กำลังเปิดกล้อง… ถ้ามีคำถาม ให้กดอนุญาต</p>}
        <video ref={video} playsInline muted onPlaying={() => setReady(true)} />
        <div className="confirm-actions">
          <button ref={close} type="button" className="secondary" onClick={onClose}>
            ปิดกล้อง
          </button>
          <button
            type="button"
            className="secondary"
            onClick={() => setMode(mode === 'user' ? 'environment' : 'user')}
          >
            สลับกล้องหน้า/หลัง
          </button>
          <button type="button" className="primary" disabled={!ready || !!error} onClick={shoot}>
            ถ่ายรูป
          </button>
        </div>
      </section>
    </div>
  );
}

/** A button that opens the device camera and returns one photo as a file. */
export default function CameraCapture({
  facing = 'environment',
  disabled = false,
  onCapture,
}: {
  facing?: 'user' | 'environment';
  disabled?: boolean;
  onCapture: (file: File) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="secondary" disabled={disabled} onClick={() => setOpen(true)}>
        <Camera size={16} aria-hidden="true" /> เปิดกล้องถ่ายภาพ
      </button>
      {open && !disabled && (
        <CameraDialog facing={facing} onCapture={onCapture} onClose={() => setOpen(false)} />
      )}
    </>
  );
}
