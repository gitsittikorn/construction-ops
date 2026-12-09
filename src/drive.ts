import type { UploadRecord } from './uploads';
import { withDeadline } from './async';

// Read-only Google Drive access, kept solely for the one-time recovery of legacy evidence files
// whose bytes exist only on Drive (uploaded before originals were kept in the device). Uploading,
// folder management and the token backend are gone; the app itself never touches Drive.
export const driveScope = 'https://www.googleapis.com/auth/drive.file';
export const driveConfigured = Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID);
function oauthFailure(code?: string) {
  return code === 'origin_mismatch'
    ? `Google ไม่อนุญาต URL นี้ (origin_mismatch) ให้ผู้ดูแลเพิ่ม ${window.location.origin} ใน Authorized JavaScript origins ของ OAuth Client ID ที่แอปใช้`
    : 'ไม่ได้รับสิทธิ์ Google Drive กรุณาอนุญาตการเข้าถึงไฟล์';
}
interface TokenResponse {
  access_token?: string;
  expires_in?: number;
  scope?: string;
  error?: string;
}
interface OAuthClient {
  requestAccessToken: (options: { prompt: string }) => void;
}
interface GoogleIdentity {
  accounts: {
    oauth2: {
      initTokenClient: (options: {
        client_id: string;
        scope: string;
        hint: string;
        include_granted_scopes: boolean;
        callback: (response: TokenResponse) => void;
        error_callback: () => void;
      }) => OAuthClient;
    };
  };
}
declare global {
  interface Window {
    google?: GoogleIdentity;
  }
}
let library: Promise<void> | undefined;
export function loadGoogleIdentity() {
  if (window.google) return Promise.resolve();
  if (library) return library;
  library = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    const timer = setTimeout(() => {
      script.remove();
      library = undefined;
      reject(Error('โหลด Google ไม่สำเร็จ กรุณาลองใหม่'));
    }, 15000);
    script.onload = () => {
      clearTimeout(timer);
      if (window.google) resolve();
      else {
        library = undefined;
        reject(Error('Google Identity ไม่พร้อมใช้งาน'));
      }
    };
    script.onerror = () => {
      clearTimeout(timer);
      script.remove();
      library = undefined;
      reject(Error('โหลด Google ไม่สำเร็จ กรุณาตรวจสอบอินเทอร์เน็ต'));
    };
    document.head.appendChild(script);
  });
  return library;
}
export async function requestDriveToken(
  email: string,
  additionalScopes: string[] = [],
): Promise<{ token: string; expiresAt: number }> {
  if (!driveConfigured || !window.google)
    return Promise.reject(Error('Google Drive ยังไม่พร้อม กรุณาตรวจสอบ Client ID และการเชื่อมต่อ'));
  await loadGoogleIdentity();
  return requestGoogleToken(email, [driveScope, ...additionalScopes], 'Google Drive');
}
export function requestGoogleToken(email: string, scopes: string[], service: string) {
  if (!driveConfigured || !window.google)
    return Promise.reject(Error(`${service} ยังไม่พร้อม กรุณาตรวจสอบ Client ID และการเชื่อมต่อ`));
  return withDeadline(
    new Promise<{ token: string; expiresAt: number }>((resolve, reject) => {
      const client = window.google!.accounts.oauth2.initTokenClient({
        client_id: import.meta.env.VITE_GOOGLE_CLIENT_ID,
        scope: scopes.join(' '),
        hint: email,
        include_granted_scopes: false,
        callback: (response) => {
          if (
            response.error ||
            !response.access_token ||
            !scopes.every((scope) =>
              response.scope
                ?.split(' ')
                .map((value) =>
                  value === 'email' ? 'https://www.googleapis.com/auth/userinfo.email' : value,
                )
                .includes(scope),
            ) ||
            !Number.isFinite(Number(response.expires_in)) ||
            Number(response.expires_in) <= 60
          ) {
            reject(
              Error(
                response.error === 'origin_mismatch'
                  ? oauthFailure(response.error)
                  : `ไม่ได้รับสิทธิ์ ${service} ครบ กรุณาเชื่อมต่อและอนุญาตสิทธิ์ที่ร้องขอ`,
              ),
            );
            return;
          }
          resolve({
            token: response.access_token,
            expiresAt: Date.now() + Number(response.expires_in) * 1000 - 60000,
          });
        },
        error_callback: () => reject(Error('หน้าต่างเชื่อมต่อถูกปิดหรือถูกบล็อก กรุณาลองใหม่')),
      });
      client.requestAccessToken({ prompt: '' });
    }),
    90000,
    `รอการอนุญาต ${service} นานเกินไป กรุณาปิดหน้าต่างเดิมแล้วกดเชื่อมต่ออีกครั้ง`,
  );
}
const base = 'https://www.googleapis.com/drive/v3';
export class DriveError extends Error {
  constructor(public status: number) {
    super(
      status === 401
        ? 'สิทธิ์ Drive หมดอายุ กรุณากดเชื่อมต่ออีกครั้ง'
        : status === 403
          ? 'Drive ไม่อนุญาต กรุณาตรวจสอบ API และสิทธิ์บัญชี'
          : `Google Drive ตอบกลับผิดพลาด (${status})`,
    );
  }
}
async function call(token: string, path: string, init: RequestInit = {}) {
  const response = await fetch(base + path, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, ...init.headers },
    signal: AbortSignal.timeout(60000),
  });
  if (!response.ok) throw new DriveError(response.status);
  return response;
}
export interface DriveFile {
  id: string;
  name?: string;
  size?: string;
  mimeType: string;
  trashed?: boolean;
  parents?: string[];
  appProperties?: Record<string, string>;
}
export async function getDriveFile(token: string, id: string): Promise<DriveFile | null> {
  try {
    return await (
      await call(
        token,
        `/files/${encodeURIComponent(id)}?fields=id,name,size,mimeType,trashed,parents,appProperties`,
      )
    ).json();
  } catch (error) {
    if (error instanceof DriveError && error.status === 404) return null;
    throw error;
  }
}
export function validateUploadedFile(file: DriveFile, record: UploadRecord) {
  if (
    file.trashed ||
    file.id !== record.driveId ||
    Number(file.size) !== record.size ||
    file.mimeType !== record.mimeType ||
    !file.parents?.includes(record.folderId)
  )
    throw Error('ผลตรวจไม่ตรงกับไฟล์ต้นฉบับ กรุณาตรวจสอบ');
}
export async function downloadOriginal(token: string, id: string): Promise<Blob> {
  return (await call(token, `/files/${encodeURIComponent(id)}?alt=media`)).blob();
}
export async function downloadVerifiedOriginal(token: string, record: UploadRecord): Promise<Blob> {
  if (record.status !== 'synced' || !record.driveId || !record.folderId)
    throw Error('ต้องมีข้อมูลอัปโหลดที่ยืนยันแล้วก่อนกู้คืนต้นฉบับ');
  const file = await getDriveFile(token, record.driveId);
  if (!file) throw Error('ไม่พบต้นฉบับใน Drive ข้อมูลในเครื่องยังอยู่');
  validateUploadedFile(file, record);
  const blob = await downloadOriginal(token, record.driveId);
  if (blob.size !== record.size || blob.type.split(';')[0] !== record.mimeType)
    throw Error('ไฟล์ที่ดาวน์โหลดไม่ตรงกับต้นฉบับ กรุณาลองใหม่');
  return blob;
}
