import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import QuickRecordPanel from '../QuickRecordPanel';
import {
  daySummary,
  dayTrips,
  findSession,
  latestRecordedDays,
  noTeam,
  recordTrip,
  recordedDates,
  removeTrips,
  truckCards,
  type QuickTrip,
} from '../quickRecord';
import { correctDailyTrip, createDaily } from '../daily';
import { assertCompanyMutation } from '../companyPermissions';
import { cacheOwner } from '../workspaceIdentity';
import { reportRows, reportTotals, reportTable, emptyReportFilter } from '../reports';
import { displayDate, shiftDate, workDate } from '../domain';
import { emptyData, type Data, type Master, type Project, type Trip } from '../models';

const stamp = { createdAt: 'x', updatedAt: 'x' };
const master = (id: string, kind: Master['kind'], name: string, extra: Partial<Master> = {}) => ({
  ...stamp,
  id,
  kind,
  name,
  detail: '',
  capacity: 0,
  active: true,
  ...extra,
});
const project: Project = {
  ...stamp,
  id: 'p',
  name: 'โครงการทดสอบ',
  customer: '',
  location: '',
  startDate: '',
  endDate: '',
  status: 'active',
  description: '',
};
const base: Data = {
  ...emptyData,
  projects: [project],
  masters: [
    master('a', 'tag', 'ทีมเอ'),
    master('b', 'tag', 'ทีมบี'),
    master('d1', 'driver', 'หนึ่ง', { phone: '000-1' }),
    master('d2', 'driver', 'สอง', { tagIds: ['b'] }),
    master('s1', 'source', 'บ่อหนึ่ง'),
    master('s2', 'source', 'บ่อสอง'),
    master('t1', 'truck', '80-0001', { capacity: 7, driverId: 'd1', tagIds: ['a', 'b'] }),
    master('t2', 'truck', '80-0002', { capacity: 12, driverId: 'd2', province: 'พังงา' }),
    master('t3', 'truck', '80-0003', { capacity: 6 }),
  ],
};
const date = '2026-11-02';
const trip = (extra: Partial<QuickTrip> = {}): QuickTrip => ({
  projectId: 'p',
  date,
  truckId: 't1',
  tripId: crypto.randomUUID(),
  driverId: 'd1',
  sourceId: 's1',
  soilType: '',
  ...extra,
});
const session = (data: Data) => findSession(data, 'p', date)!;
const total = (data: Data) => reportTotals(reportRows(data, emptyReportFilter)).trips;

