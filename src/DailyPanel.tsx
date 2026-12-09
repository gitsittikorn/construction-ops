import SearchableSelect from './SearchableSelect';
import { assignedDriver, assignedTeam } from './masterData';
import { managesBusiness } from './workspaceIdentity';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Data, Master } from './models';
import type { DailyRow, DailySession } from './workspaceModels';
import { workTimestamp, displayDate } from './domain';
import { defaultTripCapacity, deliveredVolume, activeDailyTrips } from './dailyTrips';
import { useDailyUi } from './useDailyUi';
import DailyTripCorrections from './DailyTripCorrections';
import {
  createDaily,
  dailySessions,
  sessionId,
  saveDailyRow,
  sortDailyRowsByTeam,
  undoDaily,
  duplicateNextDay,
  duplicatePreview,
  correctDailyTrip,
  reopenDaily,
  deleteDailyRow,
  dailyRowDeleteBlockers,
  removeDailyTrip,
  verificationState,
  summarizeDaily,
  rowFingerprint,
} from './daily';
import EvidencePanel from './EvidencePanel';
import DrivePanel from './DrivePanel';
import { connectionMessage } from './async';
import { Trash2 } from 'lucide-react';
import ConfirmDialog from './ConfirmDialog';
import {
  BulkActionToolbar,
  BulkDeleteDialog,
  BulkResultNotice,
  SelectAllCheckbox,
  SelectBox,
  useBulkOutcome,
} from './BulkSelect';
import { useBulkSelection } from './useBulkSelection';
import { bulkDeleteDailyRows } from './bulkDelete';
import { verificationLabels } from './workspaceLabels';

