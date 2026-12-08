import { describe, it, expect, vi, beforeEach } from 'vitest';

const state = vi.hoisted(() => ({
  configured: true,
  backend: false,
  online: true,
  identity: { uid: 'uid-1', email: 'a@company.com' } as { uid: string; email: string } | null,
  session: null as null | { token: string; expiresAt: number },
  savedSession: null as null | { token: string; expiresAt: number },
  tokenGrant: null as null | Promise<{ token: string; expiresAt: number }>,
  restored: null as null | { token: string; expiresAt: number },
  restoreCalls: 0,
  tokenCalls: 0,
  identityLoads: 0,
  verifyReject: null as null | Error,
  uploads: [] as import('../uploads').UploadRecord[],
  folders: undefined as undefined | import('../uploads').DriveFolders,
  metadataCalls: 0,
  uploadCalls: 0,
  uploadFailMode: null as null | 'first' | 'all401',
}));
vi.mock('../drive', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../drive')>();
  return {
    ...actual,
    get driveConfigured() {
      return state.configured;
    },
    loadGoogleIdentity: async () => {
      state.identityLoads++;
    },
    requestGoogleToken: () => {
      state.tokenCalls++;
      return (
        state.tokenGrant ??
        Promise.reject(new Error('ไม่ได้รับสิทธิ์ Google Drive กรุณาอนุญาตการเข้าถึงไฟล์'))
      );
    },
    verifyDriveAccount: async () => {
      if (state.verifyReject) throw state.verifyReject;
    },
    generateDriveIds: async (_token: string, count: number) =>
      Array.from({ length: count }, (_value, index) => `drive-id-${index}`),
    ensureDriveFolder: async () => {},
    uploadOriginal: async () => {
      state.uploadCalls++;
      if (state.uploadFailMode === 'first' && state.uploadCalls === 1)
        throw new actual.DriveError(500);
      if (state.uploadFailMode === 'all401' && state.uploadCalls === 1)
        throw new actual.DriveError(401);
    },
  };
});
vi.mock('../driveBackend', () => ({
  get driveBackendConfigured() {
    return state.backend;
  },
  restoreDriveConnection: () => {
    state.restoreCalls++;
    if (!state.restored) throw Error('backend ยังไม่มีการเชื่อมต่อ');
    return Promise.resolve(state.restored);
  },
  exchangeDriveCode: vi.fn(),
  disconnectDriveBackend: vi.fn(),
  DriveBackendError: class extends Error {},
}));
vi.mock('../driveSession', () => ({
  getDriveSession: () => state.session,
  saveDriveSession: (_owner: string, session: { token: string; expiresAt: number }) => {
    state.savedSession = session;
    state.session = session;
  },
  clearDriveSession: vi.fn(),
  clearDriveSessionsExcept: vi.fn(),
  clearDriveSessions: vi.fn(),
}));
vi.mock('../uploads', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../uploads')>();
  return {
    ...actual,
    withUploadLock: (_owner: string, task: () => Promise<void>) => task(),
    listUploads: async () => state.uploads.map((item) => ({ ...item })),
    putUpload: async (record: import('../uploads').UploadRecord) => {
      const index = state.uploads.findIndex((item) => item.id === record.id);
      if (index >= 0) state.uploads[index] = record;
    },
    getFolders: async () => state.folders,
    putFolders: async (_owner: string, value: import('../uploads').DriveFolders) => {
      state.folders = value;
    },
  };
});
vi.mock('../firebase', () => ({
  getSessionIdentity: () => state.identity,
  resolveDriveFolders: async (_owner: string, _scope: string, value: unknown) => value,
  saveDocumentMetadata: async () => {
    state.metadataCalls++;
  },
}));
vi.mock('../workspaceIdentity', () => ({
  workspaceMatches: (owner: string, uid: string) => owner === uid,
}));
vi.mock('../evidenceFolders', () => ({
  ensureEvidenceFolder: async () => 'documents-folder-id',
}));

import { autoSyncDriveOnLogin } from '../driveAutoSync';

const projectName = (id: string) => (id === 'p1' ? 'Site' : '');
function pendingUpload(id: string) {
  return {
    id,
    owner: 'uid-1',
    projectId: 'p1',
    tripId: 't1',
    name: `${id}.jpg`,
    mimeType: 'image/jpeg',
    size: 10,
    createdAt: '2026-12-08T00:00:00Z',
    status: 'pending',
    driveId: '',
    folderId: '',
    error: '',
  } as import('../uploads').UploadRecord;
}
const validSession = { token: 'token-1', expiresAt: Date.now() + 3600_000 };
beforeEach(() => {
  Object.assign(state, {
    configured: true,
    backend: false,
    online: true,
    identity: { uid: 'uid-1', email: 'a@company.com' },
    session: null,
    savedSession: null,
    tokenGrant: null,
    restored: null,
    restoreCalls: 0,
    tokenCalls: 0,
    identityLoads: 0,
    verifyReject: null,
    uploads: [],
    folders: undefined,
    metadataCalls: 0,
    uploadCalls: 0,
    uploadFailMode: null,
  });
});

