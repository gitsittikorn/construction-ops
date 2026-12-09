import { fireEvent, render, screen } from '@testing-library/react';
import NameImportPanel from '../NameImportPanel';
import {
  applyNameImport,
  createNameWorkbook,
  nameSheets,
  parseNameRows,
  planNameImport,
  readNameImportFile,
} from '../nameImport';
import { emptyData, type Data } from '../models';

// Fictitious names in the layout of the two tabs.
const sources = [
  ['รหัสแหล่งดิน', 'ลำดับ', 'แหล่งดิน'],
  ['', '1', 'บ่อหนึ่ง'],
  ['', '2', ' บ่อ  สอง '],
  [],
  ['', '', ' '],
];
const soils = [
  ['รหัสวัสดุ', 'ลำดับ', 'รายการ'],
  ['', '1', 'ดินถม'],
  ['', '2', 'หิน 3/4'],
];

it('reads both layouts, ignoring blank rows and tidying spaces', () => {
  expect(parseNameRows('source', sources).map((row) => row.name)).toEqual(['บ่อหนึ่ง', 'บ่อ สอง']);
  expect(parseNameRows('soilType', soils).map((row) => row.name)).toEqual(['ดินถม', 'หิน 3/4']);
  expect(() => parseNameRows('soilType', [['ลำดับ']])).toThrow('รายการ');
});

it('adds new names once, keeps existing ones and does not duplicate on re-import', () => {
  const rows = parseNameRows('soilType', [...soils, ['', '3', 'ดินถม']]);
  expect(planNameImport('soilType', rows, []).map((row) => row.action)).toEqual([
    'create',
    'create',
    'skip',
  ]);
  const data = applyNameImport(emptyData, 'soilType', rows, 'owner', []);
  expect(data.masters.map((item) => [item.kind, item.name])).toEqual([
    ['soilType', 'ดินถม'],
    ['soilType', 'หิน 3/4'],
  ]);
  const again = applyNameImport(data, 'soilType', rows, 'owner', data.masters);
  expect(again).toEqual(data);
  // The same name may exist in another category.
  expect(planNameImport('source', rows, data.masters)[0].action).toBe('create');
});

it('renames only by code and writes nothing when a row is wrong or the data moved on', () => {
  const data = applyNameImport(emptyData, 'source', parseNameRows('source', sources), 'owner', []);
  const [first] = data.masters;
  const renamed = applyNameImport(
    data,
    'source',
    [{ row: 2, id: first.id, name: 'บ่อใหม่' }],
    'owner',
    data.masters,
  );
  expect(renamed.masters.find((item) => item.id === first.id)?.name).toBe('บ่อใหม่');
  const bad = [
    { row: 2, id: '', name: 'บ่อเพิ่ม' },
    { row: 3, id: 'unknown', name: 'x' },
  ];
  expect(() => applyNameImport(data, 'source', bad, 'owner', data.masters)).toThrow('ผิดพลาด');
  expect(() => applyNameImport(data, 'source', bad, 'owner', [])).toThrow('เปลี่ยน');
  expect(planNameImport('source', [{ row: 2, id: '', name: '' }], [])[0].action).toBe('error');
});

async function workbook(sheets: { sheet: string; rows: (string | number)[][] }[]) {
  const write = (await import('write-excel-file/universal')).default;
  return new File(
    [
      await write(
        sheets.map(({ sheet, rows }) => ({
          sheet,
          data: rows.map((row) => row.map((value) => ({ value, type: String, format: '@' }))),
        })),
      ).toBlob(),
    ],
    'names.xlsx',
    { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
  );
}

it('reads an xlsx by its tab name, matches one renamed tab by header and refuses ambiguity', async () => {
  const tab = nameSheets.soilType.tab;
  const file = await workbook([{ sheet: tab, rows: soils }]);
  const result = await readNameImportFile(file, 'soilType');
  expect(result.title).toBe('ชนิดดิน');
  expect(result.rows.map((row) => row.name)).toEqual(['ดินถม', 'หิน 3/4']);

  const renamed = await workbook([{ sheet: 'ข้อมูล', rows: soils }]);
  expect((await readNameImportFile(renamed, 'soilType')).title).toBe('ข้อมูล');

  const missing = await workbook([
    {
      sheet: 'อื่น',
      rows: [
        ['หัวอื่น', 'ๆ'],
        ['a', 'b'],
      ],
    },
  ]);
  await expect(readNameImportFile(missing, 'soilType')).rejects.toThrow('ไม่พบแท็บ ชนิดดิน');

  const ambiguous = await workbook([
    { sheet: 'หนึ่ง', rows: soils },
    { sheet: 'สอง', rows: soils },
  ]);
  await expect(readNameImportFile(ambiguous, 'soilType')).rejects.toThrow('พบหลายชีต');
});

it('reads a CSV, rejects other formats and reports an empty generated template', async () => {
  const csv = new File(['﻿รหัสแหล่งดิน,ลำดับ,แหล่งดิน\r\n,1,บ่อหนึ่ง\r\n,2,บ่อสอง\r\n'], 's.csv', {
    type: 'text/csv',
  });
  const result = await readNameImportFile(csv, 'source');
  expect(result.title).toBe('แหล่งดิน');
  expect(result.rows).toHaveLength(2);
  await expect(
    readNameImportFile(new File(['x'], 'names.txt', { type: 'text/plain' }), 'source'),
  ).rejects.toThrow('รองรับไฟล์ .csv หรือ .xlsx เท่านั้น');
  const template = new File([await createNameWorkbook('source')], 'template.xlsx', {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  await expect(readNameImportFile(template, 'source')).rejects.toThrow('ไม่มีข้อมูล');
});

function Harness() {
  const state = { data: emptyData as Data };
  return (
    <NameImportPanel
      kind="source"
      data={state.data}
      actor="owner"
      onChange={async (change) => {
        state.data = change(state.data);
      }}
    />
  );
}

it('previews a chosen file before writing and shows a header error without data', async () => {
  render(<Harness />);
  const input = screen.getByLabelText('เลือกไฟล์แหล่งดิน');
  fireEvent.change(input, {
    target: {
      files: [
        new File(['﻿รหัสแหล่งดิน,ลำดับ,แหล่งดิน\r\n,1,บ่อหนึ่ง\r\n'], 'sources.csv', {
          type: 'text/csv',
        }),
      ],
    },
  });
  expect(await screen.findByText('บ่อหนึ่ง')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'ยืนยันนำเข้าแหล่งดิน' }));
  expect(await screen.findByText(/นำเข้าแหล่งดินสำเร็จ เพิ่ม 1/)).toBeInTheDocument();
  fireEvent.change(input, {
    target: { files: [new File(['﻿ชื่อ,หมายเหตุ\r\nx,y\r\n'], 'bad.csv', { type: 'text/csv' })] },
  });
  expect(await screen.findByRole('alert')).toHaveTextContent('ไม่พบคอลัมน์ แหล่งดิน');
  expect(screen.queryByRole('table')).toBeNull();
});
