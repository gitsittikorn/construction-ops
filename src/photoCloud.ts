import { Bytes, doc, getDocFromServer, runTransaction, serverTimestamp } from 'firebase/firestore';
import { ownerDatabase } from './firebase';
import { withDeadline } from './async';
import { openLocalDatabase } from './storage';
import { listUploads, putUpload, type UploadRecord } from './uploads';
import { actorUid, companyId, uploadKey, uploadStore } from './workspaceIdentity';
import { maximumPhotoBytes, shrinkImage } from './shrinkImage';
import { readBlobBytes } from './files';

export interface StoredPhoto {
  id: string;
  projectId: string;
  evidenceId: string;
  driverId: string;
  truckId: string;
  workDate: string;
  category: string;
  name: string;
  mimeType: string;
  size: number;
  createdAt: string;
  data: Uint8Array;
}
export interface PhotoRemote {
  save: (owner: string, photo: StoredPhoto) => Promise<void>;
  read: (owner: string, id: string) => Promise<StoredPhoto | null>;
}

const reference = (owner: string, id: string) =>
  doc(ownerDatabase(owner), 'users', companyId(owner), 'photos', id);
const bounded = <T>(operation: Promise<T>) =>
  withDeadline(operation, 25000, 'ส่งรูปไม่สำเร็จ รูปยังอยู่ในเครื่อง จะลองใหม่เมื่อซิงก์');

export const firestorePhotos: PhotoRemote = {
  // A transaction resolves only after the server accepted it, and makes a retry harmless.
  save: (owner, photo) =>
    bounded(
      runTransaction(ownerDatabase(owner), async (transaction) => {
        const ref = reference(owner, photo.id);
        if ((await transaction.get(ref)).exists()) return;
        transaction.set(ref, {
          ...photo,
          data: Bytes.fromUint8Array(photo.data),
          uploadedBy: actorUid(owner),
          uploadedAt: serverTimestamp(),
        });
      }),
    ),
  read: async (owner, id) => {
    const snapshot = await bounded(getDocFromServer(reference(owner, id)));
    if (!snapshot.exists()) return null;
    const value = snapshot.data();
    return { ...value, data: (value.data as Bytes).toUint8Array() } as StoredPhoto;
  },
};

export function waitingForDatabase(record: UploadRecord) {
  return (
    !record.cloudAt && !!record.blob && !!record.evidenceId && /^image\//.test(record.mimeType)
  );
}

/**
 * Sends every photo that only exists on this device. A refused or failed photo keeps its original
 * and its message; it never blocks the other records. Returns how many are still waiting.
 */
export async function uploadPhotos(
  owner: string,
  active: () => boolean = () => true,
  remote: PhotoRemote = firestorePhotos,
) {
  const waiting = (await listUploads(owner)).filter(waitingForDatabase);
  let left = waiting.length;
  for (const record of waiting) {
    if (!active()) break;
    try {
      const small: Blob = await shrinkImage(record.blob!);
      if (small.size > maximumPhotoBytes) throw Error('รูปใหญ่เกินไปและย่อไม่ได้ กรุณาถ่ายรูปใหม่');
      await remote.save(owner, {
        id: record.id,
        projectId: record.projectId,
        evidenceId: record.evidenceId!,
        driverId: record.driverId ?? '',
        truckId: record.truckId ?? '',
        workDate: record.workDate ?? '',
        category: record.category ?? '',
        name: record.name,
        mimeType: small.type || record.mimeType,
        size: small.size,
        createdAt: record.createdAt,
        data: new Uint8Array(await readBlobBytes(small)),
      });
      await putUpload({ ...record, cloudAt: new Date().toISOString(), error: '' });
      left--;
    } catch (error) {
      await putUpload({
        ...record,
        error: error instanceof Error ? error.message : 'ส่งรูปไม่สำเร็จ',
      });
    }
  }
  if (waiting.length) window.dispatchEvent(new Event('construction-uploads-changed'));
  return left;
}

/** Brings one photo saved by another device into this one. Returns false when none is stored. */
export async function downloadPhoto(
  owner: string,
  id: string,
  remote: PhotoRemote = firestorePhotos,
) {
  const photo = await remote.read(owner, id);
  if (!photo) return false;
  if (photo.id !== id || photo.data.length !== photo.size || !/^image\//.test(photo.mimeType))
    throw Error('รูปในฐานข้อมูลไม่สมบูรณ์');
  const db = await openLocalDatabase();
  try {
    const store = uploadStore(owner);
    const existing: UploadRecord | undefined = await db.get(store, uploadKey(owner, id));
    if (existing && existing.owner !== owner) throw Error('รหัสรูปชนกับข้อมูลของบัญชีอื่น');
    if (existing?.blob) return true;
    const blob = new Blob([new Uint8Array(photo.data)], { type: photo.mimeType });
    await db.put(store, {
      id,
      owner,
      projectId: photo.projectId,
      tripId: '',
      evidenceId: photo.evidenceId,
      driverId: photo.driverId,
      truckId: photo.truckId,
      workDate: photo.workDate,
      category: photo.category as UploadRecord['category'],
      name: photo.name,
      createdAt: photo.createdAt,
      driveId: '',
      folderId: '',
      status: 'pending',
      ...existing,
      mimeType: photo.mimeType,
      size: photo.size,
      error: '',
      blob,
      cloudAt: new Date().toISOString(),
    } satisfies UploadRecord);
  } finally {
    db.close();
  }
  window.dispatchEvent(new Event('construction-uploads-changed'));
  return true;
}