describe('quick trip domain', () => {
  it('creates the day and row once, then appends one counted trip per call', () => {
    let data = recordTrip(base, trip(), 'owner');
    data = recordTrip(data, trip(), 'owner');
    data = recordTrip(data, trip({ truckId: 't2', driverId: 'd2' }), 'owner');
    expect(session(data).body.rows.map((row) => row.tripCount)).toEqual([2, 1]);
    expect(dayTrips(session(data))).toHaveLength(3);
    expect(data.trips).toEqual([]);
    expect(total(data)).toBe(3);
  });

  it('does not add a second trip when the same operation is retried', () => {
    const input = trip({ tripId: 'same' });
    const once = recordTrip(base, input, 'owner');
    expect(recordTrip(once, input, 'owner')).toBe(once);
    expect(total(once)).toBe(1);
  });

  it('keeps earlier snapshots when driver, source or truck capacity change later', () => {
    let data = recordTrip(base, trip({ tripId: 'first' }), 'owner');
    data = recordTrip(data, trip({ driverId: 'd2', sourceId: 's2', tripId: 'second' }), 'owner');
    data = {
      ...data,
      masters: data.masters.map((m) => (m.id === 't1' ? { ...m, capacity: 99 } : m)),
    };
    const [second, first] = dayTrips(session(data));
    expect(first).toMatchObject({ driverId: 'd1', sourceId: 's1', capacity: 7 });
    expect(second).toMatchObject({ driverId: 'd2', sourceId: 's2', capacity: 7 });
    expect(daySummary(data, session(data), 'driver')).toEqual([
      ['สอง', 1],
      ['หนึ่ง', 1],
    ]);
  });

  it('undoes exactly the named trip and updates every total', () => {
    let data = recordTrip(base, trip({ tripId: 'keep' }), 'owner');
    data = recordTrip(data, trip({ tripId: 'mistake' }), 'owner');
    const row = session(data).body.rows[0];
    data = recordTrip(data, trip({ truckId: 't3', driverId: '', tripId: 'other' }), 'owner');
    const result = removeTrips(
      data,
      'p',
      date,
      [{ id: 'mistake', rowId: row.id, label: 'x' }],
      'owner',
      'กดผิด',
    );
    expect(
      dayTrips(session(result.data))
        .map((t) => t.key)
        .sort(),
    ).toEqual(['keep', 'other']);
    expect(total(result.data)).toBe(2);
    const corrected = correctDailyTrip(
      result.data,
      session(result.data).id,
      session(result.data).body.version,
      row.id,
      'keep',
      { capacity: 8, driverId: 'd1', sourceId: 's2', soilType: '' },
      'owner',
      'แก้แหล่งดิน',
    );
    expect(dayTrips(session(corrected)).find((t) => t.key === 'keep')?.sourceId).toBe('s2');
  });

  it('refuses a closed day, an inactive project and a truck without capacity', () => {
    const data = recordTrip(base, trip(), 'owner');
    const closed: Data = {
      ...data,
      workspaces: data.workspaces!.map((r) =>
        r.recordType === 'daily' ? { ...r, body: { ...r.body, state: 'closed' as const } } : r,
      ),
    };
    expect(() => recordTrip(closed, trip(), 'owner')).toThrow('ปิดวันแล้ว');
    expect(() =>
      recordTrip({ ...base, projects: [{ ...project, status: 'draft' }] }, trip(), 'owner'),
    ).toThrow('กำลังดำเนินการ');
    const bare = { ...base, masters: [...base.masters, master('t4', 'truck', '80-0004')] };
    expect(() => recordTrip(bare, trip({ truckId: 't4', driverId: '' }), 'owner')).toThrow(
      'ความจุ',
    );
    expect(
      total(recordTrip(bare, trip({ truckId: 't4', driverId: '', capacity: 5 }), 'owner')),
    ).toBe(1);
  });

  it('lets an operator record but not write other business data', () => {
    const owner = cacheOwner({ companyId: 'c', actorUid: 'u', role: 'operator' });
    const first = recordTrip(base, trip(), owner);
    expect(() => assertCompanyMutation(base, first, owner)).not.toThrow();
    expect(() =>
      assertCompanyMutation(first, recordTrip(first, trip(), owner), owner),
    ).not.toThrow();
  });

  it('tracks recorded dates per project from sessions and legacy trips only', () => {
    const legacy: Trip = {
      ...stamp,
      id: 'legacy-1',
      projectId: 'p',
      date: '2026-10-30',
      time: '08:00',
      truckId: 't1',
      driverId: 'd1',
      sourceId: 's1',
      soilType: '',
      notes: '',
      syncStatus: 'pending',
      revision: 1,
    };
    let data: Data = { ...base, trips: [legacy] };
    data = recordTrip(data, trip({ date: '2026-11-01', tripId: 'q1' }), 'owner');
    data = createDaily(data, 'p', '2026-10-31', 'owner'); // a day with no saved trips
    expect(recordedDates(data, 'p')).toEqual(new Set(['2026-11-01', '2026-10-30']));
    const other: Data = { ...data, projects: [...data.projects, { ...project, id: 'q' }] };
    const q = recordTrip(
      other,
      trip({ projectId: 'q', date: '2026-11-01', tripId: 'q2' }),
      'owner',
    );
    expect(recordedDates(q, 'q')).toEqual(new Set(['2026-11-01']));
    expect(recordedDates(q, 'p').has('2026-11-01')).toBe(true);
  });

  it('blocks recording before the project start date and in the future', () => {
    const started: Data = { ...base, projects: [{ ...project, startDate: '2026-11-01' }] };
    expect(() => recordTrip(started, trip({ date: '2026-10-31' }), 'owner')).toThrow(
      'วันเริ่มต้นโครงการ',
    );
    expect(() => recordTrip(base, trip({ date: shiftDate(workDate(), 1) }), 'owner')).toThrow(
      'อนาคต',
    );
    expect(() => recordTrip(started, trip({ date: '2026-11-01' }), 'owner')).not.toThrow();
  });

  it('filters by team without duplicating trucks and searches driver, province and phone', () => {
    const ids = (team: string, query = '') =>
      truckCards(base, undefined, query, team).map((card) => card.truck.id);
    expect(ids('')).toEqual(['t1', 't2', 't3']);
    expect(ids('a')).toEqual(['t1']);
    // t2 has no tag of its own and takes its driver's team.
    expect(ids('b')).toEqual(['t1', 't2']);
    expect(ids(noTeam)).toEqual(['t3']);
    expect(ids('b', 'พังงา')).toEqual(['t2']);
    expect(ids('', 'หนึ่ง')).toEqual(['t1']);
    expect(ids('', '000-1')).toEqual(['t1']);
    expect(ids('', '80-0002')).toEqual(['t2']);
  });
});

