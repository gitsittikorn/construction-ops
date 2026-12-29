import { listUploads, putUpload, type UploadRecord } from './uploads';
import { downloadVerifiedOriginal, requestDriveToken } from './drive';

/**
 * Legacy evidence files whose bytes exist only on Google Drive: uploaded before the app started
 * keeping local originals. Offered once in the backup menu until every file is back in the device.
 */
export async function legacyDriveFiles(owner: string): Promise<UploadRecord[]> {
  const files = await listUploads(owner);
  return files.filter(
    (record) =>
      record.status === 'synced' && record.driveId && !record.blob && record.folderId !== '',
  );
}

export interface DriveRecoveryResult {
  recovered: string[];
  failed: { name: string; reason: string }[];
}

/** Downloads every Drive-only original back into the device so JSON backups carry its bytes. */
export async function recoverDriveOriginals(
  owner: string,
  email: string,
  dependencies: {
    token?: (email: string) => Promise<{ token: string; expiresAt: number }>;
    download?: (token: string, record: UploadRecord) => Promise<Blob>;
  } = {},
) {
  const token = dependencies.token ?? ((value: string) => requestDriveToken(value));
  const download = dependencies.download ?? downloadVerifiedOriginal;
  const result: DriveRecoveryResult = { recovered: [], failed: [] };
  const files = await legacyDriveFiles(owner);
  if (!files.length) return result;
  let session = await token(email);
  for (const record of files) {
    try {
      if (Date.now() >= session.expiresAt) session = await token(email);
      const blob = await download(session.token, record);
      if (blob.size !== record.size || blob.type.split(';')[0] !== record.mimeType)
        throw Error('ไฟล์ที่ดาวน์โหลดไม่ตรงกับต้นฉบับ');
      await putUpload({ ...record, blob });
      result.recovered.push(record.id);
    } catch (error) {
      result.failed.push({
        name: record.name,
        reason: error instanceof Error ? error.message : 'ดาวน์โหลดไม่สำเร็จ',
      });
    }
  }
  return result;
}
