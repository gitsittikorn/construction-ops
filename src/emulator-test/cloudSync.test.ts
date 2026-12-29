import { actorUid, cacheOwner } from '../workspaceIdentity';
import { resolveCompany, saveCompanyProfile, saveCompanyMember } from '../companyAccess';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import {
  collection,
  doc,
  setDoc,
  getDoc,
  getDocs,
  serverTimestamp,
  type Firestore,
} from 'firebase/firestore';
import { readFile } from 'node:fs/promises';
import { firestoreTransport, watchCloud } from '../cloudFirestore';
import { synchronize, resolveConflict } from '../cloudSync';
import { loadData, persistData, updateData } from '../storage';
import { emptyData } from '../models';
import { saveMaster, saveTruckWithDriver } from '../masterData';
import { saveSoilPrice, priceHistory } from '../soilPrices';
import { fixture, project, truck, trip } from '../test/syncFixtures';
import { deleteRecord, deleteSurvey } from '../deletion';
import { fleetSnapshot, resetFleet } from '../fleetReset';
import { applyTruckImport, parseTruckRows, truckHeaders } from '../truckImport';
import {
  createDaily,
  dailySessions,
  saveDailyRow,
  verifyDaily,
  closeDaily,
  duplicateNextDay,
} from '../daily';
import { deliveredVolume } from '../dailyTrips';
import { gridPoints } from '../surveying';
import { saveEvidence, confirmRow } from '../evidence';
import { listUploads, putUpload } from '../uploads';
import { webcrypto } from 'node:crypto';
import { File as NodeFile } from 'node:buffer';
import { IDBFactory } from 'fake-indexeddb';