function Harness({ initial = base, owner = 'owner' }: { initial?: Data; owner?: string }) {
  const [data, setData] = useState(initial);
  return (
    <>
      <output data-testid="data">{JSON.stringify(data)}</output>
      <QuickRecordPanel
        owner={owner}
        data={data}
        online
        onChange={async (change) => setData(change)}
        onReconcile={() => {}}
        onSetup={() => {}}
      />
    </>
  );
}
const stored = () => JSON.parse(screen.getByTestId('data').textContent!) as Data;
const todayTrips = () => dayTrips(findSession(stored(), 'p', workDate()));
const tap = async (plate: string) => {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: `บันทึก 1 เที่ยว ${plate}` }));
  });
};

it('records with one tap, defaults to all teams, blocks a double tap and undoes it', async () => {
  render(<Harness initial={structuredClone(base)} owner="ui-one" />);
  await screen.findByRole('button', { name: 'บันทึก 1 เที่ยว 80-0001' });
  expect(screen.getByRole('button', { name: 'ทุกทีม' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('button', { name: 'เลือกวันที่บันทึก' })).toHaveTextContent(
    displayDate(workDate()),
  );
  await tap('80-0001');
  expect(screen.queryByRole('dialog')).toBeNull();
  await tap('80-0001');
  expect(screen.getByText(/ซ้ำเร็วเกินไป/)).toBeInTheDocument();
  await tap('80-0003');
  expect(todayTrips()).toHaveLength(2);
  expect(screen.getByLabelText('เที่ยวทั้งหมดของวัน')).toHaveTextContent('2');
  fireEvent.click(screen.getByRole('button', { name: 'ทีมเอ' }));
  expect(screen.getByLabelText('เที่ยวทั้งหมดของวัน')).toHaveTextContent('2');
  expect(screen.getByLabelText('เที่ยวตามตัวกรอง')).toHaveTextContent('1');
  expect(screen.queryByRole('article', { name: 'รถ 80-0003' })).toBeNull();
  expect(stored().masters).toEqual(base.masters);
  fireEvent.click(screen.getByRole('button', { name: 'ทุกทีม' }));
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'เลิกทำ' }));
  });
  expect(todayTrips().map((t) => t.truckId)).toEqual(['t1']);
});

it('applies a changed source only to later trips and shows the truck history', async () => {
  render(<Harness initial={structuredClone(base)} owner="ui-two" />);
  await screen.findByRole('button', { name: 'บันทึก 1 เที่ยว 80-0002' });
  await tap('80-0002');
  fireEvent.click(screen.getByRole('button', { name: 'รายละเอียด 80-0002' }));
  const dialog = within(screen.getByRole('dialog'));
  fireEvent.change(dialog.getByLabelText('แหล่งดินเที่ยวถัดไป'), { target: { value: 's2' } });
  fireEvent.click(dialog.getByRole('button', { name: 'ใช้กับเที่ยวถัดไป' }));
  await new Promise((resolve) => setTimeout(resolve, 750));
  await tap('80-0002');
  expect(todayTrips().map((t) => t.sourceId)).toEqual(['s2', '']);
  expect(stored().masters).toEqual(base.masters);
});

it('keeps the local audit small per tap and totals trips by truck type', () => {
  let data = recordTrip(base, trip(), 'owner');
  data = recordTrip(data, trip(), 'owner');
  const audit = data.audit.at(-1)!;
  expect(audit.action).toBe('daily-quick-trip');
  expect(JSON.stringify(audit).length).toBeLessThan(500);
  expect(session(data).body.history!.at(-1)!.tripChanges).toHaveLength(1);
  const typed: Data = {
    ...data,
    masters: data.masters.map((m) =>
      m.id === 't1' ? { ...m, truckType: 'six-wheel' as const } : m,
    ),
  };
  const rows = reportRows(typed, emptyReportFilter);
  expect(reportTable(typed, rows, 'truckType')[1].slice(0, 2)).toEqual(['หกล้อ', 2]);
});

