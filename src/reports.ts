import type { Data } from './models';
import { csv } from './domain';
import { truckTypes } from './masterData';
import { dailySessions, verificationState, rowFingerprint } from './daily';
import { dailyTripSegments } from './dailyTrips';
import { validDate } from './daily';
import type { SheetData } from 'write-excel-file/universal';
import { teamOf, teamTable } from './teamReport';

export const reportTypes = {
  daily: 'เที่ยวรถรายวัน',
  project: 'สรุปโครงการ',
  truck: 'สรุปรถ',
  truckType: 'สรุปประเภทรถ',
  driver: 'สรุปคนขับ',
  source: 'สรุปแหล่งดิน',
  verification: 'ตรวจยอดประจำวัน',
  cumulative: 'ปริมาตรสะสม',
  team: 'เที่ยวรถตามทีม',
  weekly: 'สรุปรายสัปดาห์',
  monthly: 'สรุปรายเดือน',
} as const;
export type ReportType = keyof typeof reportTypes;
export interface ReportFilter {
  project: string;
  from: string;
  to: string;
  truck: string;
  driver: string;
  team: string;
  source: string;
  verification: string;
}
export const emptyReportFilter: ReportFilter = {
  project: '',
  from: '',
  to: '',
  truck: '',
  driver: '',
  team: '',
  source: '',
  verification: '',
};
export interface ReportRow {
  evidenceRefs?: string[];
  reconciliation?: { id: string; trips: number; reported: number | null };
  mixedCapacity?: boolean;
  driverLabel?: string;
  sourceLabel?: string;
  soilLabel?: string;
  id: string;
  project: string;
  date: string;
  truck: string;
  driver: string;
  team: string;
  source: string;
  soilType: string;
  trips: number;
  reported: number | null;
  capacity: number | null;
  volume: number | null;
  verified: boolean;
  status: string;
  origin: string;
}
export function reportRows(data: Data, filter: ReportFilter): ReportRow[] {
  if (
    (filter.from && !validDate(filter.from)) ||
    (filter.to && !validDate(filter.to)) ||
    (filter.from && filter.to && filter.from > filter.to)
  )
    throw Error('ช่วงวันที่รายงานไม่ถูกต้อง');
  const evidenceIndex = new Map<string, string[]>();
  const proofIndex = new Map<string, string>();
  for (const record of data.workspaces ?? []) {
    if (record.recordType !== 'evidence') continue;
    const context = [record.body.sessionId, record.body.rowId, record.body.fingerprint];
    const key = JSON.stringify([...context, record.body.closureGeneration ?? 0]);
    const entries = evidenceIndex.get(key) ?? [];
    entries.push(`Evidence: ${record.id}`);
    evidenceIndex.set(key, entries);
    proofIndex.set(JSON.stringify([...context, record.id]), `Evidence: ${record.id}`);
  }
  const legacy: ReportRow[] = data.trips.map((t) => ({
    id: t.id,
    project: t.projectId,
    date: t.date,
    truck: t.truckId,
    driver: t.driverId,
    team: '',
    source: t.sourceId,
    soilType: t.soilType,
    trips: 1,
    reported: null,
    capacity: t.capacityPerTrip ?? null,
    volume: t.capacityPerTrip ?? null,
    verified: false,
    status: 'PENDING',
    origin: 'บันทึกรายเที่ยวเดิม',
  }));
  const daily: ReportRow[] = dailySessions(data).flatMap((s) =>
    s.body.rows.flatMap((r) => {
      const segments = dailyTripSegments(r);
      const state = verificationState(s, r);
      const fingerprint = rowFingerprint(s, r);
      const proof = s.body.verifications[r.id];
      const currentProof = proof?.fingerprint === fingerprint ? proof : undefined;
      const context = [s.id, r.id, fingerprint];
      const proofRef =
        currentProof && proofIndex.get(JSON.stringify([...context, currentProof.evidenceId]));
      const evidenceRefs = [
        ...(currentProof
          ? proofRef
            ? [proofRef]
            : []
          : (evidenceIndex.get(JSON.stringify([...context, s.body.closures.length])) ?? [])),
        ...(currentProof?.fileIds ?? []).map((id) => `Drive: ${id}`),
      ];
      return segments.map((segment, index) => ({
        id: `${s.id}:${r.id}:${index}`,
        evidenceRefs,
        reconciliation: {
          id: JSON.stringify([s.id, r.id]),
          trips: r.tripCount,
          reported: r.reportedTrips,
        },
        project: s.projectId,
        date: s.body.date,
        truck: r.truckId,
        driver: segment.driverId,
        team: r.teamId,
        source: segment.sourceId,
        soilType: segment.soilType,
        trips: segment.tripCount,
        reported: segments.length === 1 ? r.reportedTrips : null,
        capacity: segment.capacity,
        volume: segment.tripCount * segment.capacity,
        verified: state === 'VERIFIED',
        status: state,
        origin: s.body.state === 'closed' ? 'วันปิดแล้ว' : 'วันทำงาน',
      }));
    }),
  );
  return [...legacy, ...daily]
    .filter(
      (r) =>
        (!filter.project || r.project === filter.project) &&
        (!filter.from || r.date >= filter.from) &&
        (!filter.to || r.date <= filter.to) &&
        (!filter.truck || r.truck === filter.truck) &&
        (!filter.driver || r.driver === filter.driver) &&
        (!filter.team || teamOf(data, r) === filter.team) &&
        (!filter.source || r.source === filter.source) &&
        (!filter.verification || (filter.verification === 'verified' ? r.verified : !r.verified)),
    )
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}
export function reportTotals(rows: ReportRow[]) {
  return rows.reduce(
    (total, r) => ({
      trips: total.trips + r.trips,
      volume: total.volume + (r.volume ?? 0),
      verifiedTrips: total.verifiedTrips + (r.verified ? r.trips : 0),
      verifiedVolume: total.verifiedVolume + (r.verified ? (r.volume ?? 0) : 0),
      unknownVolumeTrips: total.unknownVolumeTrips + (r.volume === null ? r.trips : 0),
    }),
    { trips: 0, volume: 0, verifiedTrips: 0, verifiedVolume: 0, unknownVolumeTrips: 0 },
  );
}
export function reportTable(
  data: Data,
  rows: ReportRow[],
  type: ReportType,
  includeEvidence = false,
  money = false,
): (string | number)[][] {
  if (type === 'team') return teamTable(data, rows, money);
  const name = (id: string) => data.masters.find((m) => m.id === id)?.name ?? id;
  const project = (id: string) => data.projects.find((p) => p.id === id)?.name ?? id;
  if (type === 'verification') {
    const groups = new Map<string, ReportRow[]>();
    for (const row of rows) {
      const key = row.reconciliation?.id ?? row.id;
      groups.set(key, [...(groups.get(key) ?? []), row]);
    }
    rows = [...groups.values()].map((group) => {
      const first = group[0];
      if (!first.reconciliation) return first;
      const trips = group.reduce((total, row) => total + row.trips, 0);
      const complete = trips === first.reconciliation.trips;
      const capacities = new Set(group.map((row) => row.capacity));
      return {
        ...first,
        id: first.reconciliation.id,
        trips,
        reported: complete ? first.reconciliation.reported : null,
        volume: group.reduce((total, row) => total + (row.volume ?? 0), 0),
        driverLabel: [...new Set(group.map((row) => name(row.driver) || 'ไม่ระบุ'))].join(' / '),
        sourceLabel: [...new Set(group.map((row) => name(row.source) || 'ไม่ระบุ'))].join(' / '),
        soilLabel: [...new Set(group.map((row) => row.soilType || 'ไม่ระบุ'))].join(' / '),
        capacity: capacities.size === 1 ? first.capacity : null,
        mixedCapacity: capacities.size > 1,
        status: complete ? first.status : `${first.status} · เฉพาะเที่ยวที่กรอง ไม่เทียบยอดทั้งคัน`,
      };
    });
  }
  if (type === 'daily' || type === 'verification')
    return [
      [
        'วันที่',
        'โครงการ',
        'ทะเบียนรถ',
        'คนขับ',
        'ทีม',
        'แหล่งดิน',
        'ชนิดดิน',
        'เที่ยวบันทึก',
        'เที่ยวรายงาน',
        'ผลต่าง',
        'ความจุต่อเที่ยว m³',
        'ปริมาตร m³',
        'สถานะ',
        'ที่มา',
        ...(includeEvidence ? ['เลขอ้างอิงหลักฐาน'] : []),
      ],
      ...rows.map((r) => [
        r.date,
        project(r.project),
        name(r.truck),
        r.driverLabel ?? name(r.driver),
        name(r.team),
        r.sourceLabel ?? name(r.source),
        r.soilLabel ?? r.soilType,
        r.trips,
        r.reported ?? '',
        r.reported === null ? '' : r.trips - r.reported,
        r.mixedCapacity ? 'หลายความจุ (ใช้ snapshot รายเที่ยว)' : (r.capacity ?? 'ไม่มี snapshot'),
        r.volume ?? 'ไม่ทราบ',
        r.status,
        r.origin,
        ...(includeEvidence ? [(r.evidenceRefs ?? []).join(' / ')] : []),
      ]),
    ];
  const field =
    type === 'project'
      ? 'project'
      : type === 'truck'
        ? 'truck'
        : type === 'driver'
          ? 'driver'
          : type === 'source'
            ? 'source'
            : 'date';
  const groups = new Map<string, ReportRow[]>();
  for (const row of rows) {
    // Vehicle type comes from the current truck record; trips do not store a copy of it.
    const truckType = data.masters.find((m) => m.id === row.truck)?.truckType;
    const key =
      type === 'weekly' || type === 'monthly'
        ? reportPeriod(row.date, type)
        : type === 'truckType'
          ? truckType
            ? truckTypes[truckType]
            : 'ไม่ระบุประเภท'
          : row[field];
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }
  let cumulative = 0;
  const result: (string | number)[][] = [
    [
      type === 'cumulative' ? 'วันที่' : reportTypes[type],
      'เที่ยวบันทึก',
      'เที่ยวที่ยืนยัน',
      'เที่ยวรอตรวจ',
      'ปริมาตรที่ทราบ m³',
      'ปริมาตรยืนยัน m³',
      'เที่ยวที่ไม่ทราบปริมาตร',
      ...(type === 'cumulative' ? ['ปริมาตรสะสมที่ทราบ m³'] : []),
      ...(includeEvidence ? ['เลขอ้างอิงหลักฐาน'] : []),
    ],
  ];
  for (const [key, group] of [...groups].sort(([a], [b]) => a.localeCompare(b))) {
    const t = reportTotals(group);
    cumulative += t.volume;
    result.push([
      type === 'truckType'
        ? key
        : field === 'project'
          ? project(key)
          : field === 'date'
            ? key
            : name(key) || 'ไม่ระบุ',
      t.trips,
      t.verifiedTrips,
      t.trips - t.verifiedTrips,
      t.volume,
      t.verifiedVolume,
      t.unknownVolumeTrips,
      ...(type === 'cumulative' ? [cumulative] : []),
      ...(includeEvidence
        ? [[...new Set(group.flatMap((row) => row.evidenceRefs ?? []))].join(' / ')]
        : []),
    ]);
  }
  return result;
}
export function reportPeriod(date: string, period: 'weekly' | 'monthly') {
  if (!validDate(date)) throw Error('วันที่รายงานไม่ถูกต้อง');
  if (period === 'monthly') return date.slice(0, 7);
  const monday = new Date(`${date}T00:00:00Z`);
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  return monday.toISOString().slice(0, 10);
}
export function reportMetadata(
  data: Data,
  type: ReportType,
  filter: ReportFilter,
  generatedAt = new Date().toISOString(),
): [string, string][] {
  const display = (value: string) =>
    data.projects.find((item) => item.id === value)?.name ??
    data.masters.find((item) => item.id === value)?.name ??
    value;
  return [
    ['รายงาน', reportTypes[type]],
    [
      'สร้างเมื่อ (Asia/Bangkok)',
      new Date(generatedAt).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' }),
    ],
    [
      'ตัวกรอง',
      Object.entries(filter)
        .filter(([, value]) => value)
        .map(([key, value]) => `${key}=${display(value)}`)
        .join('; ') || 'ทั้งหมด',
    ],
    [
      'หน่วยและขอบเขต',
      'ปริมาตรดินหลวมที่ส่งตาม snapshot รถ (m³) ไม่ใช่ปริมาตรถมแน่นหรือปริมาตรตามแบบ; สัปดาห์เริ่มวันจันทร์; filter วันที่ใช้ก่อนรวมยอด',
    ],
  ];
}
export function reportCsv(table: (string | number)[][], metadata: [string, string][] = []) {
  const exported = metadata.length
    ? table.map((row, index) => [...row, ...metadata.map((entry) => entry[index === 0 ? 0 : 1])])
    : table;
  return csv(
    exported.map((r, index) =>
      r.map((v, column) =>
        typeof v === 'number'
          ? String(v)
          : index > 0 && table[0][column] === 'ทะเบียนรถ'
            ? `'${v}`
            : v,
      ),
    ),
  );
}
export async function reportWorkbook(
  data: Data,
  rows: ReportRow[],
  type: ReportType,
  context: {
    filter?: ReportFilter;
    generatedAt?: string;
    includeEvidence?: boolean;
    money?: boolean;
  } = {},
) {
  const { default: write } = await import('write-excel-file/universal');
  const table = reportTable(data, rows, type, context.includeEvidence, context.money),
    totals = reportTotals(rows);
  const totalRow: (string | number)[] = table[0].map(() => '');
  totalRow[0] = 'รวม';
  for (const [label, value] of [
    ['เที่ยวบันทึก', totals.trips],
    ['เที่ยวที่ยืนยัน', totals.verifiedTrips],
    ['เที่ยวรอตรวจ', totals.trips - totals.verifiedTrips],
    ['ปริมาตร m³', totals.volume],
    ['ปริมาตรที่ทราบ m³', totals.volume],
    ['ปริมาตรยืนยัน m³', totals.verifiedVolume],
    ['เที่ยวที่ไม่ทราบปริมาตร', totals.unknownVolumeTrips],
  ] as [string, number][]) {
    const index = table[0].indexOf(label);
    if (index >= 0) totalRow[index] = value;
  }
  // The team table already carries its own team and grand totals.
  if (type !== 'team') table.push(totalRow);
  const cells = (table: (string | number)[][]): SheetData =>
    table.map((r, i) =>
      r.map((value, column) => ({
        value:
          typeof value === 'string' && i > 0 && table[0][column] === 'วันที่' && validDate(value)
            ? new Date(`${value}T00:00:00Z`)
            : value,
        type:
          typeof value === 'string' && i > 0 && table[0][column] === 'วันที่' && validDate(value)
            ? Date
            : typeof value === 'number'
              ? Number
              : String,
        ...(typeof value === 'string' && i > 0 && table[0][column] === 'วันที่' && validDate(value)
          ? { format: 'yyyy-mm-dd' }
          : typeof value === 'number'
            ? { format: '0.###' }
            : { format: '@' }),
        ...(i === 0 ? { fontWeight: 'bold' as const } : {}),
      })),
    );
  const summary = [
    ['รายการ', 'จำนวน'],
    ['เที่ยวรวม', totals.trips],
    ['ปริมาตรที่ทราบ m³', totals.volume],
    ['เที่ยวที่ยืนยัน', totals.verifiedTrips],
    ['ปริมาตรยืนยัน m³', totals.verifiedVolume],
    ['เที่ยวที่ไม่มี snapshot ความจุ', totals.unknownVolumeTrips],
  ];
  return write([
    { sheet: 'รายงาน', data: cells(table), columns: table[0].map(() => ({ width: 23 })) },
    { sheet: 'สรุปยอด', data: cells(summary), columns: [{ width: 40 }, { width: 24 }] },
    {
      sheet: 'ข้อมูลรายงาน',
      data: cells([
        ['รายการ', 'ค่า'],
        ...reportMetadata(data, type, context.filter ?? emptyReportFilter, context.generatedAt),
      ]),
      columns: [{ width: 32 }, { width: 90 }],
    },
  ]).toBlob();
}
export const escapeHtml = (value: unknown) =>
  String(value).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
export function printableReport(title: string, table: (string | number)[][], subtitle = '') {
  return `<!doctype html><html lang="th"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>@page{size:A4 landscape;margin:14mm;@bottom-center{content:"หน้า " counter(page) " / " counter(pages)}}body{font:12px Tahoma,"Noto Sans Thai",sans-serif;color:#111}table{border-collapse:collapse;width:100%}th,td{border:1px solid #999;padding:5px;overflow-wrap:anywhere}thead{display:table-header-group}tr{break-inside:avoid}h1{font-size:20px}</style></head><body><h1>${escapeHtml(title)}</h1><p>${escapeHtml(subtitle)}</p><table><thead><tr>${table[0].map((v) => `<th>${escapeHtml(v)}</th>`).join('')}</tr></thead><tbody>${table
    .slice(1)
    .map((r) => `<tr>${r.map((v) => `<td>${escapeHtml(v)}</td>`).join('')}</tr>`)
    .join('')}</tbody></table></body></html>`;
}
export function printDocument(html: string) {
  const target = window.open('', '_blank');
  if (!target) throw Error('กรุณาอนุญาตหน้าต่างพิมพ์รายงาน');
  target.document.write(html);
  target.document.close();
  target.focus();
  target.print();
}
export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob),
    a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
