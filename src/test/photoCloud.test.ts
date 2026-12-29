import { webcrypto } from 'node:crypto';
import { Blob as NodeBlob, File as NodeFile } from 'node:buffer';
import { downloadPhoto, uploadPhotos, waitingForDatabase, type StoredPhoto } from '../photoCloud';
import { listUploads, putUpload, type UploadRecord } from '../uploads';
import { evidenceStatus } from '../evidence';
import { exportLocalBackup } from '../backup';
import { readBlobBytes } from '../files';
import { cacheOwner } from '../workspaceIdentity';

beforeEach(() => {
  vi.stubGlobal('crypto', webcrypto);
  vi.stubGlobal('File', NodeFile);
  vi.stubGlobal('Blob', NodeBlob);
});
afterEach(() => vi.unstubAllGlobals());

const record = (owner: string, id: string, text = 'photo bytes'): UploadRecord => ({
  id,
  owner,
  projectId: 'p',
  tripId: '',
  evidenceId: 'e',
  driverId: 'd',
  truckId: 't',
  workDate: '2026-12-29',
  category: 'driver-photo',
  name: `${id}.jpg`,
  mimeType: 'image/jpeg',
  size: text.length,
  createdAt: '2026-12-29T00:00:00Z',
  status: 'pending',
  driveId: '',
  folderId: '',
  error: '',
  blob: new NodeBlob([text], { type: 'image/jpeg' }) as unknown as Blob,
});
const remoteStore = () => {
  const saved = new Map<string, StoredPhoto>();
  return {
    saved,
    save: vi.fn(async (_owner: string, photo: StoredPhoto) => {
      saved.set(photo.id, photo);
    }),
    read: vi.fn(async (_owner: string, id: string) => saved.get(id) ?? null),
  };
};

it('marks a photo as saved only after the database accepts it, and keeps the original', async () => {
  const owner = crypto.randomUUID(),
    remote = remoteStore();
  await putUpload(record(owner, 'one'));
  expect(await uploadPhotos(owner, () => true, remote)).toBe(0);
  const [file] = await listUploads(owner);
  expect(file.cloudAt).toBeTruthy();
  expect(file.blob).toBeDefined();
  expect(remote.saved.get('one')).toMatchObject({ size: 11, mimeType: 'image/jpeg' });
  expect(evidenceStatus([file], false)).toBe('INCOMPLETE');
  await uploadPhotos(owner, () => true, remote);
  expect(remote.save).toHaveBeenCalledTimes(1);
  const backup = new TextDecoder().decode(await readBlobBytes(await exportLocalBackup(owner)));
  expect(backup).toContain('cloudAt');
});

it('keeps a refused or oversized photo waiting with its reason and still sends the others', async () => {
  const owner = crypto.randomUUID(),
    remote = remoteStore();
  const accept = remote.save.getMockImplementation()!;
  remote.save.mockImplementation(async (owner, photo) => {
    if (photo.id === 'refused') throw Error('permission-denied');
    await accept(owner, photo);
  });
  await putUpload(record(owner, 'refused'));
  await putUpload(record(owner, 'huge', 'x'.repeat(900_001)));
  await putUpload(record(owner, 'fine'));
  expect(await uploadPhotos(owner, () => true, remote)).toBe(2);
  const files = await listUploads(owner);
  const byId = (id: string) => files.find((file) => file.id === id)!;
  expect(byId('refused')).toMatchObject({ error: 'permission-denied' });
  expect(byId('refused').cloudAt).toBeUndefined();
  expect(byId('huge').error).toContain('ใหญ่เกินไป');
  expect(byId('fine').cloudAt).toBeTruthy();
  expect(files.filter(waitingForDatabase)).toHaveLength(2);
});

it('sends nothing once the account is no longer active', async () => {
  const owner = crypto.randomUUID(),
    remote = remoteStore();
  await putUpload(record(owner, 'one'));
  expect(await uploadPhotos(owner, () => false, remote)).toBe(1);
  expect(remote.save).not.toHaveBeenCalled();
});

it('brings a photo from another device into this one and rejects a damaged copy', async () => {
  const source = crypto.randomUUID(),
    member = (actorUid: string) => cacheOwner({ companyId: source, actorUid, role: 'manager' }),
    target = member('second-device'),
    remote = remoteStore();
  await putUpload(record(source, 'one'));
  await uploadPhotos(source, () => true, remote);
  expect(await downloadPhoto(target, 'one', remote)).toBe(true);
  const [file] = await listUploads(target);
  expect(file).toMatchObject({ owner: target, evidenceId: 'e', size: 11 });
  expect(new TextDecoder().decode(await readBlobBytes(file.blob!))).toBe('photo bytes');
  expect(waitingForDatabase(file)).toBe(false);
  expect(await downloadPhoto(target, 'missing', remote)).toBe(false);
  await expect(downloadPhoto(crypto.randomUUID(), 'one', remote)).rejects.toThrow('บัญชีอื่น');
  remote.saved.get('one')!.size = 3;
  await expect(downloadPhoto(member('third-device'), 'one', remote)).rejects.toThrow('ไม่สมบูรณ์');
});
