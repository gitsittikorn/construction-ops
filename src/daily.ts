import { actorUid } from './workspaceIdentity';
import type { Data, Master } from './models';
import type { DailySession, DailyRow, Verification } from './workspaceModels';
import type { UploadRecord } from './uploads';
import { canonical } from './syncModel';
import {
  activeDailyTrips,
  deliveredVolume,
  reconcileDailyTrips,
  validateDailyTrips,
} from './dailyTrips';

export function validDate(value: string) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  );
}
export const sessionId = (projectId: string, date: string) => `daily-${projectId}-${date}`;
export function dailySessions(data: Data) {
  return (data.workspaces ?? []).filter(
    (record): record is DailySession => record.recordType === 'daily',
  );
}
export function summarizeDaily(session: DailySession) {
  const group = (key: 'truckId' | 'driverId' | 'sourceId') => {
    const values = new Map<string, { id: string; trips: number; volume: number }>();
    for (const row of session.body.rows) {
      if ((row.transactions || row.trips) && key !== 'truckId') {
        for (const trip of activeDailyTrips(row)) {
          const id = trip[key],
            previous = values.get(id) ?? { id, trips: 0, volume: 0 };
          previous.trips++;
          previous.volume += trip.capacity;
          values.set(id, previous);
        }
        continue;
      }
      const previous = values.get(row[key]) ?? { id: row[key], trips: 0, volume: 0 };
      previous.trips += row.tripCount;
      previous.volume += deliveredVolume(row);
      values.set(row[key], previous);
    }
    return [...values.values()];
  };
  return { byTruck: group('truckId'), byDriver: group('driverId'), bySource: group('sourceId') };
}
export function dailyRowVolume(row: DailyRow) {
  return deliveredVolume(row);
}
export function rowFingerprint(session: DailySession, row: DailyRow) {
  return canonical({
    projectId: session.projectId,
    date: session.body.date,
    truckId: row.truckId,
    driverId: row.driverId,
    teamId: row.teamId,
    sourceId: row.sourceId,
    soilType: row.soilType,
    tripCount: row.tripCount,
    capacity: row.capacity,
    notes: row.notes,
    ...(row.transactions ? { transactions: row.transactions } : {}),
    ...(row.trips ? { trips: row.trips } : {}),
  });
}
export function validateDaily(data: Data, session: DailySession) {
  if (session.body.rows.length > 200 || session.body.closures.length > 100)
    throw Error('เกินขอบเขต 200 คันหรือประวัติปิดวัน 100 ครั้งต่อวัน');
  if (!validDate(session.body.date)) throw Error('วันที่ทำงานไม่ถูกต้อง');
  if (session.id !== sessionId(session.projectId, session.body.date))
    throw Error('รหัสวันทำงานไม่ตรงกัน');
  if (!data.projects.some((p) => p.id === session.projectId)) throw Error('ไม่พบโครงการ');
  const trucks = new Set<string>(),
    tripIds = new Set<string>();
  for (const row of session.body.rows) {
    validateDailyTrips(row);
    for (const trip of row.transactions ?? []) {
      if (tripIds.has(trip.id)) throw Error('รหัสเที่ยวซ้ำในวันทำงาน');
      tripIds.add(trip.id);
    }
    if (trucks.has(row.truckId)) throw Error('รถคันนี้มีในวันทำงานแล้ว');
    trucks.add(row.truckId);
    if (
      !Number.isSafeInteger(row.tripCount) ||
      row.tripCount < 0 ||
      row.tripCount > 1000000 ||
      !Number.isFinite(row.capacity) ||
      row.capacity <= 0 ||
      !Number.isFinite(row.tripCount * row.capacity)
    )
      throw Error('เที่ยวต้องเป็นจำนวนเต็มตั้งแต่ศูนย์ และความจุต้องมากกว่าศูนย์');
    if (
      row.reportedTrips !== null &&
      (!Number.isSafeInteger(row.reportedTrips) || row.reportedTrips < 0)
    )
      throw Error('ยอดรายงานต้องเป็นจำนวนเต็มตั้งแต่ศูนย์');
    for (const [id, kind] of [
      [row.truckId, 'truck'],
      [row.driverId, 'driver'],
      [row.sourceId, 'source'],
    ])
      if ((id || kind === 'truck') && !data.masters.some((m) => m.id === id && m.kind === kind))
        throw Error(`ไม่พบข้อมูล ${kind}`);
  }
}
export function commitWorkspace(
  data: Data,
  record: NonNullable<Data['workspaces']>[number],
  actor: string,
  action: string,
): Data {
  if (new TextEncoder().encode(JSON.stringify(record)).byteLength > 750000)
    throw Error('ข้อมูลชุดนี้ใหญ่เกินขอบเขต Cloud กรุณาแยกงานก่อนบันทึก ข้อมูลเดิมยังอยู่');
  const before = (data.workspaces ?? []).find((r) => r.id === record.id) ?? null;
  return {
    ...data,
    workspaces: [...(data.workspaces ?? []).filter((r) => r.id !== record.id), record],
    audit: [
      ...data.audit,
      {
        id: crypto.randomUUID(),
        entityId: record.id,
        action,
        at: record.updatedAt,
        actor: actorUid(actor),
        before,
        after: structuredClone(record),
      },
    ],
  };
}
/**
 * Display order for the daily table: rows of one team stay contiguous, teams sort by their Thai
 * name, trucks sort by plate inside a team, and rows without a usable team form the last group.
 * This only reorders what is shown; it never touches stored data or totals.
 */