const session = vi.hoisted(() => ({ owner: '', db: null as Firestore | null }));
vi.mock('../firebase', () => ({
  identityDatabase: () => {
    if (!session.db) throw Error('no session');
    return session.db;
  },
  getSessionIdentity: () => ({ uid: session.owner, email: 'member@example.com' }),
  ownerDatabase: (owner: string) => {
    if (!session.db || session.owner !== actorUid(owner)) throw Error('wrong account');
    return session.db;
  },
}));
let environment: RulesTestEnvironment;
beforeAll(async () => {
  if (process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:9089')
    throw Error('Integration tests require isolated local Firestore');
  environment = await initializeTestEnvironment({
    projectId: 'demo-construction-ops',
    firestore: { host: '127.0.0.1', port: 9089, rules: await readFile('firestore.rules', 'utf8') },
  });
});
afterAll(async () => {
  await environment?.cleanup();
});
beforeEach(async () => {
  vi.stubGlobal('crypto', webcrypto);
  session.owner = `integration-${crypto.randomUUID()}`;
  await environment.withSecurityRulesDisabled((context) =>
    setDoc(doc(context.firestore(), 'admins', session.owner), { enabled: true }),
  );
  session.db = environment.authenticatedContext(session.owner).firestore() as unknown as Firestore;
});
afterEach(() => vi.unstubAllGlobals());
it('restores offline fleet links and every immutable source-price event after shuffled sync and independent-device writes', async () => {
  const owner = session.owner;
  let source = fixture();
  source = saveMaster(source, { ...truck, id: 'soil', name: 'ดินถม', kind: 'soilType' }, owner);
  source = saveMaster(
    source,
    { ...truck, id: 'source', name: 'แหล่งหนึ่ง', kind: 'source' },
    owner,
  );
  source = saveTruckWithDriver(source, { ...truck, phone: '0812345678' }, owner, 'สมชาย');
  source = saveSoilPrice(
    source,
    { soilId: 'soil', sourceId: 'source', amount: '120.50', unit: 'm3', note: 'first' },
    owner,
  );
  source = saveSoilPrice(
    source,
    { soilId: 'soil', sourceId: 'source', amount: '130.25', unit: 'm3', note: 'second' },
    owner,
  );
  source.masters.reverse();
  await persistData(owner, source);
  await synchronize(owner, firestoreTransport);
  let saved = await loadData(owner);
  expect(
    Object.values(saved.sync!.entries).every((entry) => entry.status === 'synced' && !entry.error),
  ).toBe(true);
  const driverId = saved.masters.find((item) => item.id === 'truck')!.driverId;
  expect(saved.masters.find((item) => item.id === driverId)?.name).toBe('สมชาย');
  const deviceB = structuredClone(saved);
  await updateData(owner, (old) =>
    saveSoilPrice(
      old,
      { soilId: 'soil', sourceId: 'source', amount: '140.10', unit: 'm3', note: 'device A' },
      owner,
    ),
  );
  await synchronize(owner, firestoreTransport);
  await persistData(owner, deviceB);
  await updateData(owner, (old) =>
    saveSoilPrice(
      old,
      {
        soilId: 'soil',
        sourceId: 'source',
        amount: '150.20',
        unit: 'trip',
        note: 'device B offline',
      },
      owner,
    ),
  );
  await synchronize(owner, firestoreTransport);
  await synchronize(owner, firestoreTransport);
  const originalDB = indexedDB;
  vi.stubGlobal('indexedDB', new IDBFactory());
  try {
    await synchronize(owner, firestoreTransport);
    saved = await loadData(owner);
    const history = priceHistory(
      saved,
      saved.masters.find((item) => item.id === 'soil')!,
      'source',
    );
    expect(history).toHaveLength(4);
    expect(new Set(history.map((entry) => entry.satang))).toEqual(
      new Set([12050, 13025, 14010, 15020]),
    );
    expect(saved.masters.find((item) => item.id === 'truck')?.driverId).toBe(driverId);
    expect(Object.values(saved.sync!.entries).every((entry) => entry.status === 'synced')).toBe(
      true,
    );
  } finally {
    vi.stubGlobal('indexedDB', originalDB);
  }
});
it('P2 daily trip snapshots survive retry, duplicate day, a concurrent-device conflict and clean-device restore', async () => {
  const owner = session.owner,
    data = fixture();
  data.trips = [];
  data.masters[0].capacity = 6;
  await persistData(owner, data);
  await updateData(owner, (d) => createDaily(d, 'p', '2026-12-31', owner));
  let daily = dailySessions(await loadData(owner))[0];
  await updateData(owner, (d) =>
    saveDailyRow(
      d,
      daily.id,
      daily.body.version,
      {
        id: 'p2-assignment',
        truckId: 'truck',
        driverId: '',
        sourceId: '',
        teamId: '',
        soilType: '',
        tripCount: 10,
        capacity: 6,
        reportedTrips: null,
        notes: '',
      },
      owner,
    ),
  );
  await synchronize(owner, firestoreTransport);
  const deviceB = structuredClone(await loadData(owner));
  daily = dailySessions(deviceB)[0];
  const ids = daily.body.rows[0].transactions!.map((t) => t.id);
  await updateData(owner, (d) =>
    saveDailyRow(
      d,
      daily.id,
      daily.body.version,
      { ...daily.body.rows[0], capacity: 8, tripCount: 11 },
      owner,
    ),
  );
  await synchronize(owner, firestoreTransport);
  await persistData(owner, deviceB);
  await updateData(owner, (d) =>
    saveDailyRow(d, daily.id, daily.body.version, { ...daily.body.rows[0], tripCount: 12 }, owner),
  );
  await synchronize(owner, firestoreTransport);
  expect((await loadData(owner)).sync!.entries[`workspaces/${daily.id}`].status).toBe('conflict');
  await resolveConflict(owner, `workspaces/${daily.id}`, 'remote', firestoreTransport);
  expect(deliveredVolume(dailySessions(await loadData(owner))[0].body.rows[0])).toBe(68);
  await updateData(owner, (d) => duplicateNextDay(d, daily.id, owner));
  await synchronize(owner, firestoreTransport);
  await synchronize(owner, firestoreTransport);
  const originalDatabase = indexedDB;
  vi.stubGlobal('indexedDB', new IDBFactory());
  try {
    await synchronize(owner, firestoreTransport);
    const restored = dailySessions(await loadData(owner));
    expect(restored).toHaveLength(2);
    const source = restored.find((s) => s.body.date === '2026-12-31')!;
    expect(source.body.rows[0].transactions!.slice(0, 10).map((t) => t.id)).toEqual(ids);
    expect(deliveredVolume(source.body.rows[0])).toBe(68);
    expect(restored.find((s) => s.body.date === '2027-01-01')!.body.rows[0]).toMatchObject({
      tripCount: 0,
      transactions: [],
    });
  } finally {
    vi.stubGlobal('indexedDB', originalDatabase);
  }
});
it('P1-07/08/09 recovers a lost commit response and coalesces offline revisions without duplicate cloud records or audit', async () => {
  const owner = session.owner;
  await persistData(owner, fixture());
  for (const name of ['offline one', 'offline two', 'offline final'])
    await updateData(owner, (data) => ({ ...data, projects: [{ ...data.projects[0], name }] }));
  const operation = (await loadData(owner)).sync!.entries['projects/p'].desired.operationId;
  let interrupted = false;
  await expect(
    synchronize(owner, {
      ...firestoreTransport,
      push: async (...args) => {
        const result = await firestoreTransport.push(...args);
        if (!interrupted) {
          interrupted = true;
          throw Error('simulated lost response after server commit');
        }
        return result;
      },
    }),
  ).rejects.toThrow('lost response');
  expect((await loadData(owner)).sync!.entries['projects/p'].status).toBe('pending');
  expect(
    (await getDoc(doc(session.db!, 'users', owner, 'projects', 'p'))).data()?.operationId,
  ).toBe(operation);
  for (let retry = 0; retry < 3; retry++) await synchronize(owner, firestoreTransport);
  expect((await getDocs(collection(session.db!, 'users', owner, 'projects'))).size).toBe(1);
  expect((await getDocs(collection(session.db!, 'users', owner, 'masters'))).size).toBe(1);
  expect((await getDocs(collection(session.db!, 'users', owner, 'trips'))).size).toBe(1);
  expect((await getDocs(collection(session.db!, 'users', owner, 'audit'))).size).toBe(3);
  expect((await loadData(owner)).projects[0].name).toBe('offline final');
  expect(
    Object.values((await loadData(owner)).sync!.entries).every((e) => e.status === 'synced'),
  ).toBe(true);
});

it('P1-10/13/19 restores every master category into independent device storage and preserves another account', async () => {
  const owner = session.owner,
    original = fixture();
  original.masters[0].nickname = 'รถเล็ก';
  original.masters.push(
    ...(['driver', 'source', 'customer', 'soilType', 'tag'] as const).map((kind) => ({
      ...truck,
      id: kind,
      kind,
    })),
  );
  await persistData(owner, original);
  await synchronize(owner, firestoreTransport);
  const firstDatabase = indexedDB;
  vi.stubGlobal('indexedDB', new IDBFactory());
  try {
    const other = `${owner}-other`;
    await persistData(other, {
      ...emptyData,
      projects: [{ ...project, name: 'Other account private' }],
    });
    expect((await loadData(owner)).projects).toEqual([]);
    await synchronize(owner, firestoreTransport);
    const restored = await loadData(owner);
    expect(restored.projects).toEqual(original.projects);
    expect(restored.masters.find((master) => master.kind === 'truck')?.nickname).toBe('รถเล็ก');
    expect(restored.masters.map((m) => m.kind).sort()).toEqual([
      'customer',
      'driver',
      'soilType',
      'source',
      'tag',
      'truck',
    ]);
    expect(restored.trips).toEqual([{ ...trip, syncStatus: 'synced' }]);
    expect((await loadData(other)).projects[0].name).toBe('Other account private');
    expect((await loadData(other)).trips).toEqual([]);
  } finally {
    vi.stubGlobal('indexedDB', firstDatabase);
  }
  expect((await loadData(owner)).projects).toEqual(original.projects);
});
it('syncs a daily session with actual rules and restores proof metadata to a separate fake device after simulated Drive upload', async () => {
  const owner = session.owner,
    original = fixture();
  original.masters.push({ ...truck, id: 'driver', kind: 'driver' });
  await persistData(owner, original);
  await updateData(owner, (data) => createDaily(data, 'p', '2026-11-06', owner));
  let daily = dailySessions(await loadData(owner))[0];
  await updateData(owner, (data) =>
    saveDailyRow(
      data,
      daily.id,
      daily.body.version,
      {
        id: 'row',
        truckId: 'truck',
        driverId: 'driver',
        teamId: '',
        sourceId: '',
        soilType: '',
        tripCount: 4,
        capacity: 12,
        reportedTrips: 4,
        notes: '',
      },
      owner,
    ),
  );
  for (const category of ['driver-photo', 'signature', 'trip-slip'] as const)
    await saveEvidence(owner, daily.id, 'row', category, [
      new NodeFile([`original ${category}`], `${category}.png`, {
        type: 'image/png',
      }) as unknown as File,
    ]);
  await synchronize(owner, firestoreTransport);
  for (const file of await listUploads(owner)) {
    const driveId = `simulated-private-drive-${file.id}`;
    await setDoc(doc(session.db!, 'users', owner, 'documents', file.id), {
      id: file.id,
      owner,
      projectId: file.projectId,
      tripId: '',
      evidenceId: file.evidenceId,
      driverId: file.driverId,
      truckId: file.truckId,
      workDate: file.workDate,
      category: file.category,
      fileId: driveId,
      folderId: 'private-folder',
      name: file.name,
      mimeType: file.mimeType,
      size: file.size,
      createdAt: file.createdAt,
      status: 'synced',
      uploadedAt: serverTimestamp(),
    });
    await putUpload({ ...file, status: 'synced', driveId, folderId: 'private-folder' });
  }
  daily = dailySessions(await loadData(owner))[0];
  await expect(
    updateData(owner, (data) => verifyDaily(data, daily.id, daily.body.version, owner, [])),
  ).rejects.toThrow('อัปโหลด');
  const uploads = await listUploads(owner);
  daily = dailySessions(await loadData(owner))[0];
  await updateData(owner, (data) =>
    verifyDaily(data, daily.id, daily.body.version, owner, uploads),
  );
  daily = dailySessions(await loadData(owner))[0];
  await updateData(owner, (data) => closeDaily(data, daily.id, daily.body.version, owner, uploads));
  await synchronize(owner, firestoreTransport);
  expect(
    (await getDoc(doc(session.db!, 'users', owner, 'workspaces', daily.id))).data()?.payload.body
      .state,
  ).toBe('closed');
  const sealedRef = doc(session.db!, 'users', owner, 'workspaces', daily.id),
    sealed = (await getDoc(sealedRef)).data()!;
  await expect(
    setDoc(sealedRef, {
      ...sealed,
      revision: sealed.revision + 1,
      operationId: crypto.randomUUID(),
      serverUpdatedAt: serverTimestamp(),
      payload: {
        ...sealed.payload,
        body: { ...sealed.payload.body, state: 'open', version: sealed.payload.body.version + 1 },
      },
    }),
  ).rejects.toMatchObject({ code: 'permission-denied' });
  const originalDatabase = indexedDB;
  vi.stubGlobal('indexedDB', new IDBFactory());
  try {
    await synchronize(owner, firestoreTransport);
    const restored = dailySessions(await loadData(owner))[0];
    expect(restored.body.closures[0].volume).toBe(48);
    expect(restored.body.history?.some((e) => e.action === 'daily-verify')).toBe(true);
    expect(await listUploads(owner)).toHaveLength(3);
    expect(
      (await listUploads(owner)).every((file) => file.status === 'synced' && file.driveId),
    ).toBe(true);
  } finally {
    vi.stubGlobal('indexedDB', originalDatabase);
  }
});
it('syncs photo-and-signature confirmations before any upload, including a reconfirmed total', async () => {
  const owner = session.owner,
    original = fixture();
  original.masters.push({ ...truck, id: 'driver', kind: 'driver' });
  await persistData(owner, original);
  await updateData(owner, (data) => createDaily(data, 'p', '2026-11-06', owner));
  const first = dailySessions(await loadData(owner))[0];
  await updateData(owner, (data) =>
    saveDailyRow(
      data,
      first.id,
      first.body.version,
      {
        id: 'row',
        truckId: 'truck',
        driverId: 'driver',
        teamId: '',
        sourceId: '',
        soilType: '',
        tripCount: 4,
        capacity: 12,
        reportedTrips: null,
        notes: '',
      },
      owner,
    ),
  );
  await synchronize(owner, firestoreTransport);
  const shot = (text: string) =>
    new NodeFile([text], `${text}.png`, { type: 'image/png' }) as unknown as File;
  const clean = async () => {
    await synchronize(owner, firestoreTransport);
    const entries = Object.values((await loadData(owner)).sync!.entries);
    expect(entries.every((entry) => entry.status === 'synced' && !entry.error)).toBe(true);
  };
  await confirmRow(owner, first.id, 'row', { photo: shot('photo'), signature: shot('sign') });
  await clean();
  // Replacing proof on a confirmed row, and confirming again after the count changes.
  await confirmRow(owner, first.id, 'row', { photo: shot('photo2'), signature: shot('sign2') });
  await clean();
  await updateData(owner, (data) => {
    const s = dailySessions(data)[0];
    return saveDailyRow(data, s.id, s.body.version, { ...s.body.rows[0], tripCount: 5 }, owner);
  });
  await confirmRow(owner, first.id, 'row', { photo: shot('photo3'), signature: shot('sign3') });
  await clean();
  const cloud = (await getDoc(doc(session.db!, 'users', owner, 'workspaces', first.id))).data()!;
  expect(cloud.payload.body.verifications.row.fileIds).toEqual([]);
  expect(cloud.payload.body.rows[0].reportedTrips).toBe(5);
  expect((await listUploads(owner)).every((file) => file.status === 'pending')).toBe(true);
});
it('uses the real adapter and rules for upload, verified restore, incremental edits and tombstones', async () => {
  const owner = session.owner,
    original = fixture();
  original.masters.push(
    ...(['driver', 'source', 'customer', 'soilType', 'tag'] as const).map((kind) => ({
      ...truck,
      id: kind,
      kind,
    })),
  );
  await persistData(owner, original);
  await synchronize(owner, firestoreTransport);
  const synced = await loadData(owner);
  expect(Object.values(synced.sync!.entries).every((entry) => entry.status === 'synced')).toBe(
    true,
  );
  expect(
    (await getDoc(doc(session.db!, 'users', owner, 'trips', trip.id))).data()?.payload.projectId,
  ).toBe(project.id);
  // Simulate a fresh device using only this test's fake IndexedDB state.
  await persistData(owner, structuredClone(emptyData));
  await synchronize(owner, firestoreTransport);
  expect((await loadData(owner)).masters).toHaveLength(6);
  expect((await loadData(owner)).trips[0].syncStatus).toBe('synced');
  await updateData(owner, (data) => ({ ...data, projects: [{ ...project, name: 'updated' }] }));
  await synchronize(owner, firestoreTransport);
  expect(
    (await getDoc(doc(session.db!, 'users', owner, 'projects', project.id))).data()?.payload.name,
  ).toBe('updated');
  await updateData(owner, (data) => deleteRecord(data, 'trip', trip.id, owner));
  await synchronize(owner, firestoreTransport);
  expect(
    (await getDoc(doc(session.db!, 'users', owner, 'trips', trip.id))).data()?.deletedAt,
  ).toBeTruthy();
  await persistData(owner, structuredClone(emptyData));
  await synchronize(owner, firestoreTransport);
  expect((await loadData(owner)).trips).toEqual([]);
  expect((await loadData(owner)).deletedTrips).toHaveLength(1);
});
it('preserves concurrent device edits and validates manual resolution against the server', async () => {
  const owner = session.owner;
  await persistData(owner, fixture());
  await synchronize(owner, firestoreTransport);
  const deviceB = structuredClone(await loadData(owner));
  await updateData(owner, (data) => ({ ...data, projects: [{ ...project, name: 'device A' }] }));
  await synchronize(owner, firestoreTransport);
  await persistData(owner, deviceB);
  await updateData(owner, (data) => ({ ...data, projects: [{ ...project, name: 'device B' }] }));
  await synchronize(owner, firestoreTransport);
  const conflict = (await loadData(owner)).sync!.entries['projects/p'];
  expect(conflict.status).toBe('conflict');
  expect((conflict.desired.payload as typeof project).name).toBe('device B');
  expect((conflict.conflict!.remote!.payload as typeof project).name).toBe('device A');
  await resolveConflict(owner, 'projects/p', 'local', firestoreTransport);
  await synchronize(owner, firestoreTransport);
  expect(
    (await getDoc(doc(session.db!, 'users', owner, 'projects', 'p'))).data()?.payload.name,
  ).toBe('device B');
});
it('preserves durable pending data on duplicate cross-device plates and revoked permissions', async () => {
  const owner = session.owner;
  await persistData(owner, fixture());
  await synchronize(owner, firestoreTransport);
  await updateData(owner, (data) => ({
    ...data,
    masters: [...data.masters, { ...truck, id: 'duplicate' }],
  }));
  await expect(synchronize(owner, firestoreTransport)).rejects.toThrow('ซ้ำ');
  expect((await loadData(owner)).sync!.entries['masters/duplicate'].status).toBe('pending');
  await environment.withSecurityRulesDisabled((context) =>
    setDoc(doc(context.firestore(), 'admins', owner), { enabled: false }),
  );
  await expect(synchronize(owner, firestoreTransport)).rejects.toThrow('Admin');
  expect((await loadData(owner)).masters).toHaveLength(2);
});
it('migrates a legacy cloud trip only after its baseline matches and retains its document ID', async () => {
  const owner = session.owner;
  await environment.withSecurityRulesDisabled((context) =>
    setDoc(doc(context.firestore(), 'users', owner, 'trips', trip.id), {
      ...trip,
      syncStatus: 'synced',
      serverUpdatedAt: serverTimestamp(),
    }),
  );
  await persistData(owner, fixture());
  await synchronize(owner, firestoreTransport);
  expect((await loadData(owner)).trips[0].syncStatus).toBe('synced');
  await updateData(owner, (data) => ({
    ...data,
    trips: [{ ...data.trips[0], revision: 2, notes: 'legacy updated', syncStatus: 'pending' }],
  }));
  await synchronize(owner, firestoreTransport);
  const migrated = (await getDoc(doc(session.db!, 'users', owner, 'trips', trip.id))).data();
  expect(migrated?.schemaVersion).toBe(1);
  expect(migrated?.id).toBe(trip.id);
  expect(migrated?.revision).toBe(2);
  expect(migrated?.payload.notes).toBe('legacy updated');
});

it('finance: multiple offline events sync idempotently in dependency order and restore on a clean device', async () => {
  const {
    addFinanceRate,
    addProjectExpense,
    reverseProjectExpense,
    financeVersion,
    financeRecords,
    financeSummary,
  } = await import('../finance');
  const owner = session.owner,
    data = fixture();
  data.trips[0].capacityPerTrip = 12;
  data.trips[0].driverId = 'driver';
  data.masters.push({ ...truck, id: 'driver', kind: 'driver' });
  let next = data;
  for (const [side, satang] of [
    ['revenue', 10000],
    ['truck', 5000],
    ['driver', 0],
  ] as const)
    next = addFinanceRate(
      next,
      'p',
      financeVersion(next, 'p'),
      { side, satang, partyId: '', unit: 'trip', effectiveFrom: '2026-11-01', reason: 'agreed' },
      owner,
    );
  next = addProjectExpense(
    next,
    'p',
    financeVersion(next, 'p'),
    { date: '2026-11-06', category: 'fuel', truckId: 'truck', satang: 1000, reason: 'receipt' },
    owner,
  );
  const expense = financeRecords(next, 'p').at(-1)!;
  next = reverseProjectExpense(
    next,
    'p',
    financeVersion(next, 'p'),
    expense.id,
    'wrong receipt',
    owner,
  );
  // Imported array order is arbitrary: the reversal must wait for the original.
  next.workspaces!.reverse();
  await persistData(owner, next);
  await synchronize(owner, firestoreTransport);
  expect(
    Object.values((await loadData(owner)).sync!.entries).every(
      (entry) => entry.status === 'synced',
    ),
  ).toBe(true);
  await synchronize(owner, firestoreTransport);
  const remote = await getDocs(collection(session.db!, 'users', owner, 'workspaces'));
  expect(remote.size).toBe(5);
  const originalDatabase = indexedDB;
  vi.stubGlobal('indexedDB', new IDBFactory());
  try {
    await synchronize(owner, firestoreTransport);
    const restored = await loadData(owner);
    expect(financeRecords(restored, 'p')).toHaveLength(5);
    expect(financeSummary(restored, 'p').expenseTotal).toBe(0);
    expect(financeSummary(restored, 'p').netKnown).toBe(5000);
    expect(financeSummary(restored, 'p').verified.revenue).toBe(0);
  } finally {
    vi.stubGlobal('indexedDB', originalDatabase);
  }
});

it('company: manager and operator share data with isolated caches, actual actors, downgrade and revocation enforcement', async () => {
  const { addFinanceRate, financeVersion, financeRecords } = await import('../finance');
  const { readCloudRecord, pushCloudRecord, authorizeCloud } = await import('../cloudFirestore');
  const { prepareSync } = await import('../syncModel');
  const root = session.owner,
    rootScope = { companyId: root, actorUid: root, role: 'owner' as const };
  const manager = `manager-${crypto.randomUUID()}`,
    worker = `worker-${crypto.randomUUID()}`;
  await saveCompanyProfile(rootScope, 'Shared construction company');
  await saveCompanyMember(rootScope, {
    uid: manager,
    name: 'Manager',
    role: 'manager',
    enabled: true,
  });
  await saveCompanyMember(rootScope, {
    uid: worker,
    name: 'Worker',
    role: 'operator',
    enabled: true,
  });
  let data = addFinanceRate(
    fixture(),
    'p',
    financeVersion(fixture(), 'p'),
    {
      side: 'revenue',
      partyId: '',
      unit: 'trip',
      satang: 10000,
      effectiveFrom: '2026-11-01',
      reason: 'owner agreed',
    },
    root,
  );
  await persistData(root, data);
  await synchronize(root, firestoreTransport);
  const financialId = financeRecords(await loadData(root), 'p')[0].id;
  const asUser = (uid: string) => {
    session.owner = uid;
    session.db = environment.authenticatedContext(uid).firestore() as unknown as Firestore;
  };
  asUser(manager);
  const managerScope = await resolveCompany(manager, root),
    managerKey = cacheOwner(managerScope);
  expect(managerScope.role).toBe('manager');
  await synchronize(managerKey, firestoreTransport);
  expect((await loadData(managerKey)).projects[0].id).toBe('p');
  expect(financeRecords(await loadData(managerKey), 'p')).toHaveLength(1);
  await updateData(managerKey, (previous) =>
    addFinanceRate(
      previous,
      'p',
      financeVersion(previous, 'p'),
      {
        side: 'revenue',
        partyId: '',
        unit: 'trip',
        satang: 12000,
        effectiveFrom: '2026-11-01',
        reason: 'manager correction',
      },
      managerKey,
    ),
  );
  await synchronize(managerKey, firestoreTransport);
  const actualAudit = await getDocs(collection(session.db!, 'users', root, 'audit'));
  expect(actualAudit.docs.some((snapshot) => snapshot.data().actor === manager)).toBe(true);
  asUser(worker);
  const operatorScope = await resolveCompany(worker, root),
    operatorKey = cacheOwner(operatorScope);
  await synchronize(operatorKey, firestoreTransport);
  expect((await loadData(operatorKey)).projects[0].id).toBe('p');
  expect(financeRecords(await loadData(operatorKey), 'p')).toEqual([]);
  await expect(readCloudRecord(operatorKey, 'workspaces', financialId)).rejects.toThrow();
  const forgedKey = cacheOwner({ ...operatorScope, role: 'manager' });
  await expect(authorizeCloud(forgedKey)).rejects.toHaveProperty('code', 'permission-denied');
  data = addFinanceRate(
    await loadData(operatorKey),
    'p',
    financeVersion(await loadData(operatorKey), 'p'),
    {
      side: 'revenue',
      partyId: '',
      unit: 'trip',
      satang: 1,
      effectiveFrom: '2026-11-01',
      reason: 'forged role',
    },
    forgedKey,
  );
  const forgedRecord = financeRecords(data, 'p').at(-1)!;
  const forgedEntry = prepareSync(await loadData(operatorKey), data).sync!.entries[
    `workspaces/${forgedRecord.id}`
  ];
  await expect(pushCloudRecord(forgedKey, 'workspaces', forgedEntry)).rejects.toThrow();
  await updateData(operatorKey, (previous) =>
    createDaily(previous, 'p', '2026-11-08', operatorKey),
  );
  await synchronize(operatorKey, firestoreTransport);
  asUser(manager);
  await synchronize(managerKey, firestoreTransport);
  expect(dailySessions(await loadData(managerKey))).toHaveLength(1);
  await expect(
    saveCompanyMember(managerScope, {
      uid: worker,
      name: 'Worker',
      role: 'manager',
      enabled: true,
    }),
  ).rejects.toThrow('สิทธิ์');
  const retainedManager = structuredClone(await loadData(managerKey));
  asUser(root);
  await saveCompanyMember(rootScope, {
    uid: manager,
    name: 'Manager',
    role: 'operator',
    enabled: true,
  });
  asUser(manager);
  await expect(authorizeCloud(managerKey)).rejects.toHaveProperty('code', 'permission-denied');
  const downgraded = cacheOwner(await resolveCompany(manager, root));
  expect(downgraded).not.toBe(managerKey);
  await synchronize(downgraded, firestoreTransport);
  expect(financeRecords(await loadData(downgraded), 'p')).toEqual([]);
  expect(await loadData(managerKey)).toEqual(retainedManager);
  asUser(worker);
  await updateData(operatorKey, (previous) => ({
    ...previous,
    trips: [
      {
        ...previous.trips[0],
        notes: 'pending before revocation',
        revision: previous.trips[0].revision + 1,
      },
    ],
  }));
  const pending = structuredClone(await loadData(operatorKey));
  asUser(root);
  await saveCompanyMember(rootScope, {
    uid: worker,
    name: 'Worker',
    role: 'operator',
    enabled: false,
  });
  asUser(worker);
  await expect(synchronize(operatorKey, firestoreTransport)).rejects.toHaveProperty(
    'code',
    'permission-denied',
  );
  expect(await loadData(operatorKey)).toEqual(pending);
});
it('syncs a fleet reset and re-import with real rules, releasing plate and driver claims first', async () => {
  const owner = session.owner;
  const rows = parseTruckRows([
    truckHeaders,
    ['', '80-1111', 'พังงา', '', '', 'สมชาย', 'เคน', '6', '', ''],
    ['', '80-2222', 'พังงา', '', '', 'วิชัย', 'เคน', '6', '', ''],
  ]);
  const first = applyTruckImport(fixture(), rows, false, owner, fixture().masters);
  await persistData(owner, first);
  await synchronize(owner, firestoreTransport);
  await updateData(owner, (data) => resetFleet(data, owner, [], fleetSnapshot(data)));
  // Reset and re-import are both queued before the next sync.
  await updateData(owner, (data) => applyTruckImport(data, rows, true, owner, data.masters));
  await synchronize(owner, firestoreTransport);
  const saved = await loadData(owner);
  expect(
    Object.values(saved.sync!.entries).filter((entry) => entry.status !== 'synced' || entry.error),
  ).toEqual([]);
  const trucks = saved.masters.filter((item) => item.kind === 'truck' && item.active);
  expect(trucks.filter((item) => item.name.startsWith('80-') && item.driverId)).toHaveLength(2);
});
it('syncs a survey soft delete through real rules', async () => {
  const owner = session.owner;
  const data = fixture();
  data.trips = [];
  data.workspaces = [
    {
      id: 'survey-1',
      createdAt: project.createdAt,
      updatedAt: project.updatedAt,
      recordType: 'survey',
      projectId: project.id,
      name: 'สำรวจ',
      body: {
        benchmark: 'BM1',
        elevation: 0,
        datum: 'x',
        notes: '',
        observations: [],
        width: 20,
        length: 20,
        spacingX: 10,
        spacingY: 10,
        design: 'uniform',
        designLevel: 1,
        slopeX: 0,
        slopeY: 0,
        allowance: 30,
        cutSwell: 0,
        points: gridPoints(20, 20, 10, 10, 0),
      },
    },
  ];
  await persistData(owner, data);
  await synchronize(owner, firestoreTransport);
  await updateData(owner, (old) => deleteSurvey(old, 'survey-1', owner));
  await synchronize(owner, firestoreTransport);
  const saved = await loadData(owner);
  expect(saved.sync!.entries['workspaces/survey-1']).toMatchObject({ status: 'synced' });
  expect(saved.workspaces).toEqual([]);
});

it('signals a listening client when another client writes, and stays quiet after stopping', async () => {
  const owner = session.owner;
  const changed = vi.fn(),
    failed = vi.fn();
  const stop = watchCloud(owner, {}, changed, failed);
  await new Promise((resolve) => setTimeout(resolve, 500));
  expect(changed).not.toHaveBeenCalled();
  const write = (id: string) =>
    environment.withSecurityRulesDisabled((context) =>
      setDoc(doc(context.firestore(), 'users', owner, 'masters', id), {
        id,
        serverUpdatedAt: serverTimestamp(),
      }),
    );
  await write('first');
  await vi.waitFor(() => expect(changed).toHaveBeenCalled(), { timeout: 5000 });
  stop();
  const calls = changed.mock.calls.length;
  await write('second');
  await new Promise((resolve) => setTimeout(resolve, 800));
  expect(changed.mock.calls.length).toBe(calls);
  expect(failed).not.toHaveBeenCalled();
});

it('stores a confirmation photo and signature in the database and opens them on a clean device', async () => {
  const owner = session.owner,
    data = fixture();
  data.trips = [];
  data.masters = [...data.masters, { ...truck, id: 'photo-driver', name: 'คนขับ', kind: 'driver' }];
  await persistData(owner, data);
  await updateData(owner, (d) => createDaily(d, 'p', '2026-12-29', owner));
  const day = dailySessions(await loadData(owner))[0];
  await updateData(owner, (d) =>
    saveDailyRow(
      d,
      day.id,
      day.body.version,
      {
        id: 'photo-row',
        truckId: 'truck',
        driverId: 'photo-driver',
        sourceId: '',
        teamId: '',
        soilType: '',
        tripCount: 1,
        capacity: 6,
        reportedTrips: null,
        notes: '',
      },
      owner,
    ),
  );
  const image = (name: string) =>
    new NodeFile([name], `${name}.png`, { type: 'image/png' }) as unknown as File;
  await confirmRow(owner, day.id, 'photo-row', {
    photo: image('photo'),
    signature: image('signature'),
  });
  await synchronize(owner, firestoreTransport);
  const sent = await listUploads(owner);
  expect(sent.map((file) => [file.error, !!file.cloudAt])).toEqual([
    ['', true],
    ['', true],
  ]);
  const originalDatabase = indexedDB;
  vi.stubGlobal('indexedDB', new IDBFactory());
  try {
    const { downloadPhoto, firestorePhotos } = await import('../photoCloud');
    const contents = [];
    for (const file of sent) {
      const stored = await firestorePhotos.read(owner, file.id);
      contents.push(new TextDecoder().decode(stored!.data));
      expect(await downloadPhoto(owner, file.id)).toBe(true);
    }
    expect(contents.sort()).toEqual(['photo', 'signature']);
    const restored = await listUploads(owner);
    expect(restored.map((file) => [file.size, !!file.cloudAt]).sort()).toEqual([
      [5, true],
      [9, true],
    ]);
  } finally {
    vi.stubGlobal('indexedDB', originalDatabase);
  }
});