it('adds and removes trips inside the truck window', async () => {
  render(<Harness initial={structuredClone(base)} owner="ui-three" />);
  await screen.findByRole('button', { name: 'รายละเอียด 80-0001' });
  fireEvent.click(screen.getByRole('button', { name: 'รายละเอียด 80-0001' }));
  const dialog = () => within(screen.getByRole('dialog'));
  await act(async () => {
    fireEvent.click(dialog().getByRole('button', { name: '+ เพิ่ม 1 เที่ยว' }));
  });
  await new Promise((resolve) => setTimeout(resolve, 750));
  await act(async () => {
    fireEvent.click(dialog().getByRole('button', { name: '+ เพิ่ม 1 เที่ยว' }));
  });
  expect(todayTrips()).toHaveLength(2);
  fireEvent.click(dialog().getByRole('button', { name: 'ลบเที่ยวที่ 1 ในหน้าต่างรถ' }));
  const confirm = within(screen.getByRole('alertdialog'));
  expect(confirm.getByRole('textbox')).toHaveValue('บันทึกเกิน');
  await act(async () => {
    fireEvent.click(confirm.getByRole('button', { name: 'ยืนยันลบรายการ' }));
  });
  expect(todayTrips()).toHaveLength(1);
  expect(screen.getByRole('dialog')).toBeInTheDocument();
});

// The calendar tests run against the real clock, so they navigate to whichever month holds the
// target day instead of assuming today sits far from a month boundary.
const pastDay = () => shiftDate(workDate(), -3);
const yesterday = () => shiftDate(workDate(), -1);
const dayButton = (dialog: ReturnType<typeof within>, iso: string, recordedTrip = false) =>
  dialog.getByRole('button', {
    name: `${displayDate(iso)}${recordedTrip ? ' · มีรายการบันทึก' : ''}`,
  });
function showMonth(dialog: ReturnType<typeof within>, iso: string) {
  const target = iso.slice(0, 7);
  for (let steps = 0; steps < 40; steps++) {
    const shown = document.querySelector('.calendar-nav strong')?.getAttribute('data-month') ?? '';
    if (shown === target) return;
    fireEvent.click(
      dialog.getByRole('button', { name: shown < target ? 'เดือนถัดไป' : 'เดือนก่อนหน้า' }),
    );
  }
  throw Error(`calendar never reached ${target}`);
}
const seededPast = () =>
  recordTrip(structuredClone(base), trip({ date: pastDay(), tripId: 'past-1' }), 'owner');

it('marks recorded days in the calendar and disables empty past and future days', async () => {
  render(<Harness initial={seededPast()} owner="ui-cal" />);
  await screen.findByRole('button', { name: 'บันทึก 1 เที่ยว 80-0001' });
  fireEvent.click(screen.getByRole('button', { name: 'ย้อนหลัง' }));
  const dialog = within(screen.getByRole('dialog'));
  showMonth(dialog, pastDay());
  const recorded = dayButton(dialog, pastDay(), true);
  expect(recorded).toBeEnabled();
  expect(recorded.className).toContain('has-trips');
  const emptyPast = shiftDate(pastDay(), -1);
  showMonth(dialog, emptyPast);
  expect(dayButton(dialog, emptyPast)).toBeDisabled();
  showMonth(dialog, workDate());
  expect(dayButton(dialog, workDate())).toBeEnabled();
  if (shiftDate(workDate(), 1).slice(0, 7) === workDate().slice(0, 7))
    expect(dayButton(dialog, shiftDate(workDate(), 1))).toBeDisabled();
  // Opening a recorded day switches the page to it, with a backdate notice while the day is open.
  showMonth(dialog, pastDay());
  fireEvent.click(dayButton(dialog, pastDay(), true));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByRole('button', { name: 'เลือกวันที่บันทึก' })).toHaveTextContent(
    displayDate(pastDay()),
  );
  expect(screen.getByText(/กำลังดูและบันทึกย้อนหลังวันที่/)).toBeInTheDocument();
});

