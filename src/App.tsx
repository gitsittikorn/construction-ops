import SearchableSelect from './SearchableSelect';
import { assertCompanyMutation } from './companyPermissions';
import { actorUid, cacheOwner, companyRole, type CompanyScope } from './workspaceIdentity';
import CompanyMembersPanel from './CompanyMembersPanel';
import { useProjectPreference } from './useProjectPreference';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  FolderOpen,
  Truck,
  Database,
  Plus,
  Trash2,
  ArrowUpRight,
  Search,
  Wifi,
  WifiOff,
  RefreshCw,
  Mountain,
  Check,
  Download,
  X,
  LogOut,
} from 'lucide-react';
import type { Data, Project, Master, Trip } from './models';
import { emptyData } from './models';
import {
  workDate,
  workTimestamp,
  displayDate,
  saveTrip,
  validateMaster,
  validateProject,
  survey,
  volume,
  csv,
  parseCoordinateInput,
} from './domain';
import { loadData, updateData, subscribeDataChanges } from './storage';
import { loadDailyUi, saveDailyUi } from './dailyDrafts';
import { configured, observeAuth, login, logout } from './firebase';
import { autoSyncDriveOnLogin, type DriveAutoSyncOutcome } from './driveAutoSync';
import DriveSyncDialog from './DriveSyncDialog';
import { synchronize, resolveConflict } from './cloudSync';
import { canonical, integrityIssues, payloadOf } from './syncModel';
import type { DeletableType } from './deletion';
import DeleteRecordDialog from './DeleteRecordDialog';
import RowActions from './RowActions';
import SideNav from './SideNav';
import TruckDriverFields from './TruckDriverFields';
import DriverNameFields from './DriverNameFields';
import TeamOverview from './TeamOverview';
import NameImportPanel from './NameImportPanel';
import CustomerContact from './CustomerContact';
import { pageTitles } from './navigation';
import SelectableList from './SelectableList';
import FleetResetPanel from './FleetResetPanel';
import CloudSyncPanel from './CloudSyncPanel';
import OperationsDashboard from './OperationsDashboard';
import { reportRows, reportTotals, emptyReportFilter } from './reports';
import { connectionMessage } from './async';
import { lazy, Suspense } from 'react';
const DailyPanel = lazy(() => import('./DailyPanel'));
const QuickRecordPanel = lazy(() => import('./QuickRecordPanel'));
const ReportsPanel = lazy(() => import('./ReportsPanel'));
const SurveyPanel = lazy(() => import('./SurveyPanel'));
const FinancePanel = lazy(() => import('./FinancePanel'));
import { companyName, companyLogo } from './branding';
import LoginPage from './LoginPage';
import DrivePanel from './DrivePanel';
import DuplicateReviewPanel from './DuplicateReviewPanel';
import BackupRestorePanel from './BackupRestorePanel';
import ProjectPicker from './ProjectPicker';
import SoilTypePicker from './SoilTypePicker';
import ProjectCoordinates from './ProjectCoordinates';
import { clearDriveSessions, clearDriveSessionsExcept } from './driveSession';
import {
  saveTruckWithDriver,
  assignedDriver,
  matchesMaster,
  tagNames,
  truckTypes,
  usesTags,
} from './masterData';
import SoilPricesPanel from './SoilPricesPanel';
import FleetList, { fleetRows } from './FleetList';
import TagFields from './TagFields';
import TruckExcelPanel from './TruckExcelPanel';
import PageGuide, { pageDescription } from './PageGuide';
import { addDemoProject, demoProjectId } from './demoProject';
const statusText = {
  active: 'กำลังดำเนินการ',
  draft: 'ฉบับร่าง',
  completed: 'เสร็จสิ้น',
  archived: 'จัดเก็บแล้ว',
};
const labels = {
  truck: 'รถบรรทุก',
  driver: 'คนขับรถ',
  source: 'แหล่งดิน',
  customer: 'ลูกค้า',
  soilType: 'ชนิดดิน',
  tag: 'แท็กทีม',
  soilPrice: 'ประวัติราคาดิน',
};
const number = (n: number) => n.toLocaleString('th-TH', { maximumFractionDigits: 3 });
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}
export default function App({
  workspace,
  onSwitchCompany,
}: { workspace?: CompanyScope & { name?: string }; onSwitchCompany?: () => void } = {}) {
  const [data, setData] = useState<Data>(emptyData),
    [page, setPage] = useState('record'),
    [tripView, setTripView] = useState('records'),
    [owner, setOwner] = useState(configured ? '' : workspace ? cacheOwner(workspace) : 'local'),
    [ready, setReady] = useState(false),
    [online, setOnline] = useState(navigator.onLine),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [cloudStatus, setCloudStatus] = useState(''),
    [cloudError, setCloudError] = useState(''),
    [cloudAccess, setCloudAccess] = useState<'checking' | 'allowed' | 'denied'>('checking'),
    [query, setQuery] = useState(''),
    [filter, setFilter] = useState(''),
    [date, setDate] = useState(workDate()),
    [modal, setModal] = useState<'project' | 'master' | 'trip' | null>(null),
    [editing, setEditing] = useState<Project | Master | Trip | null>(null),
    [deleting, setDeleting] = useState<{
      type: DeletableType;
      record: Project | Master | Trip;
      label: string;
    } | null>(null),
    [viewing, setViewing] = useState(''),
    [importOpen, setImportOpen] = useState(false),
    [busy, setBusy] = useState(false),
    [kind, setKind] = useState<Master['kind']>('truck');
  const projectPreference = useProjectPreference(owner, data.projects);
  const canManage = companyRole(owner) !== 'operator';
  const roleLabel =
    companyRole(owner) === 'owner'
      ? 'เจ้าของกิจการ'
      : companyRole(owner) === 'manager'
        ? 'ผู้จัดการ'
        : 'พนักงานบันทึกข้อมูล';
  const [tripProject, setTripProject] = useState('');
  const [tripSoilType, setTripSoilType] = useState('');
  const [tripTruck, setTripTruck] = useState('');
  const [tripDriver, setTripDriver] = useState('');
  const [tripSource, setTripSource] = useState('');
  const [masterTagFilter, setMasterTagFilter] = useState('');
  const [reportProject, setReportProject] = useState('');
  const [demoBusy, setDemoBusy] = useState(false);
  const [truckTypeFilter, setTruckTypeFilter] = useState('');
  const [projectStatus, setProjectStatus] = useState('');
  const [driveSyncOutcome, setDriveSyncOutcome] = useState<DriveAutoSyncOutcome | null>(null),
    [driveSyncRunning, setDriveSyncRunning] = useState(false),
    [driveSyncHidden, setDriveSyncHidden] = useState(false);
  const current = useRef(data),
    writeLock = useRef(false),
    syncLock = useRef(false),
    account = useRef(owner),
    loadEpoch = useRef(0),
    alive = useRef(false);
  current.current = data;
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(
    () =>
      observeAuth((user) => {
        if (!alive.current) return;
        const nextOwner = user
          ? workspace
            ? workspace.actorUid === user.uid
              ? cacheOwner(workspace)
              : ''
            : user.uid
          : '';
        if (nextOwner) clearDriveSessionsExcept(nextOwner);
        else clearDriveSessions();
        if (nextOwner === account.current) return;
        account.current = nextOwner;
        loadEpoch.current++;
        setOwner(nextOwner);
        setReady(false);
        setCloudAccess('checking');
        setCloudStatus('');
        setCloudError('');
        setData(emptyData);
        setReportProject('');
        setDemoBusy(false);
        setModal(null);
        setDeleting(null);
        setViewing('');
      }),
    [],
  );
  // Silent Drive connection and queue drain once per login, before the user
  // starts working. The modal reports success/failure; it never blocks the app.
  const driveSyncedFor = useRef(''),
    offlineLogin = useRef(false);
  useEffect(() => {
    if (!configured || !ready || !owner || owner === 'local') return;
    if (driveSyncedFor.current === owner && !(offlineLogin.current && online)) return;
    driveSyncedFor.current = owner;
    offlineLogin.current = false;
    setDriveSyncOutcome(null);
    setDriveSyncHidden(false);
    setDriveSyncRunning(true);
    void autoSyncDriveOnLogin(
      owner,
      (id) => current.current.projects.find((project) => project.id === id)?.name ?? '',
      online,
    )
      .then((result) => {
        if (!alive.current) return;
        offlineLogin.current = result.message.startsWith('ออฟไลน์');
        setDriveSyncOutcome(result);
        setDriveSyncRunning(false);
      })
      .catch((e: Error) => {
        if (!alive.current) return;
        setDriveSyncOutcome({
          status: 'failure',
          connected: false,
          uploaded: 0,
          failed: 0,
          pending: 0,
          message: `ซิงก์ Google Drive ไม่สำเร็จ: ${e.message}`,
        });
        setDriveSyncRunning(false);
      });
  }, [owner, ready, online]);
  useEffect(() => {
    let active = true;
    const reload = () => {
      const epoch = ++loadEpoch.current;
      if (owner)
        void loadData(owner)
          .then((value) => {
            if (active && epoch === loadEpoch.current) {
              current.current = value;
              setData(value);
              setReady(true);
            }
          })
          .catch((e) => {
            if (active) setError(message(e));
          });
    };
    reload();
    const unsubscribe = subscribeDataChanges(owner, reload);
    return () => {
      active = false;
      unsubscribe();
    };
  }, [owner]);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  async function change(make: (old: Data) => Data) {
    if (writeLock.current) throw Error('กำลังบันทึก กรุณาลองใหม่');
    writeLock.current = true;
    try {
      const next = await updateData(owner, (old) => {
        if (!alive.current || account.current !== owner)
          throw Error('บัญชีเปลี่ยนแล้ว กรุณาเปิดรายการใหม่');
        if (editing && modal) {
          const records =
            modal === 'project' ? old.projects : modal === 'master' ? old.masters : old.trips;
          const latest = records.find((record) => record.id === editing.id);
          if (!latest || canonical(payloadOf(latest)) !== canonical(payloadOf(editing)))
            throw Error('ข้อมูลเปลี่ยนแปลงแล้ว กรุณาปิดฟอร์มและเปิดรายการใหม่');
        }
        const next = make(old);
        assertCompanyMutation(old, next, owner);
        return next;
      });
      if (!alive.current || account.current !== owner) return;
      loadEpoch.current++;
      current.current = next;
      setData(next);
    } finally {
      writeLock.current = false;
    }
  }
  async function sync(force = true) {
    if (!alive.current || syncLock.current || !ready || !configured || !online || !owner) return;
    syncLock.current = true;
    setBusy(true);
    setCloudError('');
    setCloudStatus('กำลังตรวจสอบสิทธิ์และข้อมูล Cloud');
    try {
      const { firestoreTransport } = await import('./cloudFirestore');
      await synchronize(
        owner,
        {
          ...firestoreTransport,
          authorize: async (uid) => {
            try {
              await firestoreTransport.authorize(uid);
              if (alive.current && account.current === uid) setCloudAccess('allowed');
            } catch (e) {
              const code = e && typeof e === 'object' && 'code' in e ? String(e.code) : '';
              if (alive.current && account.current === uid)
                setCloudAccess(
                  !['permission-denied', 'unauthenticated'].includes(code) &&
                    current.current.sync?.adminVerifiedAt
                    ? 'allowed'
                    : 'denied',
                );
              throw e;
            }
          },
        },
        () => alive.current && account.current === owner && navigator.onLine,
        (status) => {
          if (alive.current && account.current === owner) setCloudStatus(status);
        },
        force,
      );
    } catch (e) {
      if (alive.current && account.current === owner) {
        const code = e && typeof e === 'object' && 'code' in e ? String(e.code) : '';
        if (['permission-denied', 'unauthenticated'].includes(code)) {
          setCloudAccess('denied');
          setModal(null);
        }
        setCloudError(message(e));
        setCloudStatus('ซิงก์ไม่สำเร็จ ข้อมูลและคิวที่ค้างยังอยู่ในเครื่อง');
      }
    } finally {
      syncLock.current = false;
      if (alive.current) setBusy(false);
    }
  }
  useEffect(() => {
    if (online && ready && configured) void sync(false);
  }, [online, ready, owner]);
  useEffect(() => {
    if (!configured || !online || !ready) return;
    const timer = window.setInterval(() => void sync(false), 30000);
    return () => window.clearInterval(timer);
  }, [owner, online, ready]);
  const localOperations = Object.values(data.sync?.entries ?? {})
    .map((entry) => entry.desired.operationId)
    .join('|');
  const syncNeedsAttention =
    !!cloudError ||
    Object.values(data.sync?.entries ?? {}).some(
      (entry) => entry.status === 'conflict' || !!entry.error,
    ) ||
    integrityIssues(data).length > 0;
  useEffect(() => {
    if (!configured || !online || !ready) return;
    const timer = window.setTimeout(() => void sync(false), 500);
    return () => window.clearTimeout(timer);
  }, [localOperations, owner, online, ready]);
  // The timers and listeners below always call the sync of the current render.
  const syncNow = useRef(sync);
  useEffect(() => {
    syncNow.current = sync;
  });
  useEffect(() => {
    if (!configured || !online || !ready || !owner || cloudAccess !== 'allowed') return;
    let active = true,
      stop: (() => void) | undefined,
      timer: number | undefined;
    // A change that arrives while a sync is running is picked up right after it.
    const soon = () => {
      if (!active) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (syncLock.current) soon();
        else void syncNow.current(false);
      }, 800);
    };
    const visible = () => {
      if (document.visibilityState === 'visible') soon();
    };
    document.addEventListener('visibilitychange', visible);
    window.addEventListener('focus', soon);
    void import('./cloudFirestore')
      .then(({ firestoreTransport }) => {
        if (!active) return;
        stop = firestoreTransport.watch?.(
          owner,
          current.current.sync?.cursors ?? {},
          soon,
          // The 30 second sync keeps working when listening is unavailable.
          (error) => console.warn('realtime updates unavailable', error),
        );
      })
      .catch((error) => console.warn('realtime updates unavailable', error));
    return () => {
      active = false;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', visible);
      window.removeEventListener('focus', soon);
      stop?.();
    };
  }, [owner, online, ready, cloudAccess]);
  async function resolve(key: string, choice: 'local' | 'remote') {
    if (!alive.current || syncLock.current || !owner || !online) return;
    syncLock.current = true;
    setBusy(true);
    try {
      const { firestoreTransport } = await import('./cloudFirestore');
      await resolveConflict(
        owner,
        key,
        choice,
        firestoreTransport,
        () => alive.current && account.current === owner,
      );
    } catch (e) {
      if (alive.current && account.current === owner) setCloudError(message(e));
    } finally {
      syncLock.current = false;
      if (alive.current) setBusy(false);
    }
  }
  function message(e: unknown) {
    return connectionMessage(e);
  }
  function navigate(nextPage: string) {
    setPage(nextPage);
    setQuery('');
    if (ready) setError('');
    setNotice('');
    setDeleting(null);
    setViewing('');
    document.documentElement.scrollTop = 0;
  }
  async function createDemo() {
    if (demoBusy || writeLock.current) return;
    setDemoBusy(true);
    try {
      await change((old) => addDemoProject(old, owner));
      if (!alive.current || account.current !== owner) return;
      setReportProject(demoProjectId);
      navigate('reports');
      setNotice(
        'เปิดรายงานโครงการ DEMO แล้ว ข้อมูลสมมติแสดงตามรายการปัจจุบัน ยังไม่ยืนยันหลักฐานจริง',
      );
    } catch (error) {
      setError(message(error));
    } finally {
      if (alive.current && account.current === owner) setDemoBusy(false);
    }
  }
  function open(type: typeof modal, record: typeof editing = null) {
    if (!canManage && type !== 'trip') {
      setError('พนักงานดูข้อมูลนี้ได้ การแก้ไขต้องให้ผู้จัดการดำเนินการ');
      return;
    }
    setViewing('');
    if (type === 'trip') setTripSoilType(record && 'soilType' in record ? record.soilType : '');
    if (type === 'trip') {
      setTripTruck(record && 'truckId' in record ? record.truckId : '');
      setTripDriver(record && 'driverId' in record ? (record.driverId ?? '') : '');
      setTripSource(record && 'sourceId' in record ? record.sourceId : '');
    }
    if (type === 'trip')
      setTripProject(
        record && 'projectId' in record
          ? record.projectId
          : projectPreference.id || active[0]?.id || '',
      );
    setEditing(record);
    setModal(type);
    setError('');
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (writeLock.current) return;
    const form = new FormData(event.currentTarget),
      get = (key: string) => String(form.get(key) ?? '').trim(),
      now = new Date().toISOString(),
      base = {
        id: editing?.id ?? crypto.randomUUID(),
        createdAt: editing?.createdAt ?? now,
        updatedAt: now,
      };
    try {
      if (modal === 'project') {
        const record: Project = {
          ...base,
          name: get('name'),
          customer: get('customer'),
          ...Object.fromEntries(
            ['customerPhone', 'customerPhone2', 'customerLine']
              .map((key) => [key, get(key)])
              .filter(([, value]) => value),
          ),
          location: get('location'),
          ...parseCoordinateInput(get('coordinates')),
          startDate: get('startDate'),
          endDate: get('endDate'),
          description: get('description'),
          status: get('status') as Project['status'],
        };
        validateProject(record);
        await change((old) => ({
          ...old,
          projects: [...old.projects.filter((p) => p.id !== record.id), record],
          audit: [
            ...old.audit,
            {
              id: crypto.randomUUID(),
              entityId: record.id,
              action: editing ? 'update' : 'create',
              at: now,
              actor: actorUid(owner),
              before: editing,
              after: record,
            },
          ],
        }));
      } else if (modal === 'master') {
        const record: Master = {
          ...base,
          kind,
          name: get('name'),
          detail: get('detail'),
          capacity: Number(get('capacity') || 0),
          active: get('active') === 'true',
          tagIds: usesTags(kind) ? form.getAll('tagIds').map(String) : [],
          ...(kind === 'truck'
            ? {
                province: get('province'),
                phone: get('phone'),
                nickname: get('nickname'),
                truckType: (get('truckType') || undefined) as Master['truckType'],
                driverId: get('driverId'),
              }
            : {}),
          ...(kind === 'driver' ? { phone: get('phone'), nickname: get('nickname') } : {}),
        };
        await change((old) =>
          saveTruckWithDriver(
            old,
            record,
            owner,
            get('newDriverName'),
            form.has('driverName') ? get('driverName') : undefined,
          ),
        );
      } else {
        const record: Trip = {
          ...base,
          projectId: get('projectId'),
          truckId: get('truckId'),
          driverId: get('driverId'),
          sourceId: get('sourceId'),
          date: get('date'),
          time: get('time'),
          soilType: get('soilType'),
          notes: get('notes'),
          syncStatus: 'pending',
          revision: editing && 'revision' in editing ? editing.revision + 1 : 1,
        };
        await change((old) => saveTrip(old, record, owner));
      }
      if (!alive.current || account.current !== owner) return;
      setModal(null);
      setNotice('บันทึกในเครื่องเรียบร้อย');
    } catch (e) {
      setError(message(e));
    }
  }
  async function recordFor(projectId: string) {
    try {
      const stored = await loadDailyUi(owner);
      await saveDailyUi(owner, {
        ...(stored ?? { date: workDate(), reason: '', drafts: {} }),
        project: projectId,
      });
      navigate('record');
    } catch (e) {
      setError(message(e));
    }
  }
  function askDelete(type: DeletableType, record: Project | Master | Trip) {
    if (!canManage) return;
    setError('');
    setNotice('');
    setViewing('');
    const label =
      'date' in record
        ? `เที่ยวรถ ${displayDate(record.date)} ${record.time}`
        : 'kind' in record
          ? `${labels[record.kind]} ${record.name}`
          : `โครงการ ${record.name}`;
    setDeleting({ type, record, label });
  }
  const todayTrips = data.trips.filter((t) => t.date === workDate()),
    pending = data.sync
      ? Object.values(data.sync.entries).filter((entry) => entry.status !== 'synced').length
      : data.trips.filter((t) => t.syncStatus !== 'synced').length,
    active = data.projects.filter((p) => p.status === 'active'),
    trucks = data.masters.filter((m) => m.kind === 'truck');
  const tripRows = data.trips
    .filter(
      (t) =>
        (!date || t.date === date) &&
        (!filter || t.projectId === filter) &&
        (!query ||
          [data.masters.find((m) => m.id === t.truckId)?.name, t.notes, t.soilType]
            .join(' ')
            .includes(query)),
    )
    .sort((a, b) => b.date.localeCompare(a.date) || b.time.localeCompare(a.time));
  const projectTripCounts = new Map<string, number>();
  if (page === 'projects' || page === 'overview')
    for (const row of reportRows(data, emptyReportFilter))
      projectTripCounts.set(row.project, (projectTripCounts.get(row.project) ?? 0) + row.trips);
  const masterName = (id: string) => data.masters.find((m) => m.id === id)?.name ?? '—';
  const fleetView = kind === 'truck' || kind === 'driver';
  // Team tags are a fleet concept; other master kinds never filter or show them.
  const visibleMasters = data.masters.filter(
    (master) =>
      master.kind === kind && matchesMaster({ ...master, tagIds: [] }, data.masters, query, ''),
  );
  const viewed = data.projects.find((p) => p.id === viewing);
  const access = canManage ? { data, owner, onChange: change } : undefined;
  const shownProjects = data.projects.filter(
    (p) =>
      (!projectStatus || p.status === projectStatus) &&
      [p.name, p.customer, p.location].join(' ').includes(query),
  );
  function exportCSV() {
    const content = csv([
      ['วันที่', 'เวลา', 'โครงการ', 'ทะเบียนรถ', 'คนขับ', 'แหล่งดิน', 'ชนิดดิน', 'สถานะ'],
      ...tripRows.map((t) => [
        displayDate(t.date),
        t.time,
        data.projects.find((p) => p.id === t.projectId)?.name ?? '',
        masterName(t.truckId),
        masterName(t.driverId),
        masterName(t.sourceId),
        t.soilType,
        t.syncStatus === 'synced' ? 'ซิงก์แล้ว' : 'รอซิงก์',
      ]),
    ]);
    const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `trip-report-${workDate()}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
  const input = (name: string, label: string, type = 'text', required = false) => (
    <Field label={label}>
      <input
        name={name}
        type={type}
        required={required}
        defaultValue={
          editing
            ? String((editing as unknown as Record<string, unknown>)[name] ?? '')
            : type === 'date' && name !== 'endDate'
              ? workDate()
              : ''
        }
      />
    </Field>
  );
  if (configured && !owner) return <LoginPage onLogin={login} online={online} />;
  if (
    configured &&
    owner &&
    cloudAccess !== 'allowed' &&
    !(cloudAccess !== 'denied' && !online && data.sync?.adminVerifiedAt)
  )
    return (
      <main>
        <h1>
          {cloudAccess === 'denied'
            ? workspace
              ? 'ไม่สามารถตรวจสอบสิทธิ์บริษัทได้'
              : 'ไม่สามารถตรวจสอบสิทธิ์ Admin ได้'
            : workspace
              ? 'กำลังตรวจสอบสิทธิ์บริษัท'
              : 'กำลังตรวจสอบสิทธิ์ Admin'}
        </h1>
        <p role="alert">
          {cloudError ||
            error ||
            (!online
              ? 'ต้องออนไลน์เพื่อตรวจสอบสิทธิ์ครั้งแรก ข้อมูลในเครื่องยังถูกเก็บไว้'
              : 'กำลังติดต่อ Cloud')}
        </p>
        <button disabled={busy || !online || !ready} onClick={() => void sync()}>
          ลองตรวจสอบสิทธิ์ใหม่
        </button>
        <button onClick={() => void logout().catch((e) => setError(message(e)))}>ออกจากระบบ</button>
      </main>
    );
  return (
    <div className="shell">
      <a className="skip-link" href="#main-content">
        ข้ามไปเนื้อหาหลัก
      </a>
      <aside className="sidebar">
        <div className="brand">
          <img className="company-logo" src={companyLogo} alt={companyName} />
        </div>
        <SideNav
          page={page}
          canManage={canManage}
          pending={pending}
          attention={syncNeedsAttention}
          onNavigate={navigate}
        />
        <div className="sidebar-bottom">
          <div className="site-note">
            <span className="live-dot" /> พร้อมสำหรับงานภาคสนาม
            <small>ข้อมูลสำคัญ อยู่ใกล้คุณเสมอ</small>
          </div>
          <div className="profile">
            <span>AD</span>
            <div>
              <b>
                {companyRole(owner) === 'owner'
                  ? 'เจ้าของกิจการ'
                  : companyRole(owner) === 'manager'
                    ? 'ผู้จัดการ'
                    : 'พนักงานบันทึกข้อมูล'}
              </b>
              <small>{configured ? 'บัญชี Google' : 'พื้นที่ทำงานในเครื่อง'}</small>
            </div>
            {configured && (
              <button
                aria-label="ออกจากระบบ"
                onClick={() => logout().catch((e) => setError(message(e)))}
              >
                <LogOut size={17} />
              </button>
            )}
          </div>
        </div>
      </aside>
      <div className="workspace">
        <header className={workspace ? 'company-header' : undefined}>
          <div>
            <span className="breadcrumb">พื้นที่ทำงาน</span>
            <span className="slash">/</span>
            <b>{pageTitles[page]}</b>
            {workspace && (
              <span className="workspace-identity" aria-label="สิทธิ์บริษัทปัจจุบัน">
                {workspace.name || 'บริษัท'} · {roleLabel}
              </span>
            )}
          </div>
          <div className="header-right">
            {!configured && <span className="badge pending">โหมดในเครื่อง</span>}
            <span className={online ? 'online' : 'offline'}>
              {online ? <Wifi size={14} /> : <WifiOff size={14} />} {online ? 'ออนไลน์' : 'ออฟไลน์'}
            </span>
            <span className="header-date">{displayDate(workDate())}</span>
          </div>
        </header>
        <main className="workspace-main" id="main-content" tabIndex={-1}>
          <div className="page-title">
            <div>
              <span className="eyebrow">พื้นที่ทำงานของคุณ</span>
              <h1>{page === 'overview' ? 'ภาพรวมการทำงาน' : pageTitles[page]}</h1>
              <p>{pageDescription(page)}</p>
            </div>
            {page === 'masters' && fleetView && canManage && (
              <div className="page-actions">
                <button
                  className="primary"
                  onClick={() => {
                    setKind('truck');
                    open('master');
                  }}
                >
                  <Plus size={18} aria-hidden="true" /> เพิ่มรถและคนขับ
                </button>
                <button
                  className="secondary"
                  onClick={() => {
                    setKind('driver');
                    open('master');
                  }}
                >
                  เพิ่มคนขับที่ยังไม่มีรถ
                </button>
                <button
                  className="secondary"
                  aria-expanded={importOpen}
                  aria-controls="fleet-import"
                  onClick={() => setImportOpen((value) => !value)}
                >
                  <RefreshCw size={16} aria-hidden="true" /> นำเข้า / ซิงก์ Google Sheets
                </button>
              </div>
            )}
            {['projects', 'masters'].includes(page) &&
              canManage &&
              !(page === 'masters' && fleetView) && (
                <button
                  className="primary"
                  onClick={() => open(page === 'projects' ? 'project' : 'master')}
                >
                  <Plus size={18} />
                  {page === 'projects' ? 'เพิ่มโครงการ' : 'เพิ่มข้อมูล'}
                </button>
              )}
          </div>
          {page !== 'record' && <PageGuide page={page} />}
          {error && (
            <div className="alert error" role="alert">
              {error}
              <button aria-label="ปิดข้อผิดพลาด" onClick={() => setError('')}>
                <X size={16} />
              </button>
            </div>
          )}
          {notice && (
            <div className="alert" role="status">
              <Check size={16} />
              {notice}
              <button aria-label="ปิดข้อความ" onClick={() => setNotice('')}>
                <X size={16} />
              </button>
            </div>
          )}
          {!ready ? (
            <p>กำลังเปิดข้อมูลในเครื่อง…</p>
          ) : (
            <>
              {page === 'sync' && (
                <>
                  <CloudSyncPanel
                    owner={owner}
                    data={data}
                    configured={configured}
                    online={online}
                    busy={busy}
                    status={cloudStatus}
                    failure={cloudError}
                    onSync={sync}
                    onResolve={resolve}
                  />
                  {canManage && <BackupRestorePanel key={`restore:${owner}`} owner={owner} />}
                </>
              )}
              {page === 'overview' && (
                <>
                  {canManage && (
                    <section
                      className="demo-project-card"
                      aria-label="ข้อมูลตัวอย่างสำหรับทดลองใช้งาน"
                    >
                      <div>
                        <span className="demo-tag">DEMO · ข้อมูลสมมติ</span>
                        <h2>ลองดูหน้าจอและรายงานด้วยข้อมูลตัวอย่าง</h2>
                        <p>
                          ชุดข้อมูลเริ่มต้น: รถ 2 คัน · งาน 5 วัน · 80 เที่ยว · 1,200 m³ พร้อมราคา
                          ค่าใช้จ่าย และงานสำรวจ แยกเป็นโครงการ DEMO
                          เปลี่ยนเป็นฉบับร่างได้ที่เมนูโครงการ
                        </p>
                        <p className="demo-note">
                          สร้างในพื้นที่ข้อมูลที่คุณใช้อยู่ และรอซิงก์ตามปกติ
                          ไม่ใช่ยอดงานจริงหรือหลักฐานที่ยืนยันแล้ว
                        </p>
                      </div>
                      <button
                        className="secondary"
                        disabled={busy || demoBusy}
                        onClick={() => void createDemo()}
                      >
                        {demoBusy
                          ? 'กำลังเตรียมข้อมูลตัวอย่าง…'
                          : data.projects.some((p) => p.id === demoProjectId)
                            ? 'เปิดรายงาน DEMO'
                            : 'สร้างโครงการ DEMO และดูรายงาน'}
                      </button>
                    </section>
                  )}
                  <section className="hero">
                    <div>
                      <span className="hero-tag">
                        <span className="live-dot" /> FIELD OPERATIONS
                      </span>
                      <h2>
                        เริ่มต้นวันทำงาน
                        <br />
                        ด้วยข้อมูลที่พร้อมกว่า
                      </h2>
                      <p>ติดตามโครงการ บันทึกเที่ยวรถ และดูความคืบหน้าของวันนี้</p>
                      <button onClick={() => navigate('record')}>
                        ไปหน้าบันทึกเที่ยว <ArrowUpRight size={17} />
                      </button>
                    </div>
                    <div className="hero-art" aria-hidden="true">
                      <div className="sun" />
                      <Mountain size={250} strokeWidth={0.8} />
                      <Truck size={100} strokeWidth={1.2} />
                      <span>BUILD ON SOLID GROUND.</span>
                    </div>
                  </section>
                  <section className="stats">
                    {(
                      [
                        [
                          'เที่ยวรถวันนี้',
                          reportTotals(
                            reportRows(data, {
                              ...emptyReportFilter,
                              from: workDate(),
                              to: workDate(),
                            }),
                          ).trips,
                          'เที่ยว',
                          Truck,
                        ],
                        ['โครงการที่ดำเนินการ', active.length, 'โครงการ', FolderOpen],
                        [
                          'รถบรรทุกพร้อมใช้งาน',
                          trucks.filter((t) => t.active).length,
                          'คัน',
                          Database,
                        ],
                        ['รายการรอซิงก์', pending, 'รายการ', RefreshCw],
                      ] as const
                    ).map(([title, value, unit, Icon], i) => (
                      <article key={String(title)}>
                        <div className="stat-top">
                          <span>{String(title)}</span>
                          <span className={'stat-icon tone-' + i}>
                            <Icon size={19} />
                          </span>
                        </div>
                        <div className="stat-value">
                          {String(value)} <small>{String(unit)}</small>
                        </div>
                        <small className="muted">
                          {i === 3
                            ? 'เก็บอยู่ในอุปกรณ์นี้'
                            : i === 0
                              ? 'นับตามวันที่ทำงาน ประเทศไทย'
                              : 'ข้อมูลจากพื้นที่ทำงานของคุณ'}
                        </small>
                      </article>
                    ))}
                  </section>
                  <OperationsDashboard
                    owner={owner}
                    data={data}
                    onDaily={() => navigate('daily')}
                  />
                  <div className="dashboard-grid">
                    <section className="panel">
                      <div className="section-heading">
                        <div>
                          <h2>โครงการที่กำลังดำเนินการ</h2>
                          <p>ติดตามงานที่คุณดูแล</p>
                        </div>
                        <button className="text-button" onClick={() => navigate('projects')}>
                          ดูทั้งหมด <ArrowUpRight size={15} />
                        </button>
                      </div>
                      {active.length ? (
                        active.slice(0, 4).map((p) => (
                          <button
                            className="project-row"
                            key={p.id}
                            onClick={() => open('project', p)}
                          >
                            <span className="project-symbol">
                              <FolderOpen size={22} />
                            </span>
                            <span>
                              <b>{p.name}</b>
                              <small>{p.location || 'ยังไม่ระบุสถานที่'}</small>
                            </span>
                            <span className="badge">{projectTripCounts.get(p.id) ?? 0} เที่ยว</span>
                            <ArrowUpRight size={16} />
                          </button>
                        ))
                      ) : (
                        <div className="empty">
                          <FolderOpen size={34} />
                          <h3>เริ่มต้นโครงการแรก</h3>
                          <p>เพิ่มโครงการเพื่อเริ่มบันทึกการทำงาน</p>
                          <button className="secondary" onClick={() => open('project')}>
                            <Plus size={16} /> เพิ่มโครงการ
                          </button>
                        </div>
                      )}
                    </section>
                    <section className="panel checklist">
                      <span className="eyebrow">GETTING STARTED</span>
                      <h2>เตรียมพร้อมก่อนออกหน้างาน</h2>
                      <p>ตั้งค่าครั้งเดียว ใช้งานได้ทุกวัน</p>
                      {[
                        [data.projects.length > 0, 'เพิ่มโครงการแรก', 'projects'],
                        [trucks.length > 0, 'เพิ่มรถบรรทุก', 'masters'],
                        [
                          data.trips.length > 0 ||
                            (data.workspaces ?? []).some((item) => item.recordType === 'daily'),
                          'บันทึกเที่ยวดิน',
                          'record',
                        ],
                        [configured, 'เชื่อมต่อระบบคลาวด์', 'settings'],
                      ].map(([done, title, target], i) => (
                        <button key={String(title)} onClick={() => navigate(String(target))}>
                          <span className={done ? 'step done' : 'step'}>
                            {done ? <Check size={14} /> : i + 1}
                          </span>
                          <span>{String(title)}</span>
                          <ArrowUpRight size={15} />
                        </button>
                      ))}
                    </section>
                  </div>
                </>
              )}
              {page === 'record' && projectPreference.ready && (
                <Suspense fallback={<p>กำลังเปิดหน้าบันทึกเที่ยว…</p>}>
                  <QuickRecordPanel
                    key={owner}
                    owner={owner}
                    data={data}
                    defaultProject={projectPreference.id}
                    online={online}
                    onChange={change}
                    onReconcile={() => navigate('daily')}
                    onSetup={(target) => navigate(target)}
                  />
                </Suspense>
              )}
              {page === 'daily' && projectPreference.ready && (
                <Suspense fallback={<p>กำลังเปิดงานรายวัน…</p>}>
                  <DailyPanel
                    key={owner}
                    owner={owner}
                    defaultProject={projectPreference.id}
                    data={data}
                    onChange={change}
                    online={online}
                  />
                </Suspense>
              )}
              {page === 'reports' && (
                <Suspense fallback={<p>กำลังเปิดรายงาน…</p>}>
                  <ReportsPanel
                    key={`${owner}:${reportProject}`}
                    data={data}
                    initialProject={reportProject}
                    showMoney={canManage}
                  />
                </Suspense>
              )}
              {page === 'finance' && canManage && projectPreference.ready && (
                <Suspense fallback={<p>กำลังเปิดการเงิน…</p>}>
                  <FinancePanel
                    key={owner}
                    owner={owner}
                    data={data}
                    defaultProject={projectPreference.id}
                    onChange={change}
                  />
                </Suspense>
              )}
              {page === 'survey' && projectPreference.ready && (
                <Suspense fallback={<p>กำลังเปิดงานสำรวจ…</p>}>
                  <SurveyPanel
                    key={owner}
                    data={data}
                    owner={owner}
                    defaultProject={projectPreference.id}
                    onChange={change}
                  />
                </Suspense>
              )}
              {page === 'projects' && (
                <>
                  <div className="toolbar">
                    <Search size={17} />
                    <input
                      placeholder="ค้นหาโครงการหรือลูกค้า"
                      aria-label="ค้นหาโครงการ"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                    />
                    <SearchableSelect
                      aria-label="กรองสถานะโครงการ"
                      value={projectStatus}
                      onChange={(e) => setProjectStatus(e.target.value)}
                    >
                      <option value="">ทุกสถานะ</option>
                      {Object.entries(statusText).map(([id, title]) => (
                        <option key={id} value={id}>
                          สถานะ: {title}
                        </option>
                      ))}
                    </SearchableSelect>
                  </div>
                  <SelectableList
                    items={shownProjects}
                    scope={`${owner}|${query}|${projectStatus}`}
                    type="project"
                    label={(p) => `โครงการ ${p.name}`}
                    access={access}
                  >
                    {({ rows, box, selected }) => (
                      <div className="project-grid">
                        {rows.map((p) => (
                          <article
                            className={'panel project-card' + (selected(p) ? ' selected' : '')}
                            key={p.id}
                          >
                            {box(p)}
                            <span className={'badge ' + p.status}>{statusText[p.status]}</span>
                            <FolderOpen className="card-folder" size={30} />
                            <h2>{p.name}</h2>
                            <p>
                              {p.customer || 'ยังไม่ระบุลูกค้า'} ·{' '}
                              {p.location || 'ยังไม่ระบุสถานที่'}
                            </p>
                            <CustomerContact project={p} />
                            <ProjectCoordinates latitude={p.latitude} longitude={p.longitude} />
                            <p>
                              {p.startDate ? displayDate(p.startDate) : '—'} →{' '}
                              {p.endDate ? displayDate(p.endDate) : 'ยังไม่กำหนด'}
                            </p>
                            {p.status === 'active' && (
                              <button
                                className="primary"
                                aria-label={`บันทึกเที่ยวของ ${p.name}`}
                                onClick={() => void recordFor(p.id)}
                              >
                                เปิดบันทึกเที่ยว
                              </button>
                            )}
                            <div className="card-foot">
                              <b>{projectTripCounts.get(p.id) ?? 0} เที่ยวรถ</b>
                              <RowActions
                                name={p.name}
                                onView={() => setViewing(p.id)}
                                onEdit={canManage ? () => open('project', p) : undefined}
                                onDelete={canManage ? () => askDelete('project', p) : undefined}
                              />
                            </div>
                          </article>
                        ))}
                      </div>
                    )}
                  </SelectableList>
                  {data.projects.length > 0 && !shownProjects.length && (
                    <p className="empty">ไม่พบโครงการตามคำค้น</p>
                  )}
                  {!data.projects.length && (
                    <Empty text="ยังไม่มีโครงการ" action={() => open('project')} />
                  )}
                </>
              )}
              {page === 'masters' && (
                <>
                  <div className="tabs">
                    {Object.entries(labels)
                      .filter(([id]) => id !== 'soilPrice' && id !== 'driver')
                      .map(([id, title]) => (
                        <button
                          className={
                            kind === id || (id === 'truck' && kind === 'driver') ? 'active' : ''
                          }
                          key={id}
                          onClick={() => {
                            setKind(id as Master['kind']);
                            setQuery('');
                          }}
                        >
                          {id === 'truck' ? 'รถและคนขับ' : title}
                        </button>
                      ))}
                  </div>
                  <div className="toolbar wrap">
                    <Search size={17} />
                    <input
                      aria-label="ค้นหาข้อมูลพื้นฐาน"
                      placeholder={
                        fleetView
                          ? 'พิมพ์ทะเบียน ชื่อคนขับ เบอร์โทร หรือทีม'
                          : 'ค้นหาชื่อหรือรายละเอียด'
                      }
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                    />
                    {fleetView && (
                      <SearchableSelect
                        aria-label="กรองแท็กทีม"
                        value={masterTagFilter}
                        onChange={(event) => setMasterTagFilter(event.target.value)}
                      >
                        <option value="">ทุกแท็กทีม</option>
                        {data.masters
                          .filter((item) => item.kind === 'tag')
                          .map((tag) => (
                            <option value={tag.id} key={tag.id}>
                              {tag.name}
                              {!tag.active ? ' (ปิดใช้งาน)' : ''}
                            </option>
                          ))}
                      </SearchableSelect>
                    )}
                    {fleetView && (
                      <SearchableSelect
                        aria-label="กรองประเภทรถ"
                        value={truckTypeFilter}
                        onChange={(event) => setTruckTypeFilter(event.target.value)}
                      >
                        <option value="">ทุกประเภทรถ</option>
                        {Object.entries(truckTypes).map(([id, title]) => (
                          <option key={id} value={id}>
                            {title}
                          </option>
                        ))}
                      </SearchableSelect>
                    )}
                  </div>
                  {fleetView && canManage && (
                    <div id="fleet-import" className="content-stack" hidden={!importOpen}>
                      <TruckExcelPanel
                        data={data}
                        visibleTrucks={
                          fleetRows(data, query, masterTagFilter, truckTypeFilter).trucks
                        }
                        actor={owner}
                        onChange={change}
                      />
                      {importOpen && (
                        <FleetResetPanel data={data} actor={owner} onChange={change} />
                      )}
                    </div>
                  )}
                  {(kind === 'source' || kind === 'soilType') && canManage && (
                    <NameImportPanel
                      key={`${owner}:${kind}`}
                      kind={kind}
                      data={data}
                      actor={owner}
                      onChange={change}
                    />
                  )}
                  {fleetView ? (
                    <FleetList
                      data={data}
                      query={query}
                      tagId={masterTagFilter}
                      truckType={truckTypeFilter}
                      canManage={canManage}
                      onEdit={(record) => {
                        setKind(record.kind);
                        open('master', record);
                      }}
                      onDelete={(record) => askDelete('master', record)}
                      access={access}
                    />
                  ) : (
                    <>
                      <SelectableList
                        key={kind}
                        items={visibleMasters}
                        scope={`${owner}|${kind}|${query}`}
                        type="master"
                        label={(m) => `${labels[m.kind]} ${m.name}`}
                        access={access}
                      >
                        {({ rows, box, selected }) => (
                          <div className="panel list">
                            {rows.map((m) => (
                              <div
                                className={'data-row' + (selected(m) ? ' selected' : '')}
                                key={m.id}
                              >
                                {box(m)}
                                <span className="project-symbol">
                                  <Database size={20} aria-hidden="true" />
                                </span>
                                <span className="data-row-text">
                                  <b>{m.name}</b>
                                  <small>{m.detail || 'ไม่มีรายละเอียดเพิ่มเติม'}</small>
                                </span>
                                <span className={'badge ' + (!m.active ? 'archived' : '')}>
                                  {m.active ? 'ใช้งาน' : 'ปิดใช้งาน'}
                                </span>
                                {canManage && (
                                  <span className="data-row-actions">
                                    <RowActions
                                      name={m.name}
                                      onEdit={() => open('master', m)}
                                      onDelete={() => askDelete('master', m)}
                                    />
                                  </span>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </SelectableList>
                      {data.masters.some((m) => m.kind === kind) && !visibleMasters.length && (
                        <p className="empty">ไม่พบข้อมูลตามตัวกรองที่เลือก</p>
                      )}
                      {!data.masters.some((m) => m.kind === kind) && (
                        <Empty
                          text={`ยังไม่มีข้อมูล${labels[kind]}`}
                          action={() => open('master')}
                        />
                      )}
                    </>
                  )}
                  {kind === 'tag' && <TeamOverview data={data} />}
                  {kind === 'soilType' && (
                    <SoilPricesPanel
                      data={data}
                      actor={owner}
                      canManage={canManage}
                      onChange={change}
                    />
                  )}
                </>
              )}
              {page === 'trips' && (
                <div className="toolbar view-selector">
                  <label>
                    มุมมองเที่ยวรถ
                    <SearchableSelect
                      aria-label="มุมมองเที่ยวรถ"
                      value={tripView}
                      onChange={(event) => setTripView(event.target.value)}
                    >
                      <option value="records">รายการเที่ยวรถ</option>
                      <option value="duplicates">ตรวจเที่ยวที่อาจซ้ำ</option>
                    </SearchableSelect>
                  </label>
                </div>
              )}
              {page === 'trips' && tripView === 'duplicates' && (
                <DuplicateReviewPanel
                  key={`duplicates:${owner}`}
                  owner={owner}
                  data={data}
                  onOpen={(id) => {
                    const trip = data.trips.find((trip) => trip.id === id);
                    if (trip) open('trip', trip);
                  }}
                />
              )}
              {page === 'trips' && tripView === 'records' && (
                <>
                  <div className="report-meta print-only">
                    <h2>
                      รายงานเที่ยวรถ ·{' '}
                      {filter ? data.projects.find((p) => p.id === filter)?.name : 'ทุกโครงการ'}
                    </h2>
                    <p>
                      วันที่ทำงาน: {date || 'ทุกวัน'} · ออกรายงาน: {workDate()} · รวม{' '}
                      {tripRows.length} เที่ยว · รอซิงก์{' '}
                      {tripRows.filter((t) => t.syncStatus !== 'synced').length} เที่ยว
                    </p>
                  </div>
                  <div className="toolbar wrap">
                    <Search size={17} />
                    <input
                      placeholder="ค้นหาทะเบียนรถ / หมายเหตุ"
                      aria-label="ค้นหาเที่ยวรถ"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                    />
                    <label className="all-dates-filter">
                      <input
                        type="checkbox"
                        checked={!date}
                        onChange={(e) => setDate(e.target.checked ? '' : workDate())}
                      />
                      ทุกวันที่
                    </label>
                    <input
                      aria-label="วันที่เที่ยวรถ"
                      type="date"
                      value={date}
                      disabled={!date}
                      onChange={(e) => setDate(e.target.value)}
                    />
                    <SearchableSelect
                      aria-label="กรองโครงการ"
                      value={filter}
                      onChange={(e) => setFilter(e.target.value)}
                    >
                      <option value="">ทุกโครงการ</option>
                      {data.projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </SearchableSelect>
                    <button className="secondary" onClick={exportCSV}>
                      <Download size={16} /> CSV
                    </button>
                    <button className="secondary" onClick={() => window.print()}>
                      พิมพ์ / PDF
                    </button>
                  </div>
                  <div className="panel">
                    <div className="section-heading trip-list-heading">
                      <h2>
                        รายการเที่ยวรถ <span className="badge">{tripRows.length} เที่ยว</span>
                      </h2>
                    </div>
                    <SelectableList
                      items={tripRows}
                      scope={`${owner}|${date}|${filter}|${query}`}
                      type="trip"
                      label={(t) =>
                        `เที่ยวรถ ${displayDate(t.date)} ${t.time} ${masterName(t.truckId)}`
                      }
                      boxLabel={(t) => `เที่ยวเวลา ${t.time}`}
                      access={access}
                      headerCheckbox
                    >
                      {({ rows, box, selected, selectAll }) => (
                        <div className="table-wrap">
                          <table>
                            <thead>
                              <tr>
                                {access && <th>{selectAll}</th>}
                                <th>วันที่ / เวลา</th>
                                <th>ทะเบียนรถ</th>
                                <th>โครงการ</th>
                                <th>แหล่งดิน</th>
                                <th>สถานะ</th>
                                <th />
                              </tr>
                            </thead>
                            <tbody>
                              {rows.map((t) => (
                                <tr key={t.id} className={selected(t) ? 'selected' : ''}>
                                  {access && <td>{box(t)}</td>}
                                  <td>
                                    {displayDate(t.date)}
                                    <small>{t.time}</small>
                                  </td>
                                  <td>
                                    <b>{masterName(t.truckId)}</b>
                                    <small>{masterName(t.driverId)}</small>
                                  </td>
                                  <td>{data.projects.find((p) => p.id === t.projectId)?.name}</td>
                                  <td>{masterName(t.sourceId)}</td>
                                  <td>
                                    <span
                                      className={
                                        'badge ' + (t.syncStatus !== 'synced' ? 'pending' : '')
                                      }
                                    >
                                      {t.syncStatus === 'synced' ? 'ซิงก์แล้ว' : 'รอซิงก์'}
                                    </span>
                                  </td>
                                  <td>
                                    <RowActions
                                      name={`เที่ยวรถ ${t.time}`}
                                      onEdit={() => open('trip', t)}
                                      onDelete={canManage ? () => askDelete('trip', t) : undefined}
                                    />
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </SelectableList>
                    {!tripRows.length && (
                      <p className="empty">ยังไม่มีเที่ยวรถตามเงื่อนไขที่เลือก</p>
                    )}
                    <div className="table-note">
                      รายการรอซิงก์ยังไม่ใช่ข้อมูลยืนยัน · การซิงก์ไม่เท่ากับการตรวจสอบหลักฐานรายวัน
                    </div>
                  </div>
                </>
              )}
              {page === 'survey' && <Calculation />}
              {page === 'settings' && (
                <div className="settings-grid">
                  <section className="panel padded">
                    <h2>การเชื่อมต่อ</h2>
                    <p>
                      Firebase:{' '}
                      <span className="badge">
                        {configured ? 'ตั้งค่าแล้ว' : 'ยังไม่ได้ตั้งค่า'}
                      </span>
                    </p>
                    <p>Google Drive: จัดการการเชื่อมต่อและคิวเอกสารด้านล่าง</p>
                    <p>
                      หากยังไม่ได้เชื่อมบริการ
                      กรุณาติดต่อผู้ดูแลเพื่อตั้งค่าบัญชีและสิทธิ์ใช้งานคลาวด์
                    </p>
                  </section>
                  <section className="panel padded" aria-label="โครงการเริ่มต้น">
                    <h2>โครงการเริ่มต้น</h2>
                    <p>ใช้เริ่มกรอกงานใหม่ในบัญชีและ browser นี้ ไม่เปลี่ยนงานหรือแบบร่างเดิม</p>
                    <label>
                      เลือกโครงการเริ่มต้น
                      <SearchableSelect
                        aria-label="เลือกโครงการเริ่มต้น"
                        value={projectPreference.id}
                        disabled={!projectPreference.ready || projectPreference.saving}
                        onChange={(event) => void projectPreference.save(event.target.value)}
                      >
                        <option value="">ไม่กำหนด</option>
                        {data.projects
                          .filter((project) => project.status === 'active')
                          .map((project) => (
                            <option key={project.id} value={project.id}>
                              {project.name}
                            </option>
                          ))}
                      </SearchableSelect>
                    </label>
                    {projectPreference.saving && <p role="status">กำลังบันทึกการตั้งค่า…</p>}
                    {projectPreference.error && <p role="alert">{projectPreference.error}</p>}
                  </section>
                  {projectPreference.ready && (
                    <DrivePanel
                      defaultProject={projectPreference.id}
                      key={owner}
                      owner={owner}
                      projects={data.projects}
                      trips={data.trips}
                      online={online}
                    />
                  )}
                  {workspace?.role === 'owner' && <CompanyMembersPanel scope={workspace} />}
                  {onSwitchCompany && <button onClick={onSwitchCompany}>เปลี่ยนบริษัท</button>}
                  <section className="panel padded audit-panel">
                    <h2>ประวัติการเปลี่ยนแปลง</h2>
                    <p>{data.audit.length} เหตุการณ์ในเครื่อง</p>
                    <div
                      className="audit-scroll"
                      role="region"
                      aria-label="รายการประวัติการเปลี่ยนแปลง"
                      tabIndex={0}
                    >
                      {data.audit
                        .slice()
                        .reverse()
                        .map((a) => (
                          <div className="audit-row" key={a.id}>
                            <b>{a.action}</b>
                            <small>
                              {workTimestamp(a.at)} · {a.entityId.slice(0, 8)}
                            </small>
                          </div>
                        ))}
                      {!data.audit.length && <p>ยังไม่มีประวัติการเปลี่ยนแปลง</p>}
                    </div>
                  </section>
                </div>
              )}
            </>
          )}
          <footer>
            <span>{companyName}</span>
            <span>ออกแบบเพื่อทุกวันของงานก่อสร้าง</span>
          </footer>
        </main>
      </div>
      {viewed && (
        <div
          className="modal-backdrop"
          onKeyDown={(event) => event.key === 'Escape' && setViewing('')}
        >
          <section className="modal" role="dialog" aria-modal="true" aria-labelledby="view-title">
            <div className="section-heading">
              <div>
                <span className="eyebrow">PROJECT</span>
                <h2 id="view-title">{viewed.name}</h2>
              </div>
              <button autoFocus aria-label="ปิดรายละเอียด" onClick={() => setViewing('')}>
                <X />
              </button>
            </div>
            <div className="padded">
              <dl className="detail-list">
                {(
                  [
                    ['สถานะ', statusText[viewed.status]],
                    ['ลูกค้า', viewed.customer],
                    ['สถานที่', viewed.location],
                    ['วันเริ่มต้น', displayDate(viewed.startDate)],
                    ['วันสิ้นสุด', displayDate(viewed.endDate)],
                    ['รายละเอียด', viewed.description],
                    ['เที่ยวรถ', `${projectTripCounts.get(viewed.id) ?? 0} เที่ยว`],
                  ] as const
                ).map(([term, value]) => (
                  <div key={term}>
                    <dt>{term}</dt>
                    <dd>{value || '—'}</dd>
                  </div>
                ))}
              </dl>
              <CustomerContact project={viewed} />
              <ProjectCoordinates latitude={viewed.latitude} longitude={viewed.longitude} />
              {canManage && (
                <div className="confirm-actions">
                  <RowActions
                    name="โครงการนี้"
                    onEdit={() => open('project', viewed)}
                    onDelete={() => askDelete('project', viewed)}
                  />
                </div>
              )}
            </div>
          </section>
        </div>
      )}
      {modal && (
        <div className="modal-backdrop">
          <section className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
            <div className="section-heading">
              <div>
                <span className="eyebrow">WORKSPACE RECORD</span>
                <h2 id="modal-title">
                  {editing ? 'แก้ไข' : 'เพิ่ม'}
                  {modal === 'project'
                    ? 'โครงการ'
                    : modal === 'master'
                      ? kind === 'truck'
                        ? 'รถและคนขับ'
                        : labels[kind]
                      : 'เที่ยวรถ'}
                </h2>
              </div>
              <button aria-label="ปิดฟอร์ม" onClick={() => setModal(null)}>
                <X />
              </button>
            </div>
            <form onSubmit={submit}>
              <div className="form-grid">
                {modal === 'project' ? (
                  <>
                    {input('name', 'ชื่อโครงการ', 'text', true)}
                    {input('customer', 'ชื่อลูกค้า')}
                    {input('customerPhone', 'เบอร์โทรลูกค้า 1', 'tel')}
                    {input('customerPhone2', 'เบอร์โทรลูกค้า 2', 'tel')}
                    {input('customerLine', 'LINE ID ลูกค้า')}
                    {input('location', 'สถานที่')}
                    <Field label="พิกัด (Lat, Lng)">
                      <input
                        name="coordinates"
                        aria-label="พิกัด (Lat, Lng)"
                        type="text"
                        placeholder="เช่น 13.7563, 100.5018"
                        defaultValue={
                          editing &&
                          'latitude' in editing &&
                          editing.latitude !== undefined &&
                          editing.longitude !== undefined
                            ? `${editing.latitude}, ${editing.longitude}`
                            : ''
                        }
                      />
                      <small>ละติจูด, ลองจิจูด คั่นด้วยเครื่องหมาย ,</small>
                    </Field>
                    {input('startDate', 'วันเริ่มต้น', 'date')}
                    {input('endDate', 'วันสิ้นสุด', 'date')}
                    <Field label="สถานะ">
                      <SearchableSelect
                        name="status"
                        aria-label="สถานะโครงการ"
                        defaultValue={editing && 'status' in editing ? editing.status : 'active'}
                      >
                        {Object.entries(statusText).map(([key, title]) => (
                          <option key={key} value={key}>
                            {title}
                          </option>
                        ))}
                      </SearchableSelect>
                    </Field>
                    {input('description', 'รายละเอียด')}
                  </>
                ) : modal === 'master' ? (
                  <>
                    {kind === 'driver' ? (
                      <DriverNameFields
                        key={editing?.id ?? 'new'}
                        driver={editing && 'kind' in editing ? editing : null}
                      />
                    ) : (
                      input(
                        'name',
                        kind === 'truck'
                          ? 'ทะเบียนรถ'
                          : kind === 'soilType'
                            ? 'ชื่อชนิดดิน'
                            : kind === 'tag'
                              ? 'ชื่อแท็ก / ทีม'
                              : 'ชื่อ',
                        'text',
                        true,
                      )
                    )}
                    {input('detail', 'รายละเอียด')}
                    {kind === 'truck' && input('capacity', 'ความจุ (m³)', 'number')}
                    {kind === 'driver' && (
                      <>
                        <p>
                          รถประจำ:{' '}
                          {data.masters.find(
                            (truck) => truck.kind === 'truck' && truck.driverId === editing?.id,
                          )?.name ?? 'ยังไม่ผูกกับรถ'}{' '}
                          · ผูกหรือยกเลิกได้จากการแก้ไขรถบรรทุก
                        </p>
                      </>
                    )}
                    {kind === 'truck' && (
                      <>
                        {input('province', 'จังหวัดทะเบียน')}
                        <TruckDriverFields
                          key={editing?.id ?? 'new'}
                          masters={data.masters}
                          truck={editing && 'kind' in editing ? editing : null}
                        />
                        <Field label="ประเภทรถ">
                          <SearchableSelect
                            name="truckType"
                            aria-label="ประเภทรถ"
                            defaultValue={
                              editing && 'kind' in editing ? (editing.truckType ?? '') : ''
                            }
                          >
                            <option value="">ไม่ระบุ</option>
                            {Object.entries(truckTypes).map(([id, title]) => (
                              <option value={id} key={id}>
                                {title}
                              </option>
                            ))}
                          </SearchableSelect>
                        </Field>
                      </>
                    )}
                    {usesTags(kind) && (
                      <TagFields
                        masters={data.masters}
                        record={editing && 'kind' in editing ? editing : null}
                      />
                    )}
                    <Field label="สถานะ">
                      <SearchableSelect
                        name="active"
                        defaultValue={
                          editing && 'active' in editing ? String(editing.active) : 'true'
                        }
                      >
                        <option value="true">ใช้งาน</option>
                        <option value="false">ปิดใช้งาน</option>
                      </SearchableSelect>
                    </Field>
                  </>
                ) : (
                  <>
                    <ProjectPicker
                      projects={data.projects}
                      value={tripProject}
                      onChange={setTripProject}
                      onManage={() => {
                        setModal(null);
                        navigate('projects');
                        if (!data.projects.length) open('project');
                      }}
                    />
                    {(['truck', 'driver', 'source'] as const).map((type) => (
                      <Field key={type} label={labels[type] + (type === 'truck' ? ' *' : '')}>
                        <SearchableSelect
                          aria-label={labels[type] + (type === 'truck' ? ' *' : '')}
                          name={type + 'Id'}
                          required={type === 'truck'}
                          value={
                            type === 'truck'
                              ? tripTruck
                              : type === 'driver'
                                ? tripDriver
                                : tripSource
                          }
                          onChange={(event) => {
                            const id = event.target.value;
                            if (type === 'truck') {
                              setTripTruck(id);
                              setTripDriver(assignedDriver(data.masters, id));
                            }
                            if (type === 'driver') {
                              setTripDriver(id);
                              const truck = data.masters.find(
                                (item) =>
                                  item.kind === 'truck' &&
                                  item.active &&
                                  item.driverId === id &&
                                  id,
                              );
                              if (truck) setTripTruck(truck.id);
                            }
                            if (type === 'source') setTripSource(id);
                          }}
                        >
                          <option value="">เลือก{labels[type]}</option>
                          {data.masters
                            .filter((m) => m.kind === type && m.active)
                            .map((m) => (
                              <option
                                key={m.id}
                                value={m.id}
                                data-search={[
                                  m.nickname,
                                  m.phone,
                                  m.province,
                                  m.detail,
                                  m.kind === 'driver'
                                    ? data.masters.find((truck) => truck.driverId === m.id)?.name
                                    : masterName(m.driverId ?? ''),
                                ].join(' ')}
                              >
                                {m.name}
                              </option>
                            ))}
                        </SearchableSelect>
                        {!data.masters.some((m) => m.kind === type && m.active) && (
                          <small>
                            {data.masters.some((m) => m.kind === type)
                              ? `ข้อมูล${labels[type]}ถูกปิดใช้งาน เปิดใช้งานที่หน้าข้อมูลพื้นฐานก่อนเลือก`
                              : `ยังไม่มี${labels[type]}ในบัญชีและที่อยู่เว็บนี้ เพิ่มที่หน้าข้อมูลพื้นฐาน`}
                          </small>
                        )}
                      </Field>
                    ))}
                    {input('date', 'วันที่ทำงาน', 'date', true)}
                    <Field label="เวลา *">
                      <input
                        name="time"
                        type="time"
                        required
                        defaultValue={
                          editing && 'time' in editing
                            ? editing.time
                            : new Intl.DateTimeFormat('en-GB', {
                                timeZone: 'Asia/Bangkok',
                                hour: '2-digit',
                                minute: '2-digit',
                              }).format(new Date())
                        }
                      />
                    </Field>
                    <SoilTypePicker
                      masters={data.masters}
                      value={tripSoilType}
                      onChange={setTripSoilType}
                      sourceId={tripSource}
                      previousValue={
                        editing && 'soilType' in editing ? editing.soilType : undefined
                      }
                    />
                    {input('notes', 'หมายเหตุ')}
                  </>
                )}
              </div>
              {error && (
                <p className="form-error" role="alert">
                  {error}
                </p>
              )}
              <div className="form-actions">
                {editing && canManage && (
                  <button
                    type="button"
                    className="danger-outline"
                    onClick={() => askDelete(modal, editing)}
                  >
                    <Trash2 size={15} aria-hidden="true" /> ลบรายการโดยเก็บประวัติ
                  </button>
                )}
                <span>บันทึกลงอุปกรณ์ก่อนซิงก์</span>
                <button type="button" className="secondary" onClick={() => setModal(null)}>
                  ยกเลิก
                </button>
                <button className="primary" type="submit">
                  <Check size={17} />
                  บันทึกข้อมูล
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
      {deleting && (
        <DeleteRecordDialog
          data={data}
          owner={owner}
          type={deleting.type}
          record={deleting.record}
          label={deleting.label}
          onChange={change}
          onDone={(text) => {
            setDeleting(null);
            setModal(null);
            setNotice(text);
          }}
          onCancel={() => setDeleting(null)}
        />
      )}
      {owner !== 'local' &&
        owner &&
        (driveSyncRunning
          ? !driveSyncHidden
          : driveSyncOutcome && driveSyncOutcome.status !== 'skipped') && (
          <DriveSyncDialog
            outcome={driveSyncOutcome}
            running={driveSyncRunning}
            onClose={() => {
              if (driveSyncRunning) setDriveSyncHidden(true);
              else {
                setDriveSyncOutcome(null);
                setDriveSyncHidden(false);
              }
            }}
          />
        )}
    </div>
  );
}
function Empty({ text, action }: { text: string; action: () => void }) {
  return (
    <div className="empty">
      <Truck size={34} />
      <h3>{text}</h3>
      <p>เพิ่มข้อมูลเพื่อเริ่มต้นใช้งาน</p>
      <button className="secondary" onClick={action}>
        <Plus size={16} /> เพิ่มรายการ
      </button>
    </div>
  );
}
function Calculation() {
  const [result, setResult] = useState(''),
    [error, setError] = useState('');
  function calculate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget),
      n = (key: string) => Number(form.get(key));
    try {
      if (form.get('mode') === 'level') {
        const r = survey(n('bm'), n('bs'), n('reading'), n('target'));
        setResult(
          `HI ${number(r.hi)} m · RL ${number(r.rl)} m · ถม ${number(r.fill)} m · ตัด ${number(r.cut)} m`,
        );
      } else {
        const r = volume(n('area'), n('height'), n('factor'), n('settlement'), n('capacity'));
        setResult(
          `ดินบดอัด ${number(r.compacted)} m³ · เผื่อทรุดตัว ${number(r.allowance)} m³ · ดินหลวม ${number(r.loose)} m³ · ประมาณ ${number(r.trips)} เที่ยว`,
        );
      }
      setError('');
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <>
      <div className="settings-grid">
        {['level', 'volume'].map((mode) => (
          <form className="panel padded" key={mode} onSubmit={calculate}>
            <h2>{mode === 'level' ? 'คำนวณระดับดิน' : 'ประมาณปริมาตรดินถม'}</h2>
            <p>
              {mode === 'level'
                ? 'จุดตั้งกล้องเดียว · อ้างอิง Datum เดียวกัน'
                : 'กรณีพื้นที่และความสูงถมสม่ำเสมอ'}
            </p>
            <input type="hidden" name="mode" value={mode} />
            {(mode === 'level'
              ? [
                  ['bm', 'Benchmark RL (m)'],
                  ['bs', 'Backsight (m)'],
                  ['reading', 'Staff reading (m)'],
                  ['target', 'Target RL (m)'],
                ]
              : [
                  ['area', 'พื้นที่ (m²)'],
                  ['height', 'ความสูงถม (m)'],
                  ['factor', 'ตัวคูณดินหลวม / ดินบดอัด'],
                  ['settlement', 'เผื่อทรุดตัว (%)'],
                  ['capacity', 'ความจุรถ (m³/เที่ยว)'],
                ]
            ).map(([key, label]) => (
              <Field label={label} key={key}>
                <input name={key} type="number" step="any" required />
              </Field>
            ))}
            {mode === 'volume' && (
              <Field label="ที่มาของสมมติฐาน">
                <input
                  name="assumptions"
                  required
                  placeholder="เช่น ผลทดสอบดิน / ข้อมูลผู้รับเหมา"
                />
              </Field>
            )}
            <button className="primary" type="submit">
              คำนวณ
            </button>
          </form>
        ))}
      </div>
      {error && (
        <div role="alert" className="alert error">
          {error}
        </div>
      )}
      {result && (
        <div role="status" className="result">
          {result}
          <p>ผลคำนวณชั่วคราว ยังไม่บันทึกเป็นรายงานสำรวจ</p>
        </div>
      )}
    </>
  );
}
