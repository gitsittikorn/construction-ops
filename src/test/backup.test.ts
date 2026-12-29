import { exportLocalBackup } from '../backup';
import { readBlobBytes } from '../files';
import { openLocalDatabase, persistData, updateData } from '../storage';
import { fixture } from './syncFixtures';
import { Blob as NodeBlob } from 'node:buffer';

it('exports an account-scoped consistent backup including pending file bytes and migration source', async () => {
  const owner = crypto.randomUUID(),
    data = fixture();
  await persistData(owner, data);
  await updateData(owner, (previous) => previous);
  const db = await openLocalDatabase();
  const file = {
    id: crypto.randomUUID(),
    owner,
    name: 'scan.png',
    mimeType: 'image/png',
    blob: new NodeBlob(['original bytes'], { type: 'image/png' }),
    status: 'pending',
  };
  await db.put('uploads', file);
  await db.put('uploads', { ...file, id: crypto.randomUUID(), owner: 'other', blob: undefined });
  await db.put('driveSettings', { rootId: 'folder', projects: {} }, owner);
  db.close();
  // fake-indexeddb preserves structured data but Node's Blob is used for binary fidelity.
  const exported = JSON.parse(
    new TextDecoder().decode(await readBlobBytes(await exportLocalBackup(owner))),
  );
  expect(exported.owner).toBe(owner);
  expect(exported.migrationBackup).toEqual(data);
  expect(exported.uploads).toHaveLength(1);
  expect(atob(exported.uploads[0].blobBase64)).toBe('original bytes');
  expect(exported.state.sync.entries['trips/trip'].status).toBe('pending');
  expect(exported.driveSettings.rootId).toBe('folder');
});
it('does not silently export corrupt or unreadable attachment bytes as a successful backup', async () => {
  const owner = crypto.randomUUID(),
    db = await openLocalDatabase();
  await db.put('uploads', { id: crypto.randomUUID(), owner, blob: { invalid: true } });
  db.close();
  await expect(exportLocalBackup(owner)).rejects.toThrow();
});
it('exports bytes of synced files and falls back to offline copies for legacy Drive-only files', async () => {
  const owner = crypto.randomUUID();
  await persistData(owner, fixture());
  const db = await openLocalDatabase();
  const cached = new NodeBlob(['cached-original'], { type: 'image/png' });
  const local = {
    id: crypto.randomUUID(),
    owner,
    projectId: 'p',
    tripId: '',
    name: 'kept.png',
    mimeType: 'image/png',
    size: 14,
    createdAt: '2026-12-09T00:00:00Z',
    status: 'synced',
    driveId: 'kept-drive-id',
    folderId: 'folder',
    error: '',
    blob: new NodeBlob(['kept-original'], { type: 'image/png' }),
  };
  const legacy = {
    ...local,
    id: crypto.randomUUID(),
    name: 'legacy.png',
    driveId: 'legacy-drive-id',
    size: cached.size,
    blob: undefined,
  };
  await db.put('uploads', local);
  await db.put('uploads', legacy);
  // A disposable offline copy of the legacy original still carries its bytes.
  await db.put('state', { fingerprint: 'x', savedAt: 'now', blob: cached }, [
    'document-cache',
    owner,
    legacy.id,
  ]);
  db.close();
  const exported = JSON.parse(
    new TextDecoder().decode(await readBlobBytes(await exportLocalBackup(owner))),
  );
  const byName = Object.fromEntries(
    exported.uploads.map((item: { name: string }) => [item.name, item]),
  );
  expect(atob(byName['kept.png'].blobBase64)).toBe('kept-original');
  expect(atob(byName['legacy.png'].blobBase64)).toBe('cached-original');
});