export function sortDailyRowsByTeam(masters: Master[], rows: DailyRow[]): DailyRow[] {
  const name = (id: string) => masters.find((item) => item.id === id)?.name;
  const team = (row: DailyRow) => name(row.teamId);
  const plate = (row: DailyRow) => name(row.truckId) ?? row.truckId;
  return [...rows].sort((a, b) => {
    const teamA = team(a),
      teamB = team(b);
    if (!teamA !== !teamB) return teamA ? -1 : 1; // rows without a team always go last
    if (teamA && teamA !== teamB) return teamA.localeCompare(teamB ?? '', 'th', { numeric: true });
    return plate(a).localeCompare(plate(b), 'th', { numeric: true });
  });
}

export function createDaily(data: Data, projectId: string, date: string, actor: string): Data {
  if (!data.projects.some((p) => p.id === projectId && p.status === 'active'))
    throw Error('เลือกโครงการที่กำลังดำเนินการ');
  if (!validDate(date)) throw Error('วันที่ทำงานไม่ถูกต้อง');
  const id = sessionId(projectId, date);
  if (
    (data.workspaces ?? []).some((r) => r.id === id) ||
    (data.deletedWorkspaces ?? []).some((r) => r.id === id)
  )
    throw Error('วันทำงานนี้มีอยู่แล้ว กรุณาเปิดรายการเดิม');
  const now = new Date().toISOString();
  return commitWorkspace(
    data,
    {
      id,
      projectId,
      name: `งานประจำวันที่ ${date}`,
      recordType: 'daily',
      createdAt: now,
      updatedAt: now,
      body: {
        date,
        version: 1,
        state: 'open',
        rows: [],
        verifications: {},
        closures: [],
        reason: '',
      },
    },
    actor,
    'daily-create',
  );
}
export function updateDaily(
  data: Data,
  id: string,
  version: number,
  actor: string,
  action: string,
  edit: (session: DailySession) => void,
  reason = '',
): Data {
  const old = dailySessions(data).find((s) => s.id === id);
  if (!old || old.body.version !== version) throw Error('ข้อมูลเปลี่ยนแล้ว กรุณาเปิดวันทำงานใหม่');
  if (old.body.state === 'closed' && action !== 'daily-reopen')
    throw Error('ปิดวันแล้ว ต้องเปิดวันใหม่พร้อมเหตุผลก่อนแก้ไข');
  if ((old.body.state === 'reopened' || action === 'daily-reopen') && !reason.trim())
    throw Error('กรุณาระบุเหตุผลการแก้ไขหรือเปิดวันใหม่');
  const next = structuredClone(old);
  edit(next);
  next.body.version++;
  next.body.reason = reason.trim();
  next.updatedAt = new Date().toISOString();
  const ids = new Set([...old.body.rows, ...next.body.rows].map((row) => row.id));
  const changes = [...ids]
    .map((rowId) => ({
      rowId,
      before: old.body.rows.find((r) => r.id === rowId) ?? null,
      after: next.body.rows.find((r) => r.id === rowId) ?? null,
    }))
    .filter((change) => canonical(change.before) !== canonical(change.after));
  const tripChanges = changes.flatMap(({ rowId, before, after }) => {
    const beforeTrips = new Map(
      (before?.transactions ?? before?.trips)?.map((trip) => [trip.id, trip]),
    );
    const afterTrips = new Map(
      (after?.transactions ?? after?.trips)?.map((trip) => [trip.id, trip]),
    );
    return [...new Set([...beforeTrips.keys(), ...afterTrips.keys()])]
      .map((tripId) => ({
        rowId,
        tripId,
        before: beforeTrips.get(tripId) ?? null,
        after: afterTrips.get(tripId) ?? null,
      }))
      .filter((change) => canonical(change.before) !== canonical(change.after));
  });
  const summary = (row: DailyRow | null) => {
    if (!row) return null;
    const value = { ...row };
    delete value.trips;
    delete value.transactions;
    return value;
  };
  next.body.history = [
    ...(old.body.history ?? []),
    {
      id: crypto.randomUUID(),
      action,
      reason: reason.trim(),
      at: next.updatedAt,
      by: actorUid(actor),
      changes: changes.map((change) => ({
        rowId: change.rowId,
        before: summary(change.before),
        after: summary(change.after),
      })),
      tripChanges: structuredClone(tripChanges),
    },
  ];
  validateDaily(data, next);
  for (const row of next.body.rows)
    if (
      next.body.verifications[row.id]?.fingerprint !== rowFingerprint(next, row) ||
      row.reportedTrips !== row.tripCount
    )
      delete next.body.verifications[row.id];
  return commitWorkspace(data, next, actor, action);
}
export function saveDailyRow(
  data: Data,
  id: string,
  version: number,
  row: DailyRow,
  actor: string,
  reason = '',
  nextTripId = '',
) {
  const session = dailySessions(data).find((s) => s.id === id);
  if (!session || session.body.version !== version)
    throw Error('ข้อมูลเปลี่ยนแล้ว กรุณาเปิดวันทำงานใหม่');
  const previous = session.body.rows.find((r) => r.id === row.id);
  if (
    previous &&
    ((Number.isSafeInteger(row.tripCount) &&
      row.tripCount >= 0 &&
      row.tripCount < previous.tripCount) ||
      (previous.reportedTrips !== null &&
        row.reportedTrips !== previous.reportedTrips &&
        (row.reportedTrips === null ||
          (Number.isSafeInteger(row.reportedTrips) && row.reportedTrips >= 0)))) &&
    !reason.trim()
  )
    throw Error('กรุณาระบุเหตุผลเมื่อลดเที่ยวหรือแก้ไขยอดรายงานเดิม');
  if (row.tripCount > (previous?.tripCount ?? 0)) {
    for (const [value, kind] of [
      [row.truckId, 'truck'],
      [row.driverId, 'driver'],
      [row.sourceId, 'source'],
    ] as const)
      if (value && !data.masters.some((m) => m.id === value && m.kind === kind && m.active))
        throw Error('ข้อมูลรถ คนขับ หรือแหล่งดินปิดใช้งาน กรุณาปรับรายการก่อนเพิ่มเที่ยว');
  }
  if (previous && previous.truckId !== row.truckId && previous.tripCount > 0)
    throw Error('รถมีเที่ยวบันทึกแล้ว กรุณาสร้างรายการรถใหม่แทนการเปลี่ยนรถย้อนหลัง');
  if (
    row.soilType &&
    row.soilType !== previous?.soilType &&
    !data.masters.some((m) => m.kind === 'soilType' && m.active && m.name === row.soilType)
  )
    throw Error('เลือกชนิดดินที่เปิดใช้งาน');
  for (const [value, kind] of [
    [row.truckId, 'truck'],
    [row.driverId, 'driver'],
    [row.teamId, 'tag'],
    [row.sourceId, 'source'],
  ]) {
    const old = dailySessions(data)
      .find((s) => s.id === id)
      ?.body.rows.find((r) => r.id === row.id);
    // An unchanged team that was deleted elsewhere must not block editing the row.
    if (kind === 'tag' && value === old?.teamId) continue;
    if (
      value &&
      !data.masters.some(
        (m) =>
          m.id === value &&
          m.kind === kind &&
          (m.active || (old && Object.values(old).includes(value))),
      )
    )
      throw Error('เลือกข้อมูลพื้นฐานที่เปิดใช้งาน');
  }
  return updateDaily(
    data,
    id,
    version,
    actor,
    'daily-update',
    (s) => {
      s.body.rows = [
        ...s.body.rows.filter((r) => r.id !== row.id),
        reconcileDailyTrips(previous, row, id, nextTripId),
      ];
    },
    reason,
  );
}
export function undoDaily(data: Data, id: string, version: number, actor: string, reason = '') {
  const last = data.audit.filter((a) => a.entityId === id).at(-1);
  if (last?.action !== 'daily-update' || !last.before)
    throw Error('ไม่มีการแก้ไขล่าสุดที่ย้อนกลับได้');
  const before = last.before as DailySession;
  return updateDaily(
    data,
    id,
    version,
    actor,
    'daily-undo',
    (s) => {
      s.body.rows = structuredClone(before.body.rows);
      s.body.verifications = {};
    },
    reason,
  );
}

