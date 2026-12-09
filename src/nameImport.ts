import { normalizeName, saveMaster } from './masterData';
import { parseSurveyCsv } from './surveyImport';
import { validateWorkbookArchive } from './workbookSafety';
import { readBlobBytes } from './files';
import type { SheetData } from 'write-excel-file/universal';
import type { Data, Master } from './models';

/** Sheet tabs that hold one name per row. The order column has no field and is not stored. */
export const nameSheets = {
  source: { tab: 'แหล่งดิน', name: ['แหล่งดิน'], code: 'รหัสแหล่งดิน', title: 'แหล่งดิน' },
  soilType: {
    tab: 'ชนิดดิน',
    name: ['รายการ', 'ชนิดดิน'],
    code: 'รหัสวัสดุ',
    title: 'ชนิดดิน',
  },
} as const;
export type NameKind = keyof typeof nameSheets;

export interface NameRow {
  row: number;
  id: string;
  name: string;
}
export interface NamePlanRow extends NameRow {
  action: 'create' | 'rename' | 'skip' | 'error';
  note: string;
}

const text = (value: unknown) =>
  typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';

export function parseNameRows(kind: NameKind, table: unknown[][]): NameRow[] {
  const config = nameSheets[kind];
  const headers = (table[0] ?? []).map(text);
  const nameColumn = headers.findIndex((header) =>
    (config.name as readonly string[]).includes(header),
  );
  if (nameColumn < 0)
    throw Error(`ไม่พบคอลัมน์ ${config.name[0]} กรุณาตรวจหัวตารางในแท็บ ${config.tab}`);
  const codeColumn = headers.indexOf(config.code);
  return table
    .slice(1)
    .map((cells, index) => ({
      row: index + 2,
      id: codeColumn < 0 ? '' : text(cells[codeColumn]),
      name: text(cells[nameColumn]).replace(/\s+/g, ' '),
      blank: cells.every((cell) => !text(cell)),
    }))
    .filter((row) => !row.blank)
    .map(({ row, id, name }) => ({ row, id, name }));
}

export function planNameImport(kind: NameKind, rows: NameRow[], masters: Master[]) {
  const existing = masters.filter((item) => item.kind === kind);
  const seen = new Set<string>();
  return rows.map((row): NamePlanRow => {
    const result = (action: NamePlanRow['action'], note = '') => ({ ...row, action, note });
    const key = normalizeName(row.name);
    if (!row.name) return result('error', 'ไม่มีชื่อในแถวนี้');
    if (row.name.length > 200) return result('error', 'ชื่อยาวเกิน 200 ตัวอักษร');
    if (seen.has(key)) return result('skip', 'ชื่อซ้ำกับแถวก่อนหน้าในชีต');
    seen.add(key);
    const byName = existing.find((item) => normalizeName(item.name) === key);
    if (row.id) {
      const byId = existing.find((item) => item.id === row.id);
      if (!byId) return result('error', 'รหัสนี้ไม่พบในระบบ ให้เว้นว่างเพื่อเพิ่มรายการใหม่');
      if (byName && byName.id !== byId.id) return result('error', 'ชื่อชนกับรายการอื่นในระบบ');
      return byId.name === row.name
        ? result('skip', 'มีอยู่แล้ว')
        : result('rename', `เปลี่ยนชื่อจาก ${byId.name}`);
    }
    if (byName) return result('skip', byName.active ? 'มีอยู่แล้ว' : 'มีอยู่แล้วแต่ปิดใช้งาน');
    return result('create');
  });
}