describe('drive auto-sync on login', () => {
  it('skips without touching Google when the app, account or mode cannot sync', async () => {
    state.configured = false;
    expect((await autoSyncDriveOnLogin('uid-1', projectName, true)).status).toBe('skipped');
    state.configured = true;
    state.identity = null;
    expect((await autoSyncDriveOnLogin('uid-1', projectName, true)).status).toBe('skipped');
    state.identity = { uid: 'uid-1', email: 'a@company.com' };
    expect((await autoSyncDriveOnLogin('local', projectName, true)).status).toBe('skipped');
    expect(state.identityLoads).toBe(0);
  });
  it('reports an offline failure with the queued file count and no Google calls', async () => {
    state.online = false;
    state.uploads = [pendingUpload('a'), pendingUpload('b')];
    const result = await autoSyncDriveOnLogin('uid-1', projectName, false);
    expect(result.status).toBe('failure');
    expect(result.message).toContain('ออฟไลน์');
    expect(result.pending).toBe(2);
    expect(state.identityLoads).toBe(0);
    expect(state.uploads[0].status).toBe('pending');
  });
  it('connects silently, uploads every queued file through the real pipeline and reports success', async () => {
    state.uploads = [pendingUpload('a'), pendingUpload('b')];
    state.tokenGrant = Promise.resolve(validSession);
    const result = await autoSyncDriveOnLogin('uid-1', projectName, true);
    expect(result).toMatchObject({ status: 'success', connected: true, uploaded: 2, failed: 0 });
    expect(result.message).toContain('อัปโหลด 2 ไฟล์');
    expect(state.tokenCalls).toBe(1);
    expect(state.savedSession).toEqual(validSession);
    expect(state.metadataCalls).toBe(2);
    expect(state.uploads.map((item) => item.status)).toEqual(['synced', 'synced']);
    expect(state.uploads[0].driveId).toBe('drive-id-0');
  });
  it('keeps everything untouched and reports failure when no prior grant exists', async () => {
    state.uploads = [pendingUpload('a')];
    const result = await autoSyncDriveOnLogin('uid-1', projectName, true);
    expect(result.status).toBe('failure');
    expect(result.message).toContain('เชื่อมต่อ Google Drive ไม่สำเร็จ');
    expect(result.pending).toBe(1);
    expect(state.savedSession).toBeNull();
    expect(state.uploads[0].status).toBe('pending');
  });
  it('does not save a session when the Drive account differs from the login', async () => {
    state.tokenGrant = Promise.resolve(validSession);
    state.verifyReject = Error('กรุณาเชื่อม Drive ด้วยบัญชีเดียวกับที่เข้าสู่ระบบ');
    const result = await autoSyncDriveOnLogin('uid-1', projectName, true);
    expect(result.status).toBe('failure');
    expect(result.message).toContain('บัญชีเดียวกับที่เข้าสู่ระบบ');
    expect(state.savedSession).toBeNull();
  });
  it('reuses an existing session without asking Google for a new token', async () => {
    state.session = validSession;
    state.uploads = [pendingUpload('a')];
    const result = await autoSyncDriveOnLogin('uid-1', projectName, true);
    expect(result.status).toBe('success');
    expect(state.tokenCalls).toBe(0);
    expect(state.identityLoads).toBe(1);
  });
  it('renews through the backend silently when configured instead of the browser flow', async () => {
    state.backend = true;
    state.restored = validSession;
    state.uploads = [];
    const result = await autoSyncDriveOnLogin('uid-1', projectName, true);
    expect(result.status).toBe('success');
    expect(result.message).toContain('ไม่มีไฟล์รอส่ง');
    expect(state.restoreCalls).toBe(1);
    expect(state.tokenCalls).toBe(0);
  });
  it('reports a partial failure and leaves failed files queued, never marked synced', async () => {
    state.session = validSession;
    state.uploads = [pendingUpload('a'), pendingUpload('b')];
    state.uploadFailMode = 'first';
    const result = await autoSyncDriveOnLogin('uid-1', projectName, true);
    expect(result).toMatchObject({ status: 'failure', uploaded: 1, failed: 1, pending: 1 });
    expect(result.message).toContain('ไม่สำเร็จบางส่วน');
    expect(state.uploads[0].status).toBe('error');
    expect(state.uploads[1].status).toBe('synced');
  });
  it('stops the run on an expired token and leaves the rest of the queue pending', async () => {
    state.session = validSession;
    state.uploads = [pendingUpload('a'), pendingUpload('b'), pendingUpload('c')];
    state.uploadFailMode = 'all401';
    const result = await autoSyncDriveOnLogin('uid-1', projectName, true);
    expect(result.status).toBe('failure');
    expect(result.message).toContain('สิทธิ์ Drive หมดอายุ');
    expect(result.uploaded).toBe(0);
    expect(state.uploads.map((item) => item.status)).toEqual(['error', 'pending', 'pending']);
  });
});