export function correctDailyTrip(
  data: Data,
  id: string,
  version: number,
  rowId: string,
  tripId: string,
  changes: { capacity: number; driverId: string; sourceId: string; soilType: string } | number,
  actor: string,
  reason: string,
) {
  if (!reason.trim()) throw Error('กรุณาระบุเหตุผลแก้ไขเที่ยว');
  const row = dailySessions(data)
    .find((s) => s.id === id)
    ?.body.rows.find((r) => r.id === rowId);
  const trip = row && activeDailyTrips(row).find((t) => t.id === tripId);
  if (!trip) throw Error('ไม่พบเที่ยวที่ยังใช้งาน');
  if (typeof changes === 'number')
    changes = {
      capacity: changes,
      driverId: trip.driverId,
      sourceId: trip.sourceId,
      soilType: trip.soilType,
    };
  const correction = changes;
  if (!Number.isFinite(correction.capacity) || correction.capacity <= 0)
    throw Error('ข้อมูลรายเที่ยวไม่ถูกต้อง');
  if (
    row?.trips &&
    (correction.driverId !== row.driverId ||
      correction.sourceId !== row.sourceId ||
      correction.soilType !== row.soilType)
  )
    throw Error('รายการเที่ยวเดิมรองรับการแก้ความจุเท่านั้น');
  for (const [field, kind] of [
    ['driverId', 'driver'],
    ['sourceId', 'source'],
  ] as const)
    if (
      changes[field] &&
      changes[field] !== trip[field] &&
      !data.masters.some((m) => m.id === changes[field] && m.kind === kind && m.active)
    )
      throw Error('เลือกข้อมูลพื้นฐานที่เปิดใช้งาน');
  if (
    changes.soilType &&
    changes.soilType !== trip.soilType &&
    !data.masters.some((m) => m.kind === 'soilType' && m.name === changes.soilType && m.active)
  )
    throw Error('เลือกชนิดดินที่เปิดใช้งาน');
  return updateDaily(
    data,
    id,
    version,
    actor,
    'daily-correct-trip',
    (s) => {
      const targetRow = s.body.rows.find((r) => r.id === rowId)!;
      const target = (targetRow.transactions ?? targetRow.trips)!.find((t) => t.id === tripId)!;
      if (targetRow.transactions) Object.assign(target, correction);
      else target.capacity = correction.capacity;
    },
    reason,
  );
}
export function nextWorkDate(value: string) {
  if (!validDate(value)) throw Error('วันที่ทำงานไม่ถูกต้อง');
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}
export function duplicatePreview(data: Data, id: string) {
  const source = dailySessions(data).find((s) => s.id === id);
  if (!source) throw Error('ไม่พบวันต้นทาง');
  const warnings: string[] = [];
  const rows = source.body.rows
    .filter((row) => {
      const valid = data.masters.some(
        (m) => m.id === row.truckId && m.kind === 'truck' && m.active,
      );
      if (!valid)
        warnings.push(
          `ข้ามรถ ${data.masters.find((m) => m.id === row.truckId)?.name ?? row.truckId}: ไม่พบหรือปิดใช้งาน`,
        );
      return valid;
    })
    .map((row) => {
      const next = { ...row };
      for (const [field, kind] of [
        ['driverId', 'driver'],
        ['sourceId', 'source'],
        ['teamId', 'tag'],
      ] as const)
        if (
          next[field] &&
          !data.masters.some((m) => m.id === next[field] && m.kind === kind && m.active)
        ) {
          warnings.push(`รถ ${row.truckId}: เว้น ${kind} ที่ไม่พบหรือปิดใช้งาน`);
          next[field] = '';
        }
      if (
        next.soilType &&
        !data.masters.some((m) => m.kind === 'soilType' && m.active && m.name === next.soilType)
      ) {
        warnings.push(`รถ ${row.truckId}: เว้นชนิดดินที่ไม่พบหรือปิดใช้งาน`);
        next.soilType = '';
      }
      return next;
    });
  return { source, targetDate: nextWorkDate(source.body.date), rows, warnings };
}
export function duplicateNextDay(data: Data, id: string, actor: string, expectedVersion?: number) {
  const { source, targetDate, rows } = duplicatePreview(data, id);
  if (expectedVersion !== undefined && source.body.version !== expectedVersion)
    throw Error('ข้อมูลต้นทางเปลี่ยนแล้ว กรุณาเปิดตัวอย่างใหม่');
  const created = createDaily(data, source.projectId, targetDate, actor);
  return updateDaily(
    created,
    sessionId(source.projectId, targetDate),
    1,
    actor,
    'daily-copy',
    (s) => {
      s.body.rows = rows.map((row) => ({
        ...row,
        id: crypto.randomUUID(),
        ...(row.trips ? { trips: [] } : { transactions: [] }),
        tripCount: 0,
        reportedTrips: null,
        notes: '',
      }));
    },
  );
}
export function evidenceFor(data: Data, session: DailySession, row: DailyRow) {
  const fingerprint = rowFingerprint(session, row),
    proof = session.body.verifications[row.id];
  return (data.workspaces ?? []).filter(
    (r) =>
      r.recordType === 'evidence' &&
      r.body.sessionId === session.id &&
      r.body.rowId === row.id &&
      r.body.fingerprint === fingerprint &&
      (proof?.fingerprint === fingerprint
        ? r.id === proof.evidenceId
        : (r.body.closureGeneration ?? 0) === session.body.closures.length),
  );
}
export function evidenceFiles(
  data: Data,
  session: DailySession,
  row: DailyRow,
  uploads: UploadRecord[],
  owner: string,
) {
  const evidence = evidenceFor(data, session, row).at(-1);
  if (!evidence || evidence.recordType !== 'evidence') throw Error('ยังไม่มีหลักฐานของยอดปัจจุบัน');
  if (
    evidence.projectId !== session.projectId ||
    evidence.body.date !== session.body.date ||
    evidence.body.truckId !== row.truckId ||
    evidence.body.driverId !== row.driverId ||
    new Set(evidence.body.files.map((file) => file.uploadId)).size !== evidence.body.files.length
  )
    throw Error('ข้อมูลอ้างอิงหลักฐานไม่ตรงกัน');
  const files = evidence.body.files.map((f) => ({
    ...f,
    record: uploads.find((u) => u.id === f.uploadId),
  }));
  for (const category of ['driver-photo', 'signature', 'trip-slip'])
    if (
      !files.some(
        (f) =>
          f.category === category &&
          f.record?.status === 'synced' &&
          f.record.driveId &&
          f.record.evidenceId === evidence.id,
      )
    )
      throw Error('ต้องมีรูปคนขับ ลายเซ็น และใบเที่ยวที่อัปโหลดพร้อมยืนยัน metadata แล้ว');
  if (
    files.some(
      (f) =>
        f.record?.status !== 'synced' ||
        f.record.owner !== owner ||
        f.record.evidenceId !== evidence.id ||
        !f.record.driveId ||
        !f.record.folderId ||
        f.record.category !== f.category ||
        f.record.projectId !== session.projectId ||
        f.record.driverId !== row.driverId ||
        f.record.truckId !== row.truckId ||
        f.record.workDate !== session.body.date,
    )
  )
    throw Error('ยังมีหลักฐานรออัปโหลด หรือข้อมูลอ้างอิงหลักฐานไม่ตรงกัน');
  if (new Set(files.map((file) => file.record!.driveId)).size !== files.length)
    throw Error('ไฟล์หลักฐานอ้างอิง Drive ซ้ำกัน');
  return { evidence, fileIds: files.map((f) => f.record!.driveId) };
}
export function verificationState(
  session: DailySession,
  row: DailyRow,
): 'PENDING' | 'MATCHED' | 'MISMATCHED' | 'VERIFIED' | 'REOPENED' {
  if (
    row.reportedTrips === row.tripCount &&
    session.body.verifications[row.id]?.fingerprint === rowFingerprint(session, row)
  )
    return 'VERIFIED';
  if (session.body.state === 'reopened') return 'REOPENED';
  return row.reportedTrips === null
    ? 'PENDING'
    : row.tripCount === row.reportedTrips
      ? 'MATCHED'
      : 'MISMATCHED';
}
export function verifyDaily(
  data: Data,
  id: string,
  version: number,
  actor: string,
  uploads: UploadRecord[],
  rowId?: string,
  reason = '',
) {
  return updateDaily(
    data,
    id,
    version,
    actor,
    'daily-verify',
    (s) => {
      const rows = s.body.rows.filter((r) => !rowId || r.id === rowId);
      if (!rows.length) throw Error('ไม่มีรายการให้ยืนยัน');
      if (rows.every((row) => verificationState(s, row) === 'VERIFIED'))
        throw Error('ยืนยันยอดนี้แล้ว');
      for (const row of rows) {
        if (verificationState(s, row) === 'VERIFIED') continue;
        if (!row.driverId || row.reportedTrips !== row.tripCount)
          throw Error('ระบุคนขับและตรวจยอดบันทึกกับรายงานให้ตรงกันก่อนยืนยัน');
        const { evidence, fileIds } = evidenceFiles(data, s, row, uploads, actor);
        const verification: Verification = {
          fingerprint: rowFingerprint(s, row),
          evidenceId: evidence.id,
          fileIds,
          by: actorUid(actor),
          at: new Date().toISOString(),
        };
        s.body.verifications[row.id] = verification;
      }
    },
    reason,
  );
}
export function closeDaily(
  data: Data,
  id: string,
  version: number,
  actor: string,
  uploads: UploadRecord[],
  reason = '',
) {
  return updateDaily(
    data,
    id,
    version,
    actor,
    'daily-close',
    (s) => {
      if (!s.body.rows.length || s.body.rows.some((r) => verificationState(s, r) !== 'VERIFIED'))
        throw Error('ต้องยืนยันรายการทุกคันก่อนปิดวัน');
      for (const row of s.body.rows) {
        const { evidence, fileIds } = evidenceFiles(data, s, row, uploads, actor);
        const proof = s.body.verifications[row.id];
        if (
          proof.evidenceId !== evidence.id ||
          canonical([...proof.fileIds].sort()) !== canonical([...fileIds].sort())
        )
          throw Error('หลักฐานเปลี่ยนแล้ว กรุณายืนยันใหม่ก่อนปิดวัน');
      }
      s.body.closures.push({
        at: new Date().toISOString(),
        by: actorUid(actor),
        rows: structuredClone(s.body.rows),
        verifications: structuredClone(s.body.verifications),
        trips: s.body.rows.reduce((n, r) => n + r.tripCount, 0),
        volume: s.body.rows.reduce((n, r) => n + deliveredVolume(r), 0),
      });
      s.body.state = 'closed';
    },
    reason,
  );
}
export function reopenDaily(
  data: Data,
  id: string,
  version: number,
  actor: string,
  reason: string,
) {
  const session = dailySessions(data).find((s) => s.id === id);
  if (session?.body.state !== 'closed') throw Error('วันทำงานยังไม่ได้ปิด');
  return updateDaily(
    data,
    id,
    version,
    actor,
    'daily-reopen',
    (s) => {
      s.body.state = 'reopened';
      s.body.verifications = {};
    },
    reason,
  );
}