it('jumps straight to a recorded yesterday', async () => {
  const initial = recordTrip(
    structuredClone(base),
    trip({ date: yesterday(), tripId: 'y-1' }),
    'owner',
  );
  render(<Harness initial={initial} owner="ui-yesterday" />);
  await screen.findByRole('button', { name: 'บันทึก 1 เที่ยว 80-0001' });
  fireEvent.click(screen.getByRole('button', { name: 'เมื่อวาน' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByRole('button', { name: 'เลือกวันที่บันทึก' })).toHaveTextContent(
    displayDate(yesterday()),
  );
});

it('opens the backdate flow when yesterday has no records, and records without empty data', async () => {
  render(<Harness initial={structuredClone(base)} owner="ui-backdate" />);
  await screen.findByRole('button', { name: 'บันทึก 1 เที่ยว 80-0001' });
  fireEvent.click(screen.getByRole('button', { name: 'เมื่อวาน' }));
  expect(screen.getByText(/เมื่อวานยังไม่มีรายการบันทึก/)).toBeInTheDocument();
  const dialog = within(screen.getByRole('dialog', { name: 'เพิ่มบันทึกย้อนหลัง' }));
  showMonth(dialog, yesterday());
  fireEvent.click(dayButton(dialog, yesterday()));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(stored().workspaces ?? []).toEqual([]); // no empty day is written before a real save
  await tap('80-0001');
  const session = stored().workspaces!.find((record) => record.recordType === 'daily')!;
  expect(session.body.date).toBe(yesterday());
  expect(session.body.rows[0].tripCount).toBe(1);
  // The recorded day is immediately selectable in the normal calendar with its indicator.
  fireEvent.click(screen.getByRole('button', { name: 'ย้อนหลัง' }));
  const view = within(screen.getByRole('dialog'));
  showMonth(view, yesterday());
  expect(dayButton(view, yesterday(), true)).toBeEnabled();
});

it('keeps backdated picks inside the project start date', async () => {
  const started: Data = {
    ...structuredClone(base),
    projects: [{ ...project, startDate: yesterday() }],
  };
  render(<Harness initial={started} owner="ui-start" />);
  await screen.findByRole('button', { name: 'บันทึก 1 เที่ยว 80-0001' });
  fireEvent.click(screen.getByRole('button', { name: '+ เพิ่มบันทึกย้อนหลัง' }));
  const dialog = within(screen.getByRole('dialog'));
  expect(screen.getByRole('note')?.textContent).toContain(displayDate(yesterday()));
  showMonth(dialog, yesterday());
  const before = shiftDate(yesterday(), -2);
  if (before.slice(0, 7) === yesterday().slice(0, 7))
    expect(dayButton(dialog, before)).toBeDisabled();
  expect(dayButton(dialog, yesterday())).toBeEnabled();
});

it('returns to today when a newly selected project has no records on the open past day', async () => {
  const initial = seededPast();
  const two: Data = {
    ...initial,
    projects: [...initial.projects, { ...project, id: 'q', name: 'โครงการสอง' }],
  };
  render(<Harness initial={two} owner="ui-switch" />);
  await screen.findByRole('button', { name: 'บันทึก 1 เที่ยว 80-0001' });
  fireEvent.click(screen.getByRole('button', { name: 'ย้อนหลัง' }));
  const dialog = within(screen.getByRole('dialog'));
  showMonth(dialog, pastDay());
  fireEvent.click(dayButton(dialog, pastDay(), true));
  expect(screen.getByRole('button', { name: 'เลือกวันที่บันทึก' })).toHaveTextContent(
    displayDate(pastDay()),
  );
  fireEvent.change(screen.getByLabelText('โครงการที่กำลังทำงาน'), { target: { value: 'q' } });
  expect(screen.getByRole('button', { name: 'เลือกวันที่บันทึก' })).toHaveTextContent(
    displayDate(workDate()),
  );
});

describe('hint for days that already have trips', () => {
  const today = workDate();
  const past = shiftDate(today, -3);
  const future = shiftDate(today, 1);
  const seeded = () => {
    const data = [past, past].reduce(
      (next, day) => recordTrip(next, trip({ date: day }), 'owner'),
      base,
    );
    // A future row can only arrive from another device or an import.
    return { ...data, trips: [{ projectId: 'p', date: future } as Trip] };
  };

  it('lists recorded days up to today and ignores future days and other projects', () => {
    expect(latestRecordedDays(seeded(), 'p', today)).toEqual([{ date: past, trips: 2 }]);
    expect(latestRecordedDays(seeded(), 'other', today)).toEqual([]);
    expect(latestRecordedDays(base, 'p', today)).toEqual([]);
  });

  it('opens a recorded day from an empty today', async () => {
    render(<Harness initial={seeded()} owner="ui-hint" />);
    const hint = await screen.findByRole('group', { name: 'วันที่มีบันทึกเที่ยว' });
    await act(async () => {
      fireEvent.click(
        within(hint).getByRole('button', { name: `${displayDate(past)} (2 เที่ยว)` }),
      );
    });
    expect(screen.queryByRole('group', { name: 'วันที่มีบันทึกเที่ยว' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('เที่ยวทั้งหมดของวัน')).toHaveTextContent('2');
  });

  it('shows no hint when the project has never been recorded', async () => {
    render(<Harness initial={structuredClone(base)} owner="ui-nohint" />);
    await screen.findByRole('button', { name: 'บันทึก 1 เที่ยว 80-0001' });
    expect(screen.queryByRole('group', { name: 'วันที่มีบันทึกเที่ยว' })).not.toBeInTheDocument();
  });
});
