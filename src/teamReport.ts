import type { Data } from './models';
import type { FinanceRate } from './financeModels';
import type { ReportRow } from './reports';
import { displayDate } from './domain';
import { checked, rateAmount, rateFor } from './financeRates';

/** One cell of the trip summary. Money is already in baht, converted once from integer satang. */
export interface PivotCell {
  v: string | number;
  span?: number;
  plate?: boolean;
  tone?: 'money';
}
export type PivotRow = PivotCell[];
export interface PivotBlock {
  title: string;
  head: string[];
  /** Index of the highlighted "รวม" column. */
  totalColumn: number;
  body: PivotRow[];
  foot: PivotRow[];
  /** Pay per date: a date row, a rate row and an amount row. Empty without money access. */
  summary: PivotRow[];
  notes: string[];
}
/** The screen, CSV, Excel and print output all render this one structure. */
export interface TripReport {
  money: boolean;
  teams: PivotBlock[];
  grand: PivotBlock | null;
  teamCount: number;
  truckCount: number;
  trips: number;
  /** null while any counted trip has no rate: a partial sum is never shown as the total. */
  amount: number | null;
  unpriced: number;
  warnings: string[];
}

export const unsetRate = 'ยังไม่กำหนด';
const typeLabels = { 'six-wheel': '6 ล้อ', 'ten-wheel': '10 ล้อ', other: 'อื่น ๆ' } as const;

// A trip keeps the team recorded with it. Only trips without one use the truck's tag,
// and only when that truck has exactly one tag.
export function teamOf(data: Data, row: ReportRow) {
  if (row.team) return row.team;
  const tags = data.masters.find((item) => item.id === row.truck)?.tagIds ?? [];
  return tags.length === 1 ? tags[0] : '';
}

/** DD/MM/YY in the Buddhist calendar. */
export function shortThaiDate(date: string) {
  const [year, month, day] = date.split('-');
  return `${day}/${month}/${String((Number(year) + 543) % 100).padStart(2, '0')}`;
}
export function cellText(value: string | number) {
  if (typeof value !== 'number') return value;
  return value.toLocaleString('th-TH', {
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2,
  });
}

interface Count {
  trips: number;
  satang: number;
  unpriced: number;
  rates: Set<number>;
}
interface Tally extends Count {
  days: Map<string, Count>;
}
const count = (): Count => ({ trips: 0, satang: 0, unpriced: 0, rates: new Set() });
const tally = (): Tally => ({ ...count(), days: new Map() });
const add = (a: number, b: number) => checked(BigInt(a) + BigInt(b));

function record(target: Tally, date: string, trips: number, amount: number | null) {
  const day = target.days.get(date) ?? count();
  target.days.set(date, day);
  for (const item of [day, target]) {
    item.trips += trips;
    if (amount === null) item.unpriced += trips;
    else {
      item.satang = add(item.satang, amount);
      // The amount of one row is a whole multiple of its per-trip satang.
      item.rates.add(amount / trips);
    }
  }
}

function rateCell(item: Count | undefined): PivotCell {
  if (!item?.trips) return { v: '' };
  if (item.unpriced) return { v: unsetRate };
  const rates = [...item.rates].sort((a, b) => a - b);
  return {
    v:
      rates.length === 1
        ? rates[0] / 100
        : `${cellText(rates[0] / 100)}–${cellText(rates.at(-1)! / 100)}`,
  };
}
function amountCell(item: Count | undefined, tone?: 'money'): PivotCell {
  return { v: !item ? 0 : item.unpriced ? unsetRate : item.satang / 100, tone };
}

interface Truck extends Tally {
  id: string;
  drivers: Set<string>;
  /** `date|satang` → trips, used to explain a truck paid at more than one rate. */
  priced: Map<string, number>;
}
interface Team extends Tally {
  id: string;
  trucks: Map<string, Truck>;
}