/** Why a daily row must be kept. Empty means it can be removed with the history preserved. */
export function dailyRowDeleteBlockers(data: Data, session: DailySession, rowId: string) {
  const reasons: string[] = [];
  if (session.body.state === 'closed') reasons.push('ปิดวันแล้ว ต้องเปิดวันใหม่ก่อน');
  if (
    (data.workspaces ?? []).some(
      (item) =>
        item.recordType === 'evidence' &&
        item.body.sessionId === session.id &&
        item.body.rowId === rowId,
    )
  )
    reasons.push('มีหลักฐานของรถคันนี้แล้ว');
  if (session.body.verifications[rowId]) reasons.push('ยอดของรถคันนี้ยืนยันแล้ว');
  if (session.body.closures.some((closure) => closure.rows.some((row) => row.id === rowId)))
    reasons.push('อยู่ในประวัติปิดวันแล้ว');
  return reasons;
}
export function deleteDailyRow(
  data: Data,
  id: string,
  version: number,
  rowId: string,
  actor: string,
  reason = '',
) {
  const session = dailySessions(data).find((s) => s.id === id);
  const row = session?.body.rows.find((r) => r.id === rowId);
  if (!session || !row) throw Error('ไม่พบรายการรถในวันทำงาน อาจถูกลบแล้ว');
  const blockers = dailyRowDeleteBlockers(data, session, rowId);
  if (blockers.length) throw Error(`ลบไม่ได้: ${blockers.join(' · ')}`);
  if (row.tripCount > 0 && !reason.trim())
    throw Error('กรุณาระบุเหตุผลเมื่อลบรถที่มีเที่ยวบันทึกแล้ว');
  return updateDaily(
    data,
    id,
    version,
    actor,
    'daily-delete-row',
    (s) => {
      s.body.rows = s.body.rows.filter((r) => r.id !== rowId);
    },
    reason,
  );
}
export function removeDailyTrip(
  data: Data,
  id: string,
  version: number,
  rowId: string,
  tripId: string,
  actor: string,
  reason: string,
) {
  if (!reason.trim()) throw Error('กรุณาระบุเหตุผลลบเที่ยว');
  const row = dailySessions(data)
    .find((s) => s.id === id)
    ?.body.rows.find((r) => r.id === rowId);
  if (!row || !activeDailyTrips(row).some((t) => t.id === tripId))
    throw Error('ไม่พบเที่ยวที่ยังใช้งาน');
  return updateDaily(
    data,
    id,
    version,
    actor,
    'daily-remove-trip',
    (s) => {
      const target = s.body.rows.find((r) => r.id === rowId)!;
      // Transactions are voided, never erased; the older snapshot format keeps history entries.
      if (target.transactions)
        target.transactions.find((t) => t.id === tripId)!.voidedAt = new Date().toISOString();
      else target.trips = target.trips!.filter((t) => t.id !== tripId);
      target.tripCount--;
    },
    reason,
  );
}
