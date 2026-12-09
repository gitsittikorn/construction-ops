import { Blob as NodeBlob } from 'node:buffer';
import { openLocalDatabase } from '../storage';
import { putUpload, listUploads, type UploadRecord } from '../uploads';
import { legacyDriveFiles, recoverDriveOriginals } from '../driveRecovery';

const record = (owner: string, extra: Partial<UploadRecord> = {}): UploadRecord => ({
  id: crypto.randomUUID(),
  owner,
  projectId: 'p',
  tripId: '',
  name: 'photo.png',
  mimeType: 'image/png',
  size: 7,
  createdAt: new Date().toISOString(),
  status: 'synced',
  driveId: 'legacy-drive-id',
  folderId: 'folder',
  error: '',
  ...extra,
});

it('lists only Drive-only originals that can still be verified and downloaded', async () => {
  const owner = crypto.randomUUID();
  const db = await openLocalDatabase();
  await db.put('uploads', {
    ...record(owner),
    blob: new NodeBlob(['bytes'], { type: 'image/png' }),
  });
  await db.put('uploads', record(owner, { id: 'no-folder', folderId: '' }));
  await db.put('uploads', record(owner, { id: 'not-synced', status: 'pending' }));
  await db.put('uploads', record(owner, { id: 'other', owner: 'someone-else' }));
  const good = record(owner, { id: 'recoverable' });
  await db.put('uploads', good);
  db.close();
  const files = await legacyDriveFiles(owner);
  expect(files.map((file) => file.id)).toEqual(['recoverable']);
});

it('downloads every legacy original back into the device and reports failures per file', async () => {
  const owner = crypto.randomUUID();
  const first = record(owner),
    second = record(owner);
  await putUpload(first);
  await putUpload(second);
  let expiry = 0;
  const result = await recoverDriveOriginals(owner, 'user@example.com', {
    token: vi.fn(async () => {
      expiry++;
      return { token: `token-${expiry}`, expiresAt: Date.now() + 60000 };
    }),
    download: vi.fn(async (token: string, item: UploadRecord) => {
      if (item.id === second.id) throw Error('ไม่พบต้นฉบับใน Drive');
      expect(token).toBe('token-1');
      return new NodeBlob(['recover'], { type: 'image/png' }) as unknown as Blob;
    }),
  });
  expect(result.recovered).toEqual([first.id]);
  expect(result.failed).toEqual([{ name: second.name, reason: 'ไม่พบต้นฉบับใน Drive' }]);
  const stored = await listUploads(owner);
  expect(await stored.find((item) => item.id === first.id)!.blob!.text()).toBe('recover');
  expect(stored.find((item) => item.id === second.id)!.blob).toBeUndefined();
  // Recovered files leave the legacy list immediately.
  expect((await legacyDriveFiles(owner)).map((item) => item.id)).toEqual([second.id]);
});

it('rejects a downloaded original whose bytes do not match the stored record', async () => {
  const owner = crypto.randomUUID();
  const item = record(owner);
  await putUpload(item);
  const result = await recoverDriveOriginals(owner, 'user@example.com', {
    token: vi.fn(async () => ({ token: 't', expiresAt: Date.now() + 60000 })),
    download: vi.fn(
      async () => new NodeBlob(['mismatch!'], { type: 'image/png' }) as unknown as Blob,
    ),
  });
  expect(result.recovered).toEqual([]);
  expect(result.failed[0].reason).toContain('ไม่ตรงกับต้นฉบับ');
});
