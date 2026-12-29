import {
  reportRows,
  reportTable,
  reportWorkbook,
  tripCsv,
  tripHeading,
  printableTripReport,
  emptyReportFilter,
  type ReportFilter,
} from '../reports';
import { tripReport, shortThaiDate, cellText, type PivotRow } from '../teamReport';
import { addFinanceRate, financeVersion } from '../finance';
import { assignedTeam } from '../masterData';
import { createDaily, dailySessions, saveDailyRow } from '../daily';
import { fixture, truck, project, trip } from './syncFixtures';
import { readBlobBytes } from '../files';
import { readSheet } from 'read-excel-file/universal';
import type { Data, Master } from '../models';
import type { FinanceRecord, FinanceRate } from '../financeModels';

const master = (
  id: string,
  kind: Master['kind'],
  name: string,
  extra: Partial<Master> = {},
): Master => ({ ...truck, id, kind, name, ...extra });
function base(...masters: Master[]) {
  const data = fixture();
  data.trips = [];
  data.masters = [master('a', 'tag', 'ทีม A'), master('b', 'tag', 'ทีม B'), truck, ...masters];
  return data;
}
function run(
  data: Data,
  date: string,
  truckId: string,
  tripCount: number,
  options: { team?: string; driver?: string; project?: string } = {},
) {
  const projectId = options.project ?? project.id;
  const id = `daily-${projectId}-${date}`;
  let next = dailySessions(data).some((s) => s.id === id)
    ? data
    : createDaily(data, projectId, date, 'admin');
  const session = dailySessions(next).find((s) => s.id === id)!;
  const old = session.body.rows.find((r) => r.truckId === truckId);
  next = saveDailyRow(
    next,
    id,
    session.body.version,
    {
      id: old?.id ?? `${date}-${truckId}`,
      truckId,
      driverId: options.driver ?? '',
      teamId: options.team ?? 'a',
      sourceId: '',
      soilType: '',
      tripCount: (old?.tripCount ?? 0) + tripCount,
      capacity: 12,
      reportedTrips: null,
      notes: '',
    },
    'admin',
  );
  return next;
}
function price(
  data: Data,
  satang: number,
  effectiveFrom = '2026-01-01',
  partyId = '',
  extra: Partial<Pick<FinanceRate, 'unit'>> & { project?: string } = {},
) {
  const projectId = extra.project ?? project.id;
  return addFinanceRate(
    data,
    projectId,
    financeVersion(data, projectId),
    {
      side: 'truck',
      partyId,
      effectiveFrom,
      unit: extra.unit ?? 'trip',
      satang,
      reason: 'ค่าเที่ยว',
    },
    'admin',
  );
}
const report = (data: Data, money = true, filter: Partial<ReportFilter> = {}) =>
  tripReport(data, reportRows(data, { ...emptyReportFilter, ...filter }), money);
const values = (rows: PivotRow[]) => rows.map((row) => row.map((cell) => cell.v));
const excel = async (data: Data, money = true, filter: Partial<ReportFilter> = {}) => {
  const full = { ...emptyReportFilter, ...filter };
  const blob = await reportWorkbook(data, reportRows(data, full), 'daily', { money, filter: full });
  return readBlobBytes(blob);
};

/** The two-day statement from the requirement: 24 + 49 = 73 trips at 340 baht. */
const sample = [
  ['80-5277', 7, 8],
  ['81-0775', 5, 9],
  ['70-8068', 0, 3],
  ['80-6143', 6, 0],
  ['80-6611', 6, 9],
  ['80-7098', 0, 9],
  ['81-1722', 0, 3],
  ['80-5600', 0, 8],
] as const;
function statement() {
  let data = base(
    ...sample.map(([plate]) =>
      master(plate, 'truck', plate, { province: 'พังงา', truckType: 'six-wheel' }),
    ),
  );
  for (const [plate, first, second] of sample) {
    if (first) data = run(data, '2026-04-04', plate, first);
    if (second) data = run(data, '2026-04-06', plate, second);
  }
  return price(data, 34000);
}