export function applyNameImport(
  data: Data,
  kind: NameKind,
  rows: NameRow[],
  actor: string,
  previewMasters: Master[],
): Data {
  if (JSON.stringify(data.masters) !== JSON.stringify(previewMasters))
    throw Error('ข้อมูลพื้นฐานเปลี่ยนระหว่างตรวจไฟล์ กรุณาอ่านชีตใหม่ก่อนบันทึก');
  const plan = planNameImport(kind, rows, data.masters);
  if (plan.some((row) => row.action === 'error')) throw Error('กรุณาแก้แถวที่ผิดพลาดในชีตก่อน');
  const now = new Date().toISOString();
  let next = data;
  for (const row of plan) {
    if (row.action === 'skip') continue;
    const old = next.masters.find((item) => item.id === row.id && item.kind === kind);
    next = saveMaster(
      next,
      old
        ? { ...old, name: row.name, updatedAt: now }
        : {
            id: crypto.randomUUID(),
            kind,
            name: row.name,
            detail: '',
            capacity: 0,
            active: true,
            createdAt: now,
            updatedAt: now,
          },
      actor,
    );
  }
  return next;
}

/**
 * Reads names from a local .xlsx (tab named like the old Google Sheet, or the one sheet whose
 * header row matches) or a .csv file. Replaces the former Google Sheets reader so importing needs
 * no Google authorisation; a sheet exported from Google Sheets as .xlsx works unchanged.
 */
export async function readNameImportFile(file: File, kind: NameKind) {
  if (!file.size || file.size > 5 * 1024 * 1024) throw Error('เลือกไฟล์ขนาดไม่เกิน 5 MB');
  const config = nameSheets[kind];
  const bytes = await readBlobBytes(file);
  const lower = file.name.toLowerCase();
  let table: unknown[][], title: string;
  if (lower.endsWith('.csv')) {
    table = parseSurveyCsv(new TextDecoder('utf-8', { fatal: true }).decode(bytes), 20001);
    title = config.tab;
  } else if (lower.endsWith('.xlsx')) {
    validateWorkbookArchive(bytes);
    const {
      default: readWorkbook,
      readSheet,
      SheetNotFoundError,
    } = await import('read-excel-file/universal');
    const input = new Uint8Array(bytes).slice().buffer;
    try {
      table = await readSheet(input, config.tab);
      title = config.tab;
    } catch (error) {
      if (!(error instanceof SheetNotFoundError)) throw error;
      // A renamed tab is accepted only when exactly one sheet carries the expected header.
      const matches = (await readWorkbook(input)).filter(({ data }) =>
        (data[0] ?? []).some((cell) =>
          (config.name as readonly string[]).includes(String(cell ?? '').trim()),
        ),
      );
      if (matches.length > 1)
        throw Error(`พบหลายชีตที่มีคอลัมน์ ${config.name[0]} กรุณาตั้งชื่อชีตเป็น ${config.tab}`);
      if (!matches.length) throw Error(`ไม่พบแท็บ ${config.tab} ในไฟล์`);
      table = matches[0].data;
      title = matches[0].sheet;
    }
  } else throw Error('รองรับไฟล์ .csv หรือ .xlsx เท่านั้น');
  const rows = parseNameRows(kind, table);
  if (!rows.length) throw Error(`ไม่มีข้อมูลในแท็บ ${title}`);
  return { rows, title };
}

/** A one-tab template with the columns the reader expects; the ลำดับ column is not stored. */
export async function createNameWorkbook(kind: NameKind): Promise<Blob> {
  const config = nameSheets[kind];
  const { default: write } = await import('write-excel-file/universal');
  const cell = (value: string) => ({ value, type: String, format: '@' });
  const header = ['ลำดับ', config.name[0], config.code].map((value) => ({
    ...cell(value),
    fontWeight: 'bold' as const,
    backgroundColor: '#244D3C',
    textColor: '#FFFFFF',
  }));
  const data: SheetData = [header];
  // Fully blank rows: a row with only a sequence number must not count as data.
  for (let index = 0; index < 50; index++) data.push([cell(''), cell(''), cell('')]);
  return write([
    {
      sheet: config.tab,
      data,
      columns: [{ width: 10 }, { width: 42 }, { width: 30 }],
    },
  ]).toBlob();
}