export function tripReport(data: Data, rows: ReportRow[], money: boolean): TripReport {
  const counted = rows.filter((row) => row.trips > 0);
  const masters = new Map(data.masters.map((item) => [item.id, item]));
  const name = (id: string) => masters.get(id)?.name ?? id;
  const rates = new Map<string, FinanceRate[]>();
  if (money)
    for (const item of data.workspaces ?? [])
      if (item.recordType === 'finance' && item.body.kind === 'rate')
        rates.set(item.projectId, [...(rates.get(item.projectId) ?? []), item.body.entry]);

  const teams = new Map<string, Team>();
  const grand = tally();
  const trucks = new Set<string>();
  const sources = { legacy: new Set<string>(), daily: new Map<string, number>() };
  for (const row of counted) {
    const teamId = teamOf(data, row);
    const team = teams.get(teamId) ?? { ...tally(), id: teamId, trucks: new Map() };
    teams.set(teamId, team);
    const truck = team.trucks.get(row.truck) ?? {
      ...tally(),
      id: row.truck,
      drivers: new Set<string>(),
      priced: new Map<string, number>(),
    };
    team.trucks.set(row.truck, truck);
    trucks.add(row.truck);
    if (row.driver) truck.drivers.add(row.driver);
    const amount = money
      ? rateAmount(rateFor(rates.get(row.project) ?? [], 'truck', row), row)
      : null;
    for (const target of [truck, team, grand]) record(target, row.date, row.trips, amount);
    if (amount !== null) {
      const key = `${row.date}|${amount / row.trips}`;
      truck.priced.set(key, (truck.priced.get(key) ?? 0) + row.trips);
    }
    // Old single-trip records and daily work have no shared identifier. Both are kept and counted;
    // the overlap is reported so a person can check it.
    const day = JSON.stringify([row.project, row.truck, row.date]);
    if (row.reconciliation) sources.daily.set(day, row.trips);
    else sources.legacy.add(day);
  }

  const nicknames = (truck: Truck) => {
    const vehicle = masters.get(truck.id);
    const names = [...truck.drivers].map((id) => {
      const driver = masters.get(id);
      return (
        driver?.nickname || (vehicle?.driverId === id && vehicle.nickname) || driver?.name || id
      );
    });
    return names.length
      ? [...new Set(names)].sort((a, b) => a.localeCompare(b, 'th')).join(' / ')
      : (vehicle?.nickname ?? '');
  };
  const moneyHead = money ? ['เที่ยวละ', 'ยอดแต่ละคน'] : [];
  const totals = (label: string, item: Tally, dates: string[]): PivotRow => [
    { v: label, span: 4 },
    ...dates.map((date) => ({ v: item.days.get(date)?.trips ?? 0 })),
    { v: item.trips },
    ...(money ? [rateCell(item), amountCell(item, 'money')] : []),
  ];

  const block = (team: Team): PivotBlock => {
    const dates = [...team.days.keys()].sort();
    const sorted = [...team.trucks.values()].sort(
      (a, b) =>
        name(a.id).localeCompare(name(b.id), 'th') ||
        (masters.get(a.id)?.province ?? '').localeCompare(
          masters.get(b.id)?.province ?? '',
          'th',
        ) ||
        a.id.localeCompare(b.id),
    );
    const types = new Map<string, Tally>();
    for (const truck of sorted) {
      const type = masters.get(truck.id)?.truckType;
      const label = type ? typeLabels[type] : 'ไม่ระบุประเภท';
      const subtotal = types.get(label) ?? tally();
      types.set(label, subtotal);
      for (const [date, day] of truck.days) {
        const target = subtotal.days.get(date) ?? count();
        subtotal.days.set(date, target);
        for (const item of [target, subtotal]) {
          item.trips += day.trips;
          item.unpriced += day.unpriced;
          item.satang = add(item.satang, day.satang);
          day.rates.forEach((rate) => item.rates.add(rate));
        }
      }
    }
    const onlyType = types.size === 1 ? [...types.keys()][0] : '';
    const foot = [
      ...(types.size > 1
        ? [...types]
            .sort(([a], [b]) => a.localeCompare(b, 'th', { numeric: true }))
            .map(([label, item]) => totals(`รวม ${label}`, item, dates))
        : []),
      totals(
        onlyType && onlyType !== 'ไม่ระบุประเภท' ? `รวม ${onlyType}` : 'รวมทั้งทีม',
        team,
        dates,
      ),
    ];
    const notes: string[] = [];
    if (money) {
      for (const truck of sorted) {
        if (truck.rates.size < 2) continue;
        const detail = [...truck.priced]
          .sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }))
          .map(([key, trips]) => {
            const [date, satang] = key.split('|');
            return `${shortThaiDate(date)} ${cellText(Number(satang) / 100)} บาท × ${trips} เที่ยว`;
          });
        notes.push(`เรตที่ใช้ ${name(truck.id)}: ${detail.join(', ')}`);
      }
      if (team.unpriced)
        notes.push(`ยังไม่มีราคา ${team.unpriced} เที่ยว ยอดรวมของทีมนี้จึงยังไม่สมบูรณ์`);
    }
    return {
      title: `ทีม ${team.id ? name(team.id) : 'ไม่ระบุทีม'}`.replace(/^ทีม (ทีม|ไม่ระบุทีม)/, '$1'),
      head: [
        'ลำดับ',
        'ป้าย',
        'จังหวัด',
        'ชื่อเล่น',
        ...dates.map(shortThaiDate),
        'รวม',
        ...moneyHead,
      ],
      totalColumn: 4 + dates.length,
      body: sorted.map((truck, index) => [
        { v: index + 1 },
        { v: name(truck.id), plate: true },
        { v: masters.get(truck.id)?.province ?? '' },
        { v: nicknames(truck) },
        ...dates.map((date) => ({ v: truck.days.get(date)?.trips ?? 0 })),
        { v: truck.trips },
        ...(money ? [rateCell(truck), amountCell(truck)] : []),
      ]),
      foot,
      summary: money
        ? [
            [{ v: 'วันที่' }, ...dates.map((d) => ({ v: shortThaiDate(d) })), { v: 'ทั้งหมด' }],
            [{ v: 'เที่ยวละ' }, ...dates.map((d) => rateCell(team.days.get(d))), { v: '' }],
            [
              { v: 'รวม' },
              ...dates.map((d) => amountCell(team.days.get(d))),
              amountCell(team, 'money'),
            ],
          ]
        : [],
      notes,
    };
  };

  const ordered = [...teams.values()].sort((a, b) =>
    !a.id || !b.id ? (a.id ? -1 : b.id ? 1 : 0) : name(a.id).localeCompare(name(b.id), 'th'),
  );
  const allDates = [...grand.days.keys()].sort();
  const overlaps = [...sources.daily].filter(([day]) => sources.legacy.has(day)).length;
  return {
    money,
    teams: ordered.map(block),
    grand:
      ordered.length > 1
        ? {
            title: 'รวมทุกทีม',
            head: ['รายการ', ...allDates.map(shortThaiDate), 'ทั้งหมด'],
            totalColumn: 1 + allDates.length,
            body: [
              [
                { v: 'จำนวนเที่ยว' },
                ...allDates.map((d) => ({ v: grand.days.get(d)!.trips })),
                { v: grand.trips },
              ],
            ],
            foot: money
              ? [
                  [
                    { v: 'ยอดค่าเที่ยว (บาท)' },
                    ...allDates.map((d) => amountCell(grand.days.get(d), 'money')),
                    amountCell(grand, 'money'),
                  ],
                ]
              : [],
            summary: [],
            notes: [],
          }
        : null,
    teamCount: ordered.length,
    truckCount: trucks.size,
    trips: grand.trips,
    amount: money && !grand.unpriced ? grand.satang / 100 : null,
    unpriced: money ? grand.unpriced : 0,
    warnings: [
      ...(money && grand.unpriced
        ? [
            `มี ${grand.unpriced} เที่ยวยังไม่มีราคา กำหนดค่าเที่ยวรถที่หน้าโครงการ (ดูรายละเอียดโครงการ) ก่อนใช้ยอดจ่าย`,
          ]
        : []),
      ...(overlaps
        ? [
            `พบรถ ${overlaps} คัน-วันที่มีทั้งประวัติแบบเดิมและงานรายวัน ระบบนับทั้งสองแบบ กรุณาตรวจว่าไม่ได้บันทึกเที่ยวเดียวกันซ้ำ`,
          ]
        : []),
    ],
  };
}

const flat = (row: PivotRow) =>
  row.flatMap((cell) => [
    cell,
    ...Array.from({ length: (cell.span ?? 1) - 1 }, (): PivotCell => ({ v: '' })),
  ]);

/** Rows of every block with spans expanded, in on-screen order. Used for CSV. */
export function tripMatrix(report: TripReport): PivotCell[][] {
  const result: PivotCell[][] = [];
  for (const block of [...report.teams, ...(report.grand ? [report.grand] : [])]) {
    if (result.length) result.push([]);
    result.push(
      [{ v: block.title }],
      block.head.map((v) => ({ v })),
      ...[...block.body, ...block.foot].map(flat),
    );
    if (block.summary.length) result.push([], ...block.summary);
    result.push(...block.notes.map((v) => [{ v }]));
  }
  if (!report.teams.length) result.push([{ v: 'ไม่พบเที่ยวรถในช่วงที่เลือก' }]);
  result.push(...report.warnings.map((v) => [{ v }]));
  return result;
}