it('matches the 73 trips = 24,820 baht statement with only the required columns', () => {
  const result = report(statement());
  const [team] = result.teams;
  expect(team.title).toBe('ทีม A');
  expect(team.head).toEqual([
    'ลำดับ',
    'ป้าย',
    'จังหวัด',
    'ชื่อเล่น',
    '04/04/69',
    '06/04/69',
    'รวม',
    'เที่ยวละ',
    'ยอดแต่ละคน',
  ]);
  expect(team.body).toHaveLength(8);
  expect(team.body.map((row) => row[0].v)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  expect(
    values(team.body)
      .find((row) => row[1] === '80-5277')!
      .slice(2),
  ).toEqual(['พังงา', '', 7, 8, 15, 340, 5100]);
  expect(
    values(team.body)
      .find((row) => row[1] === '70-8068')!
      .slice(4, 7),
  ).toEqual([0, 3, 3]);
  expect(values(team.foot)).toEqual([['รวม 6 ล้อ', 24, 49, 73, 340, 24820]]);
  expect(values(team.summary)).toEqual([
    ['วันที่', '04/04/69', '06/04/69', 'ทั้งหมด'],
    ['เที่ยวละ', 340, 340, ''],
    ['รวม', 8160, 16660, 24820],
  ]);
  expect(result).toMatchObject({
    teamCount: 1,
    truckCount: 8,
    trips: 73,
    amount: 24820,
    unpriced: 0,
    grand: null,
    warnings: [],
  });
});

it('prices each day at its own rate and lets a truck rate override the general one', () => {
  let data = base(master('other', 'truck', 'ZZ999'));
  for (const date of ['2026-04-04', '2026-04-06']) {
    data = run(data, date, truck.id, 2);
    data = run(data, date, 'other', 1);
  }
  data = price(data, 34000);
  data = price(data, 38000, '2026-04-06');
  data = price(data, 40050, '2026-01-01', 'other');
  const [team] = report(data).teams;
  expect(values(team.body)[0].slice(6)).toEqual([4, '340–380', 1440]);
  expect(values(team.body)[1].slice(6)).toEqual([2, 400.5, 801]);
  expect(values(team.summary)[1]).toEqual(['เที่ยวละ', '340–400.50', '380–400.50', '']);
  expect(values(team.summary)[2]).toEqual(['รวม', 1080.5, 1160.5, 2241]);
  expect(team.notes).toEqual([
    'เรตที่ใช้ AB123: 04/04/69 340 บาท × 2 เที่ยว, 06/04/69 380 บาท × 2 เที่ยว',
  ]);
  // A later revision of the same day replaces it; earlier days keep their price.
  const revised = report(price(data, 39000, '2026-04-06')).teams[0];
  expect(values(revised.summary)[2]).toEqual(['รวม', 1080.5, 1180.5, 2261]);
});

it('never shows a partial amount as complete when a rate is missing', () => {
  let data = run(base(master('other', 'truck', 'ZZ999')), '2026-04-04', truck.id, 3);
  data = run(data, '2026-04-04', 'other', 2);
  data = price(data, 34000, '2026-01-01', truck.id);
  const result = report(data);
  const [team] = result.teams;
  expect(values(team.body)[0].slice(5)).toEqual([3, 340, 1020]);
  expect(values(team.body)[1].slice(5)).toEqual([2, 'ยังไม่กำหนด', 'ยังไม่กำหนด']);
  expect(values(team.foot)[0].slice(-2)).toEqual(['ยังไม่กำหนด', 'ยังไม่กำหนด']);
  expect(values(team.summary)[2]).toEqual(['รวม', 'ยังไม่กำหนด', 'ยังไม่กำหนด']);
  expect(result).toMatchObject({ amount: null, unpriced: 2 });
  expect(result.warnings.join()).toContain('2 เที่ยว');
  expect(team.notes.join()).toContain('ยังไม่มีราคา 2 เที่ยว');
});

it('separates teams, restarts numbering and adds the grand total once', () => {
  let data = base(
    master('ten', 'truck', 'CD456', { truckType: 'ten-wheel' }),
    master('six', 'truck', 'EF789', { truckType: 'six-wheel' }),
  );
  data = run(data, '2025-12-31', truck.id, 3, { team: 'a' });
  data = run(data, '2025-12-31', 'ten', 1, { team: 'a' });
  data = run(data, '2025-12-31', 'six', 1, { team: 'a' });
  // The truck moves to another team in the new year.
  data = run(data, '2026-01-02', truck.id, 2, { team: 'b' });
  data = run(data, '2026-02-01', 'ten', 4, { team: '' });
  data = price(data, 10000, '2025-01-01');
  const result = report(data);
  expect(result.teams.map((t) => t.title)).toEqual(['ทีม A', 'ทีม B', 'ไม่ระบุทีม']);
  expect(result.teams.map((t) => t.body[0][0].v)).toEqual([1, 1, 1]);
  expect(result.teams.map((t) => t.head[4])).toEqual(['31/12/68', '02/01/69', '01/02/69']);
  expect(values(result.teams[0].foot).map((row) => [row[0], row[2], row[4]])).toEqual([
    ['รวม 6 ล้อ', 1, 100],
    ['รวม 10 ล้อ', 1, 100],
    ['รวม ไม่ระบุประเภท', 3, 300],
    ['รวมทั้งทีม', 5, 500],
  ]);
  expect(result.grand!.head).toEqual(['รายการ', '31/12/68', '02/01/69', '01/02/69', 'ทั้งหมด']);
  expect(values(result.grand!.body)).toEqual([['จำนวนเที่ยว', 5, 2, 4, 11]]);
  expect(values(result.grand!.foot)).toEqual([['ยอดค่าเที่ยว (บาท)', 500, 200, 400, 1100]]);
  expect(result).toMatchObject({ teamCount: 3, truckCount: 3, trips: 11, amount: 1100 });

  const one = report(data, true, { team: 'b' });
  expect(one).toMatchObject({ teamCount: 1, trips: 2, amount: 200, grand: null });
  const range = report(data, true, { from: '2025-12-01', to: '2026-01-31' });
  expect(range).toMatchObject({ trips: 7, amount: 700 });
  const none = report(data, true, { from: '2027-01-01' });
  expect(none).toMatchObject({ teams: [], teamCount: 0, trips: 0, amount: 0, grand: null });
});

it('keeps one row per truck id across drivers and equal plates in other provinces', () => {
  let data = base(
    master('twin', 'truck', 'AB123', { province: 'กระบี่' }),
    master('d1', 'driver', 'สมชาย', { nickname: 'โอ๋' }),
    master('d2', 'driver', 'สมหญิง'),
  );
  data.masters.find((m) => m.id === truck.id)!.province = 'พังงา';
  data = run(data, '2026-04-04', truck.id, 2, { driver: 'd1' });
  data = run(data, '2026-04-04', truck.id, 3, { driver: 'd2' });
  data = run(data, '2026-04-04', 'twin', 1);
  data.masters.find((m) => m.id === 'twin')!.nickname = 'กุ้ง';
  const [team] = report(price(data, 10000)).teams;
  expect(values(team.body).map((row) => row.slice(0, 5))).toEqual([
    [1, 'AB123', 'กระบี่', 'กุ้ง', 1],
    [2, 'AB123', 'พังงา', 'สมหญิง / โอ๋', 5],
  ]);
  expect(values(team.body)[1].slice(5)).toEqual([5, 100, 500]);
});

it('counts old and daily records once each and warns instead of deduplicating by plate and date', () => {
  const data = run(base(), trip.date, truck.id, 2);
  data.trips = [
    { ...trip, id: 'one' },
    { ...trip, id: 'two' },
  ];
  const result = report(data, false);
  // The legacy records carry no team, so they stay in their own group.
  expect(result.trips).toBe(4);
  expect(result.warnings.join()).toContain('ประวัติแบบเดิม');
  expect(report(run(base(), '2026-04-04', truck.id, 2), false).warnings).toEqual([]);
});

it('uses a single truck tag only for trips saved without a team', () => {
  const data = run(base(), '2026-11-01', truck.id, 1, { team: '' });
  expect(report(data).teams[0].title).toBe('ไม่ระบุทีม');
  data.masters.find((item) => item.id === truck.id)!.tagIds = ['a'];
  expect(report(data).teams[0].title).toBe('ทีม A');
});

it('prices by the project of each trip and rounds m3 rates per trip in satang', () => {
  let data = base();
  data.projects.push({ ...project, id: 'q', name: 'Second' });
  data = run(data, '2026-04-04', truck.id, 3);
  data = run(data, '2026-04-04', truck.id, 1, { project: 'q' });
  data = price(data, 1001, '2026-01-01', '', { unit: 'm3' });
  data = price(data, 50000, '2026-01-01', '', { project: 'q' });
  expect(values(report(data).teams[0].body)[0].slice(5)).toEqual([4, '120.12–500', 860.36]);
});

it('refuses to total pay when two devices recorded conflicting rates', () => {
  const data = price(run(base(), '2026-04-04', truck.id, 1), 100);
  const record = data.workspaces!.find((item) => item.recordType === 'finance') as FinanceRecord;
  const copy = structuredClone(record);
  copy.id = 'other';
  if (copy.body.kind === 'rate') copy.body.entry.id = 'other';
  data.workspaces!.push(copy);
  expect(() => report(data)).toThrow('ขัดแย้ง');
  expect(report(data, false).trips).toBe(1);
});

it('omits every price from the screen model and all exports without money access', async () => {
  const data = statement();
  const result = report(data, false);
  expect(result.amount).toBeNull();
  expect(result.teams[0].head.at(-1)).toBe('รวม');
  expect(result.teams[0].summary).toEqual([]);
  const heading = tripHeading(data, emptyReportFilter, reportRows(data, emptyReportFilter));
  const sheets = await excel(data, false);
  const outputs = [
    JSON.stringify(result),
    tripCsv(result, heading),
    printableTripReport(result, heading),
    JSON.stringify(await readSheet(sheets, 'รายงาน')),
    JSON.stringify(await readSheet(sheets, 'สรุปยอด')),
    JSON.stringify(reportTable(data, reportRows(data, emptyReportFilter), 'daily', false, false)),
  ];
  for (const output of outputs)
    expect(output).not.toMatch(/340|24,?820|8,?160|เที่ยวละ|ยอดแต่ละคน|ยอดค่าเที่ยว/);
});

it('exports the same team, columns, dates, counts and amounts to CSV, Excel and print', async () => {
  const data = statement();
  const rows = reportRows(data, emptyReportFilter);
  const result = tripReport(data, rows, true);
  const [team] = result.teams;
  const heading = tripHeading(data, emptyReportFilter, rows, '2026-04-07T00:00:00Z');
  const csv = tripCsv(result, heading);
  const html = printableTripReport(result, heading);
  const sheet = await readSheet(await excel(data), 'รายงาน');
  const title = sheet.findIndex((row) => row[0] === 'ทีม A');
  expect(sheet[title + 1]).toEqual(team.head);
  const expected = [...team.body, ...team.foot];
  expected.forEach((row, index) => {
    const exported = sheet[title + 2 + index].filter((value) => value !== null && value !== '');
    expect(exported).toEqual(row.map((cell) => cell.v).filter((value) => value !== ''));
  });
  for (const row of values(team.summary))
    expect(sheet.map((line) => line.slice(0, row.length))).toContainEqual(
      row.map((value) => (value === '' ? null : value)),
    );
  expect(csv).toContain(team.head.map((value) => `"${value}"`).join(','));
  expect(csv).toContain(`"'80-5277"`);
  expect(csv).toContain('"รวม 6 ล้อ","","","","24","49","73","340","24820"');
  expect(csv).toContain('"รวม","8160","16660","24820"');
  for (const row of [...expected, ...team.summary])
    for (const cell of row) expect(html).toContain(`>${cellText(cell.v)}</td>`);
  for (const label of ['ทีม A', ...team.head]) expect(html).toContain(label);
  expect(html).toContain('size:A4 landscape');
  for (const output of [csv, html, JSON.stringify(sheet)]) {
    expect(output).toContain('โครงการ Site');
    expect(output).not.toMatch(/แหล่งดิน|ชนิดดิน|ปริมาตร|สถานะ|ที่มา|หลักฐาน|ผลต่าง/);
  }
});

it('names the chosen project, or every project that has trips', () => {
  let data = base();
  data.projects.push({ ...project, id: 'q', name: 'Second' });
  data = run(data, '2026-04-04', truck.id, 1);
  data = run(data, '2026-04-04', truck.id, 1, { project: 'q' });
  const heading = (filter: Partial<ReportFilter>) => {
    const full = { ...emptyReportFilter, ...filter };
    return tripHeading(data, full, reportRows(data, full))[1];
  };
  expect(heading({})).toBe('โครงการ Second, Site');
  expect(heading({ project: 'q' })).toBe('โครงการ Second');
  expect(heading({ from: '2027-01-01' })).toBe('โครงการ ทั้งหมด');
});

it('exports every team and truck beyond one hundred rows and escapes names', async () => {
  const plates = Array.from({ length: 120 }, (_, index) => `T${String(index).padStart(3, '0')}`);
  const data = base(...plates.map((plate) => master(plate, 'truck', plate)));
  data.trips = plates.map((plate) => ({ ...trip, id: plate, truckId: plate }));
  data.masters.push(master('x', 'tag', '<img onerror=x>'));
  data.masters.find((m) => m.id === 'T000')!.tagIds = ['x'];
  const result = report(data, false);
  expect(result.truckCount).toBe(120);
  expect(tripCsv(result)).toContain('T119');
  expect(printableTripReport(result, ['x'])).not.toContain('<img onerror');
  expect(JSON.stringify(await readSheet(await excel(data, false), 'รายงาน'))).toContain('T119');
});

it('formats Buddhist short dates', () => {
  expect(shortThaiDate('2026-04-04')).toBe('04/04/69');
  expect(shortThaiDate('2025-12-31')).toBe('31/12/68');
});

it('suggests the latest team in the project, then the only tag, otherwise nothing', () => {
  const data = run(run(base(), '2026-11-01', truck.id, 3), '2026-11-02', truck.id, 2, {
    team: 'b',
  });
  expect(assignedTeam(data, project.id, truck.id, '2026-11-03')).toBe('b');
  expect(assignedTeam(data, project.id, truck.id, '2026-11-01')).toBe('a');
  const item = data.masters.find((m) => m.id === truck.id)!;
  item.tagIds = ['a'];
  expect(assignedTeam(data, 'new-project', truck.id, '2026-11-03')).toBe('a');
  item.tagIds = ['a', 'b'];
  expect(assignedTeam(data, 'new-project', truck.id, '2026-11-03')).toBe('');
});