export default function DailyPanel({
  owner,
  defaultProject = '',
  data,
  onChange,
  online,
}: {
  owner: string;
  defaultProject?: string;
  data: Data;
  onChange: (change: (data: Data) => Data) => Promise<void>;
  online: boolean;
}) {
  const canVerify = managesBusiness(owner);
  const ui = useDailyUi(
    owner,
    defaultProject || data.projects.find((p) => p.status === 'active')?.id || '',
  );
  const { project, date, reason } = ui.state;
  const setProject = (value: string) => ui.update((s) => ({ ...s, project: value }));
  const setDate = (value: string) => ui.update((s) => ({ ...s, date: value }));
  const [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [evidenceRow, setEvidenceRow] = useState(''),
    [deleteRow, setDeleteRow] = useState(''),
    [deleteReason, setDeleteReason] = useState(''),
    [busy, setBusy] = useState(false),
    [driveVisible, setDriveVisible] = useState(false),
    [minusRow, setMinusRow] = useState(''),
    [minusReason, setMinusReason] = useState(''),
    [copyPreview, setCopyPreview] = useState<ReturnType<typeof duplicatePreview> | null>(null),
    [truckFilter, setTruckFilter] = useState(''),
    [driverFilter, setDriverFilter] = useState(''),
    [teamFilter, setTeamFilter] = useState('');
  const lock = useRef(false),
    draftId = useRef(crypto.randomUUID());
  const lastTap = useRef({ key: '', at: 0 });
  const evidenceArea = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (evidenceRow) evidenceArea.current?.scrollIntoView?.({ block: 'start' });
  }, [evidenceRow]);
  const stored = dailySessions(data).find((s) => s.id === sessionId(project, date));
  const session: DailySession = stored ?? {
    id: sessionId(project, date),
    projectId: project,
    name: '',
    recordType: 'daily',
    createdAt: '',
    updatedAt: '',
    body: {
      date,
      version: 1,
      state: 'open',
      rows: [],
      verifications: {},
      closures: [],
      reason: '',
    },
  };
  const rows = session.body.rows;
  const draftKey = sessionId(project, date),
    draft = ui.state.drafts[draftKey];
  const editing = rows.find((r) => r.id === draft?.editingId) ?? null;
  const editingVersion = draft?.version ?? null;
  const selectedTruck = draft?.values.truckId ?? editing?.truckId ?? '';
  const shownRows = rows.filter(
    (r) =>
      (!truckFilter || r.truckId === truckFilter) &&
      (!teamFilter || r.teamId === teamFilter) &&
      (!driverFilter ||
        r.driverId === driverFilter ||
        activeDailyTrips(r).some((t) => t.driverId === driverFilter)),
  );
  // Same-team rows stay together: teams by name, trucks by plate, no-team rows last.
  const orderedRows = sortDailyRowsByTeam(data.masters, shownRows);
  const teamOptions = data.masters.filter(
    (m) => m.kind === 'tag' && (m.active || rows.some((r) => r.teamId === m.id)),
  );
  const name = (id: string) => data.masters.find((m) => m.id === id)?.name ?? '—';
  const selectionScope = [owner, project, date, truckFilter, driverFilter, teamFilter].join('|');
  const shownIds = orderedRows.map((r) => r.id);
  const selection = useBulkSelection(shownIds, selectionScope);
  const bulkResult = useBulkOutcome(selectionScope);
  const [bulkOpen, setBulkOpen] = useState(false);
  async function run(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
      setNotice('บันทึกในเครื่องแล้ว ตรวจสถานะ Cloud ได้ที่เมนูซิงก์และสำรองข้อมูล');
    } catch (e) {
      setError(connectionMessage(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const mutate = (change: (old: Data) => Data) => run(() => onChange(change));
  function quickCount(row: DailyRow, delta: number) {
    if (!session) return;
    const key = `${session.id}:${row.id}:${delta}`,
      now = Date.now();
    if (lastTap.current.key === key && now - lastTap.current.at < 350) return;
    lastTap.current = { key, at: now };
    // Reducing a count needs a reason. Ask here, not through a message far above the table.
    if (delta < 0 && !reason.trim()) {
      setMinusReason('บันทึกเกิน');
      setMinusRow(row.id);
      return;
    }
    void mutate((old) =>
      saveDailyRow(
        old,
        session.id,
        session.body.version,
        { ...row, tripCount: row.tripCount + delta },
        owner,
        reason,
      ),
    );
  }
  function edit(row: DailyRow | null) {
    draftId.current = crypto.randomUUID();
    ui.update((s) => ({
      ...s,
      drafts: {
        ...s.drafts,
        [draftKey]: {
          id: draftId.current,
          editingId: row?.id,
          version: row ? session?.body.version : undefined,
          values: row
            ? Object.fromEntries(
                Object.entries(row)
                  .filter(([key]) => key !== 'transactions')
                  .map(([key, value]) => [key, value === null ? '' : String(value)]),
              )
            : {},
        },
      },
    }));
  }
  function keepDraft(form: HTMLFormElement, changed: string) {
    const values = Object.fromEntries(
      [...new FormData(form)].map(([key, value]) => [key, String(value)]),
    );
    if (changed === 'truckId' && !editing) {
      values.capacity = String(
        defaultTripCapacity(data.masters.find((m) => m.id === values.truckId)) ?? '',
      );
      values.driverId = assignedDriver(data.masters, values.truckId);
      const driver = form.elements.namedItem('driverId') as HTMLSelectElement | null;
      if (driver) driver.value = values.driverId;
      values.teamId = session
        ? assignedTeam(data, session.projectId, values.truckId, session.body.date)
        : '';
      const team = form.elements.namedItem('teamId') as HTMLSelectElement | null;
      if (team) team.value = values.teamId;
    }
    ui.update((s) => ({
      ...s,
      drafts: {
        ...s.drafts,
        [draftKey]: {
          id: draft?.id ?? draftId.current,
          editingId: draft?.editingId,
          version: draft?.version,
          values,
        },
      },
    }));
  }
  function masterSelect(
    key: string,
    label: string,
    kind: Master['kind'],
    value = '',
    required = false,
  ) {
    return (
      <label>
        {label}
        <SearchableSelect
          name={key}
          aria-label={label}
          required={required}
          defaultValue={draft?.values[key] ?? value}
        >
          <option value="">เลือก{label}</option>
          {data.masters
            .filter(
              (m) => m.kind === kind && (m.active || m.id === value || m.id === draft?.values[key]),
            )
            .map((m) => (
              <option
                value={m.id}
                key={m.id}
                data-search={[m.nickname, m.phone, m.province, m.detail].join(' ')}
              >
                {m.name}
                {!m.active ? ' (ปิดใช้งาน)' : ''}
              </option>
            ))}
        </SearchableSelect>
      </label>
    );
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const f = new FormData(event.currentTarget),
      text = (key: string) => String(f.get(key) ?? '').trim();
    const row: DailyRow = {
      id: editing?.id ?? draft?.id ?? draftId.current,
      truckId: text('truckId'),
      driverId: text('driverId'),
      teamId: text('teamId'),
      sourceId: text('sourceId'),
      soilType: text('soilType'),
      tripCount: Number(text('tripCount')),
      capacity: Number(text('capacity')),
      reportedTrips: editing?.reportedTrips ?? null,
      notes: text('notes'),
    };
    await run(async () => {
      await onChange((old) =>
        saveDailyRow(
          stored || dailySessions(old).some((s) => s.id === session.id)
            ? old
            : createDaily(old, project, date, owner),
          session.id,
          editing ? (editingVersion ?? -1) : session.body.version,
          row,
          owner,
          reason,
        ),
      );
      edit(null);
    });
  }
  const verified = (list: DailyRow[]) =>
    list.filter((r) => verificationState(session, r) === 'VERIFIED');
  const volume = (list: DailyRow[]) => list.reduce((sum, r) => sum + deliveredVolume(r), 0);
  // Totals follow the filtered rows; the whole-day figures stay visible so filtering never
  // hides the real day total used by reports and closeout.
  const filtering = Boolean(truckFilter || driverFilter || teamFilter);
  const listRows = filtering ? shownRows : rows;
  if (!ui.ready)
    return (
      <section aria-label="งานรายวัน">
        <p role="status">กำลังเปิดร่างงานรายวัน…</p>
        {ui.error && <p role="alert">{ui.error}</p>}
      </section>
    );
  return (
    <section aria-label="งานรายวัน" className="daily-operations content-stack">
      <h2>ยอดรถและเที่ยวประจำวัน</h2>
      <p role="status">
        {busy ? 'กำลังบันทึกข้อมูล…' : ui.saving ? 'กำลังเก็บร่าง…' : 'เก็บร่างในเครื่องแล้ว'}
      </p>
      {ui.error && <p role="alert">{ui.error}</p>}
      <div className="operations-filters">
        <label>
          โครงการทำงาน
          <SearchableSelect
            aria-label="โครงการทำงาน"
            value={project}
            onChange={(e) => {
              setProject(e.target.value);
              setEvidenceRow('');
              setCopyPreview(null);
            }}
          >
            <option value="">เลือกโครงการ</option>
            {data.projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </SearchableSelect>
        </label>
        <label>
          วันที่ทำงาน
          <input
            aria-label="วันที่ทำงาน"
            type="date"
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              setEvidenceRow('');
              setCopyPreview(null);
            }}
          />
        </label>
        <label>
          เปิดประวัติ
          <SearchableSelect
            aria-label="ประวัติวันทำงาน"
            value={stored?.id ?? ''}
            onChange={(e) => {
              const s = dailySessions(data).find((s) => s.id === e.target.value);
              if (s) {
                setProject(s.projectId);
                setDate(s.body.date);
                setEvidenceRow('');
                setCopyPreview(null);
              }
            }}
          >
            <option value="">เลือกวันทำงานเดิม</option>
            {dailySessions(data)
              .filter((s) => !project || s.projectId === project)
              .sort((a, b) => b.body.date.localeCompare(a.body.date))
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {displayDate(s.body.date)} ·{' '}
                  {data.projects.find((p) => p.id === s.projectId)?.name} ·{' '}
                  {s.body.state === 'closed'
                    ? 'ปิดวันแล้ว'
                    : s.body.state === 'reopened'
                      ? 'เปิดใหม่'
                      : 'เปิดรับรายการ'}{' '}
                  · {s.body.rows.reduce((n, r) => n + r.tripCount, 0)} เที่ยว ·{' '}
                  {volume(s.body.rows)} m³
                </option>
              ))}
          </SearchableSelect>
        </label>
      </div>
      {!project ? (
        <p>เลือกโครงการและวันที่ เพื่อดูและยืนยันยอด</p>
      ) : (
        <>
          {session.body.state !== 'open' && (
            <p>
              สถานะวัน:{' '}
              {session.body.state === 'closed'
                ? 'ปิดวันแล้ว (ข้อมูลเดิม) กดเปิดแก้ไขด้านล่างถ้าต้องแก้'
                : 'เปิดใหม่ — ต้องระบุเหตุผลทุกการแก้ไข'}
            </p>
          )}
          {stored && (
            <p role="status">
              {data.sync?.entries[`workspaces/${session.id}`]?.status === 'synced'
                ? 'ซิงก์วันทำงานกับ Cloud แล้ว'
                : data.sync?.entries[`workspaces/${session.id}`]?.status === 'conflict'
                  ? 'วันทำงานขัดแย้ง — ตรวจสอบทั้งสองฉบับที่เมนูซิงก์และสำรองข้อมูล'
                  : 'วันทำงานบันทึกในเครื่อง — รอซิงก์ Cloud'}
            </p>
          )}
          <p>
            รถ {listRows.length} คัน · คนขับ{' '}
            {new Set(listRows.map((r) => r.driverId).filter(Boolean)).size} คน · เที่ยวบันทึก{' '}
            {listRows.reduce((n, r) => n + r.tripCount, 0)} · ปริมาตร{' '}
            {volume(listRows).toLocaleString('th-TH')} m³ · ยืนยันแล้ว {verified(listRows).length}/
            {listRows.length} คัน
            {filtering && (
              <>
                {' '}
                (ทั้งวัน: รถ {rows.length} คัน · เที่ยวบันทึก{' '}
                {rows.reduce((n, r) => n + r.tripCount, 0)} · ปริมาตร{' '}
                {volume(rows).toLocaleString('th-TH')} m³)
              </>
            )}
          </p>
          {(editing || session.body.state !== 'open') && (
            <label>
              เหตุผลแก้ไข
              <input
                aria-label="เหตุผลแก้ไข"
                value={reason}
                onChange={(e) => ui.update((s) => ({ ...s, reason: e.target.value }))}
              />
            </label>
          )}
          {session.body.state === 'closed' && (
            <button
              disabled={!canVerify || busy}
              onClick={() =>
                void mutate((old) =>
                  reopenDaily(old, session.id, session.body.version, owner, reason),
                )
              }
            >
              เปิดแก้ไขพร้อมเหตุผล
            </button>
          )}
          <h3 className="daily-step">รถและยอดเที่ยว</h3>
          <div className="operations-filters">
            <label>
              กรองรถ{' '}
              <SearchableSelect
                aria-label="กรองรถรายวัน"
                value={truckFilter}
                onChange={(e) => setTruckFilter(e.target.value)}
              >
                <option value="">รถทุกคัน</option>
                {data.masters
                  .filter((m) => m.kind === 'truck')
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
              </SearchableSelect>
            </label>
            <label>
              กรองคนขับ{' '}
              <SearchableSelect
                aria-label="กรองคนขับรายวัน"
                value={driverFilter}
                onChange={(e) => setDriverFilter(e.target.value)}
              >
                <option value="">คนขับทุกคน</option>
                {data.masters
                  .filter((m) => m.kind === 'driver')
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
              </SearchableSelect>
            </label>
            <label>
              กรองทีม{' '}
              <SearchableSelect
                aria-label="กรองทีมรายวัน"
                value={teamFilter}
                onChange={(e) => setTeamFilter(e.target.value)}
              >
                <option value="">ทุกทีม</option>
                {teamOptions.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </SearchableSelect>
            </label>
          </div>
          {bulkResult.outcome && (
            <BulkResultNotice outcome={bulkResult.outcome} onClose={() => bulkResult.set(null)} />
          )}
          {canVerify && selection.count > 0 && (
            <BulkActionToolbar
              selection={selection}
              pageIds={shownIds}
              onDelete={() => {
                setDeleteReason('');
                bulkResult.set(null);
                setBulkOpen(true);
              }}
            />
          )}
          {bulkOpen && session && (
            <BulkDeleteDialog
              count={selection.count}
              disabled={
                !deleteReason.trim() &&
                (session.body.state === 'reopened' ||
                  rows.some((r) => selection.has(r.id) && r.tripCount > 0))
              }
              onCancel={() => setBulkOpen(false)}
              onDelete={async () => {
                const targets = shownRows
                  .filter((r) => selection.has(r.id))
                  .map((r) => ({ id: r.id, label: name(r.truckId) }));
                let outcome = {
                  deleted: [] as string[],
                  failed: [] as { id: string; label: string; reason: string }[],
                };
                await onChange((old) => {
                  const result = bulkDeleteDailyRows(old, session.id, targets, owner, deleteReason);
                  outcome = result;
                  return result.data;
                });
                return outcome;
              }}
              onFinish={(outcome) => {
                setBulkOpen(false);
                selection.keep(outcome.failed.map((item) => item.id));
                bulkResult.set(outcome);
                if (editing && outcome.deleted.includes(editing.id)) edit(null);
              }}
            >
              <label className="field">
                <span>เหตุผลที่ลบ (ใช้กับทุกรายการที่เลือก)</span>
                <input
                  value={deleteReason}
                  onChange={(event) => setDeleteReason(event.target.value)}
                />
              </label>
            </BulkDeleteDialog>
          )}
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>ลำดับ</th>
                  {canVerify && (
                    <th>
                      <SelectAllCheckbox selection={selection} pageIds={shownIds} />
                    </th>
                  )}
                  {['รถ', 'คนขับ', 'ทีม', 'เที่ยว', 'm³', 'สถานะ', 'ดำเนินการ'].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {orderedRows.map((row, index) => (
                  <tr key={row.id} className={selection.has(row.id) ? 'selected' : ''}>
                    <td>{index + 1}</td>
                    {canVerify && (
                      <td>
                        <SelectBox selection={selection} id={row.id} name={name(row.truckId)} />
                      </td>
                    )}
                    <td>
                      {name(row.truckId)}
                      {data.masters.some(
                        (m) =>
                          [row.truckId, row.driverId, row.sourceId].includes(m.id) && !m.active,
                      ) && <p role="alert">มีข้อมูลปิดใช้งาน ปรับรายการก่อนเพิ่มเที่ยว</p>}
                    </td>
                    <td>{name(row.driverId)}</td>
                    <td>{name(row.teamId)}</td>
                    <td>{row.tripCount}</td>
                    <td>{deliveredVolume(row)}</td>
                    <td data-status={verificationState(session, row)}>
                      {verificationLabels[verificationState(session, row)]}
                    </td>
                    <td>
                      <button
                        aria-label={`เพิ่มเที่ยว ${name(row.truckId)}`}
                        disabled={busy || session.body.state === 'closed'}
                        onClick={() => quickCount(row, 1)}
                      >
                        +1
                      </button>
                      <button
                        aria-label={`ลดเที่ยว ${name(row.truckId)}`}
                        disabled={busy || row.tripCount === 0 || session.body.state === 'closed'}
                        onClick={() => quickCount(row, -1)}
                      >
                        −1
                      </button>
                      <button onClick={() => edit(row)}>แก้ไข {name(row.truckId)}</button>
                      {canVerify && (
                        <button
                          type="button"
                          className="danger-outline"
                          aria-label={`ลบ ${name(row.truckId)}`}
                          disabled={busy}
                          onClick={() => {
                            setDeleteReason('');
                            setDeleteRow(row.id);
                          }}
                        >
                          <Trash2 size={15} aria-hidden="true" /> ลบ
                        </button>
                      )}
                      <button className="primary" onClick={() => setEvidenceRow(row.id)}>
                        {verificationState(session, row) === 'VERIFIED' ? 'ดูหลักฐาน' : 'ยืนยัน'}{' '}
                        {name(row.truckId)}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {session.body.state !== 'closed' && (
            <form
              key={`${session.id}-${draft?.id ?? draftId.current}`}
              onSubmit={(e) => void save(e)}
              onChange={(e) =>
                keepDraft(e.currentTarget, (e.target as HTMLElement).getAttribute('name') ?? '')
              }
              className="panel padded"
            >
              <h3>{editing ? 'แก้ไขยอดรถ' : 'เพิ่มรถในวันทำงาน'}</h3>
              <div className="form-grid">
                {masterSelect('truckId', 'รถทำงาน', 'truck', editing?.truckId, true)}
                {masterSelect('driverId', 'คนขับทำงาน', 'driver', editing?.driverId)}
                {masterSelect('teamId', 'ทีมทำงาน', 'tag', editing?.teamId)}
                {masterSelect('sourceId', 'แหล่งดินทำงาน', 'source', editing?.sourceId)}
                <label>
                  ชนิดดินทำงาน
                  <SearchableSelect
                    aria-label="ชนิดดินทำงาน"
                    name="soilType"
                    defaultValue={draft?.values.soilType ?? editing?.soilType ?? ''}
                  >
                    <option value="">ไม่ระบุ</option>
                    {data.masters
                      .filter(
                        (m) =>
                          m.kind === 'soilType' &&
                          (m.active ||
                            m.name === editing?.soilType ||
                            m.name === draft?.values.soilType),
                      )
                      .map((m) => (
                        <option key={m.id}>{m.name}</option>
                      ))}
                  </SearchableSelect>
                </label>
                <label>
                  เที่ยวบันทึก
                  <input
                    aria-label="เที่ยวบันทึก"
                    name="tripCount"
                    type="number"
                    min={0}
                    step={1}
                    defaultValue={draft?.values.tripCount ?? editing?.tripCount ?? 0}
                    required
                  />
                </label>
                <label>
                  ความจุต่อเที่ยว (m³)
                  <input
                    key={selectedTruck}
                    aria-label="ความจุต่อเที่ยว"
                    name="capacity"
                    type="number"
                    min={0.001}
                    step="any"
                    defaultValue={
                      draft?.values.capacity ??
                      editing?.capacity ??
                      defaultTripCapacity(data.masters.find((m) => m.id === selectedTruck)) ??
                      ''
                    }
                    required
                  />
                </label>
                <label>
                  หมายเหตุงาน
                  <input name="notes" defaultValue={draft?.values.notes ?? editing?.notes ?? ''} />
                </label>
              </div>
              <button className="primary" disabled={busy} type="submit">
                บันทึกยอดรถ
              </button>
              {editing && (
                <button type="button" onClick={() => edit(null)}>
                  เพิ่มรถคันอื่น
                </button>
              )}
            </form>
          )}
          {!shownRows.length && <p>ยังไม่มีรถตามตัวกรอง เลือกรถและคนขับเพื่อเริ่มบันทึก</p>}
          {rows.some((r) => r.id === minusRow) &&
            (() => {
              const row = rows.find((r) => r.id === minusRow)!;
              return (
                <ConfirmDialog
                  title={`ลด 1 เที่ยวของ ${name(row.truckId)}`}
                  message={`จาก ${row.tripCount} เหลือ ${row.tripCount - 1} เที่ยว โดยเก็บประวัติการแก้ไขไว้`}
                  confirmLabel="ยืนยันลด 1 เที่ยว"
                  cancelLabel="ยกเลิก"
                  disabled={!minusReason.trim()}
                  onCancel={() => setMinusRow('')}
                  onConfirm={async () => {
                    await onChange((old) =>
                      saveDailyRow(
                        old,
                        session.id,
                        session.body.version,
                        { ...row, tripCount: row.tripCount - 1 },
                        owner,
                        minusReason,
                      ),
                    );
                    setMinusRow('');
                    setError('');
                    setNotice('ลดเที่ยวแล้ว ประวัติเดิมยังอยู่');
                  }}
                >
                  <label className="field">
                    <span>เหตุผลที่ลดเที่ยว</span>
                    <input
                      value={minusReason}
                      onChange={(event) => setMinusReason(event.target.value)}
                    />
                  </label>
                </ConfirmDialog>
              );
            })()}
          {rows.some((r) => r.id === deleteRow) &&
            (() => {
              const row = rows.find((r) => r.id === deleteRow)!;
              return (
                <ConfirmDialog
                  title={`ลบรถ ${name(row.truckId)} ออกจากวันทำงาน`}
                  message={`เที่ยวบันทึก ${row.tripCount} เที่ยวของรถคันนี้จะไม่นับในยอดวันนี้ โดยเก็บไว้ในประวัติแก้ไข`}
                  blockers={dailyRowDeleteBlockers(data, session, row.id)}
                  disabled={row.tripCount > 0 && !deleteReason.trim()}
                  onCancel={() => setDeleteRow('')}
                  onConfirm={async () => {
                    await onChange((old) =>
                      deleteDailyRow(
                        old,
                        session.id,
                        session.body.version,
                        row.id,
                        owner,
                        deleteReason,
                      ),
                    );
                    setDeleteRow('');
                    if (editing?.id === row.id) edit(null);
                    setNotice('ลบรถออกจากวันทำงานแล้ว ประวัติเดิมยังอยู่');
                  }}
                >
                  {(row.tripCount > 0 || session.body.state === 'reopened') && (
                    <label className="field">
                      <span>เหตุผลที่ลบ</span>
                      <input
                        value={deleteReason}
                        onChange={(event) => setDeleteReason(event.target.value)}
                      />
                    </label>
                  )}
                </ConfirmDialog>
              );
            })()}
          <h3 className="daily-step">ยืนยันด้วยรูปและลายเซ็น</h3>
          {!rows.some((r) => r.id === evidenceRow) && (
            <p>
              กดปุ่ม “ยืนยัน” ที่แถวรถ ถ่ายรูป ให้คนขับเซ็น แล้วจบ
              ดูรายงานได้ทันทีโดยไม่ต้องรอยืนยัน
            </p>
          )}
          <div ref={evidenceArea}>
            {rows.find((r) => r.id === evidenceRow) && (
              <EvidencePanel
                key={`${session.id}-${evidenceRow}-${rowFingerprint(
                  session,
                  rows.find((r) => r.id === evidenceRow)!,
                )}`}
                owner={owner}
                data={data}
                session={session}
                row={rows.find((r) => r.id === evidenceRow)!}
              />
            )}
          </div>
          <details onToggle={(event) => setDriveVisible(event.currentTarget.open)}>
            <summary>ส่งรูปขึ้น Google Drive (ทำทีหลังได้) / ดูเอกสาร</summary>
            {driveVisible && (
              <DrivePanel
                owner={owner}
                projects={data.projects}
                trips={data.trips}
                online={online}
              />
            )}
          </details>
          <h3 className="daily-step">ดูเพิ่มเติม</h3>
          <div className="operations-actions">
            <button
              disabled={busy || session.body.state === 'closed'}
              onClick={() =>
                void mutate((old) =>
                  undoDaily(old, session.id, session.body.version, owner, reason),
                )
              }
            >
              ย้อนการแก้ไขล่าสุด
            </button>
          </div>
          <div className="operations-actions">
            <button
              disabled={busy || !stored}
              onClick={() => {
                try {
                  setCopyPreview(duplicatePreview(data, session.id));
                  setError('');
                } catch (e) {
                  setError(connectionMessage(e));
                }
              }}
            >
              คัดลอกข้อมูลไปวันถัดไป
            </button>
          </div>
          {copyPreview && (
            <section className="panel padded" aria-label="ตัวอย่างคัดลอกวันถัดไป">
              <h3>ตรวจสอบก่อนคัดลอกไป {copyPreview.targetDate}</h3>
              <p>
                คัดลอกรถ {copyPreview.rows.length} คัน เริ่มศูนย์เที่ยว ไม่คัดลอกเที่ยวเดิม ไฟล์แนบ
                ลายเซ็น หรือสถานะยืนยัน ปรับรถและคนขับได้หลังยืนยัน
              </p>
              {copyPreview.rows.map((r) => (
                <p key={r.id}>
                  {name(r.truckId)} · {name(r.driverId)} · {name(r.sourceId)} ·{' '}
                  {r.soilType || 'ไม่ระบุชนิดดิน'} · {r.capacity} m³/เที่ยว
                </p>
              ))}
              {copyPreview.warnings.map((warning) => (
                <p role="alert" key={warning}>
                  {warning}
                </p>
              ))}
              <button
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await onChange((old) =>
                      duplicateNextDay(
                        old,
                        copyPreview.source.id,
                        owner,
                        copyPreview.source.body.version,
                      ),
                    );
                    setCopyPreview(null);
                  })
                }
              >
                ยืนยันคัดลอกวันถัดไป
              </button>
              <button disabled={busy} onClick={() => setCopyPreview(null)}>
                ยกเลิกคัดลอก
              </button>
            </section>
          )}
          <details>
            <summary>สรุปเที่ยวและปริมาตรตามรถ / คนขับ / แหล่งดิน</summary>
            <p>
              ปริมาตรดินส่งจริงแบบหลวม ใช้ความจุของแต่ละเที่ยว ไม่รวมตัวคูณบวมตัวหรือบดอัด
              ปริมาตรตามแบบ/บดอัดดูแยกในงานสำรวจ
            </p>
            {Object.entries(summarizeDaily(session)).map(([key, groups]) => (
              <div key={key}>
                <h3>{key === 'byTruck' ? 'รถ' : key === 'byDriver' ? 'คนขับ' : 'แหล่งดิน'}</h3>
                {groups.map((value) => (
                  <p key={value.id}>
                    {name(value.id)} · {value.trips} เที่ยว · {value.volume.toLocaleString('th-TH')}{' '}
                    m³
                  </p>
                ))}
              </div>
            ))}
          </details>
          <DailyTripCorrections
            onRemove={async (rowId, tripId, version, removeReason) => {
              await onChange((old) =>
                removeDailyTrip(old, session.id, version, rowId, tripId, owner, removeReason),
              );
              ui.update((s) => ({
                ...s,
                drafts: {
                  ...s.drafts,
                  [`correction-${session.id}`]: { id: crypto.randomUUID(), values: {} },
                },
              }));
              setNotice('ลบเที่ยวแล้ว ประวัติเดิมยังอยู่');
            }}
            canRemove={canVerify}
            session={session}
            masters={data.masters}
            draft={ui.state.drafts[`correction-${session.id}`]}
            busy={busy}
            onDraft={(draft) =>
              ui.update((s) => ({
                ...s,
                drafts: { ...s.drafts, [`correction-${session.id}`]: draft },
              }))
            }
            onSave={() =>
              void run(async () => {
                const correction = ui.state.drafts[`correction-${session.id}`],
                  v = correction.values;
                await onChange((old) =>
                  correctDailyTrip(
                    old,
                    session.id,
                    correction.version ?? -1,
                    v.rowId,
                    v.tripId,
                    {
                      capacity: Number(v.capacity),
                      driverId: v.driverId,
                      sourceId: v.sourceId,
                      soilType: v.soilType,
                    },
                    owner,
                    v.reason,
                  ),
                );
                ui.update((s) => ({
                  ...s,
                  drafts: {
                    ...s.drafts,
                    [`correction-${session.id}`]: { id: crypto.randomUUID(), values: {} },
                  },
                }));
              })
            }
          />
          <details>
            <summary>ประวัติการแก้ไขและปิดวัน</summary>
            {session.body.closures.map((s, i) => (
              <p key={i}>
                ปิดวัน {workTimestamp(s.at)} · {s.trips} เที่ยว · {s.volume} m³ · {s.by}
              </p>
            ))}
            {session.body.history?.map((entry) => (
              <p key={entry.id}>
                {workTimestamp(entry.at)} · {entry.action} · {entry.by} ·{' '}
                {entry.reason || 'แก้ไขรายการ'}
              </p>
            ))}
          </details>
        </>
      )}
      {(error || notice) && (
        <div className="daily-message">
          {error && <p role="alert">{error}</p>}
          {notice && <p role="status">{notice}</p>}
        </div>
      )}
    </section>
  );
}
