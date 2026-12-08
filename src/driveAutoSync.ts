import {
  driveConfigured,
  driveScope,
  loadGoogleIdentity,
  requestGoogleToken,
  verifyDriveAccount,
  generateDriveIds,
  ensureDriveFolder,
  uploadOriginal,
  DriveError,
} from './drive';
import { driveBackendConfigured, restoreDriveConnection } from './driveBackend';
import { getDriveSession, saveDriveSession } from './driveSession';
import {
  getFolders,
  putFolders,
  listUploads,
  putUpload,
  processUpload,
  withUploadLock,
  type UploadRecord,
} from './uploads';
import { getSessionIdentity, resolveDriveFolders, saveDocumentMetadata } from './firebase';
import { workspaceMatches } from './workspaceIdentity';
import { ensureEvidenceFolder } from './evidenceFolders';

export interface DriveAutoSyncOutcome {
  status: 'success' | 'failure' | 'skipped';
  connected: boolean;
  uploaded: number;
  failed: number;
  pending: number;
  message: string;
}

const outcome = (
  partial: Partial<DriveAutoSyncOutcome> & { message: string },
): DriveAutoSyncOutcome => ({
  status: 'failure',
  connected: false,
  uploaded: 0,
  failed: 0,
  pending: 0,
  ...partial,
});

async function pendingCount(owner: string) {
  return (await listUploads(owner)).filter((item) => item.status !== 'synced').length;
}

// Silent Drive connection plus a queue drain right after a successful login.
// It reuses the exact per-file pipeline of the Drive page (prepare → upload →
// metadata → save); nothing here marks a pending local record as verified cloud
// data, and failures leave the record queued with its own error.
export async function autoSyncDriveOnLogin(
  owner: string,
  projectName: (id: string) => string,
  online: boolean,
): Promise<DriveAutoSyncOutcome> {
  const user = getSessionIdentity();
  if (!user || !workspaceMatches(owner, user.uid))
    return outcome({
      status: 'skipped',
      message: 'ยังไม่ได้เข้าสู่ระบบบัญชีที่ตรงกับพื้นที่ทำงาน',
    });
  if (!driveConfigured)
    return outcome({ status: 'skipped', message: 'ยังไม่ได้ตั้งค่า Google Drive สำหรับแอปนี้' });
  if (owner === 'local')
    return outcome({ status: 'skipped', message: 'โหมดในเครื่องไม่มีการซิงก์ Google Drive' });
  if (!online)
    return outcome({
      message: 'ออฟไลน์ — ยังไม่ได้ซิงก์ Google Drive ไฟล์รอส่งยังอยู่ในเครื่อง',
      pending: await pendingCount(owner),
    });

  try {
    await loadGoogleIdentity();
  } catch (error) {
    return outcome({
      message: `โหลดการเชื่อมต่อ Google ไม่สำเร็จ: ${(error as Error).message}`,
      pending: await pendingCount(owner),
    });
  }

  if (!getDriveSession(owner))
    try {
      // Silent authorization only: the token client uses prompt:'' (no consent
      // window when a grant already exists) and the backend renews server-side.
      const auth = driveBackendConfigured
        ? await restoreDriveConnection(false)
        : await requestGoogleToken(user.email, [driveScope], 'Google Drive');
      await verifyDriveAccount(auth.token, user.email);
      saveDriveSession(owner, auth);
    } catch (error) {
      return outcome({
        message: `เชื่อมต่อ Google Drive ไม่สำเร็จ: ${(error as Error).message}`,
        pending: await pendingCount(owner),
      });
    }

  const token = () => {
    const session = getDriveSession(owner);
    if (!session || session.expiresAt <= Date.now())
      // A mid-run expiry surfaces as a reconnectable failure, like the Drive page.
      throw new DriveError(401);
    return session.token;
  };

  // Mirrors ensureProjectFolders on the Drive page without its panel state.
  async function ensureProjectFolders(projectId: string) {
    const name = projectName(projectId);
    if (!name?.trim())
      throw Error('ไม่พบชื่อโครงการในเครื่อง กรุณาตรวจข้อมูลโครงการก่อนสร้างโฟลเดอร์');
    const access = token();
    let folders = await getFolders(owner);
    if (!folders) {
      const ids = await generateDriveIds(access, 2);
      const shared = await resolveDriveFolders(owner, 'root', {
        rootId: ids[0],
        projectsId: ids[1],
      });
      folders = { rootId: shared.rootId, projectsId: shared.projectsId, projects: {} };
      await putFolders(owner, folders);
    }
    await ensureDriveFolder(access, folders.rootId, 'Khok Kloi Construction Management');
    await ensureDriveFolder(access, folders.projectsId, 'Projects', folders.rootId);
    let projectFolders = folders.projects[projectId];
    if (!projectFolders) {
      const ids = await generateDriveIds(access, 2);
      const shared = await resolveDriveFolders(owner, projectId, {
        projectId: ids[0],
        documentsId: ids[1],
      });
      projectFolders = { projectId: shared.projectId, documentsId: shared.documentsId };
      folders = {
        ...folders,
        projects: { ...folders.projects, [projectId]: projectFolders },
      };
      await putFolders(owner, folders);
    }
    await ensureDriveFolder(
      access,
      projectFolders.projectId,
      name.trim(),
      folders.projectsId,
      true,
    );
    await ensureDriveFolder(
      access,
      projectFolders.documentsId,
      'Documents',
      projectFolders.projectId,
    );
    return projectFolders;
  }
  const prepare = async (record: UploadRecord): Promise<UploadRecord> => {
    const projectFolders = await ensureProjectFolders(record.projectId);
    const driveId = record.driveId || (await generateDriveIds(token(), 1))[0];
    const folderId =
      record.folderId || (await ensureEvidenceFolder(token(), record, projectFolders.documentsId));
    return { ...record, driveId, folderId };
  };

  let uploaded = 0,
    failed = 0;
  try {
    await withUploadLock(owner, async () => {
      token();
      const work = (await listUploads(owner)).filter((item) => item.status !== 'synced');
      for (const item of work) {
        try {
          await processUpload(item, {
            prepare,
            upload: async (record, update) => uploadOriginal(token(), record, update),
            metadata: (record) => saveDocumentMetadata(owner, record),
            save: (record) => putUpload(record),
          });
          uploaded++;
        } catch (error) {
          failed++;
          if (error instanceof DriveError && error.status === 401) throw error;
        }
      }
    });
  } catch (error) {
    return outcome({
      connected: Boolean(getDriveSession(owner)),
      uploaded,
      failed,
      pending: await pendingCount(owner),
      message: `ซิงก์ Google Drive ไม่สำเร็จ: ${(error as Error).message} ไฟล์ที่ยังไม่สำเร็จอยู่ในคิวตามเดิม`,
    });
  }
  const pending = await pendingCount(owner);
  if (failed)
    return outcome({
      connected: true,
      uploaded,
      failed,
      pending,
      message: `ซิงก์ไม่สำเร็จบางส่วน · อัปโหลดได้ ${uploaded} ไฟล์ ไม่สำเร็จ ${failed} ไฟล์ (ยังอยู่ในคิว กดประมวลผลคิวที่หน้า Drive ได้)`,
    });
  return {
    status: 'success',
    connected: true,
    uploaded,
    failed: 0,
    pending,
    message: uploaded
      ? `ซิงก์สำเร็จ · อัปโหลด ${uploaded} ไฟล์ขึ้น Google Drive แล้ว`
      : 'ซิงก์สำเร็จ · เชื่อมต่อ Google Drive แล้ว ไม่มีไฟล์รอส่ง',
  };
}
