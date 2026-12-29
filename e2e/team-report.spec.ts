import { readFile } from 'node:fs/promises';
import { test, expect, type Page } from '@playwright/test';
import { readSheet } from 'read-excel-file/universal';
import { openMenu } from './nav';

/** 24 trips on 04/04/69 and 49 on 06/04/69 for eight six-wheel trucks of one team. */
async function seed(page: Page) {
  await page.goto('/');
  await openMenu(page, 'โครงการ');
  await page.evaluate(async () => {
    const fixtures = '/src/test/syncFixtures.ts',
      storage = '/src/storage.ts',
      daily = '/src/daily.ts';
    const { fixture, truck, project } = await import(fixtures);
    const { createDaily, saveDailyRow, sessionId, dailySessions } = await import(daily);
    const trucks: [string, number, number][] = [
      ['80-5277', 7, 8],
      ['81-0775', 5, 9],
      ['70-8068', 0, 3],
      ['80-6143', 6, 0],
      ['80-6611', 6, 9],
      ['80-7098', 0, 9],
      ['81-1722', 0, 3],
      ['80-5600', 0, 8],
    ];
    let data = fixture();
    data.trips = [];
    data.masters = [
      { ...truck, id: 'team', kind: 'tag', name: 'ทีมโก้หีด' },
      ...trucks.map(([plate]) => ({
        ...truck,
        id: plate,
        name: plate,
        province: 'พังงา',
        truckType: 'six-wheel',
        nickname: `เล่น ${plate}`,
        tagIds: ['team'],
      })),
    ];
    for (const [index, date] of ['2026-04-04', '2026-04-06'].entries()) {
      data = createDaily(data, project.id, date, 'local');
      for (const row of trucks) {
        const tripCount = row[index + 1] as number;
        if (!tripCount) continue;
        const id = sessionId(project.id, date);
        const session = dailySessions(data).find((item: { id: string }) => item.id === id);
        data = saveDailyRow(
          data,
          id,
          session.body.version,
          {
            id: `${date}-${row[0]}`,
            truckId: row[0],
            driverId: '',
            teamId: 'team',
            sourceId: '',
            soilType: '',
            tripCount,
            capacity: 6,
            reportedTrips: null,
            notes: '',
          },
          'local',
        );
      }
    }
    await (await import(storage)).persistData('local', data);
  });
  await page.reload();
  await openMenu(page, 'โครงการ');
}

async function setRate(page: Page) {
  await page.getByRole('navigation').getByRole('button', { name: 'โครงการ', exact: true }).click();
  await page.getByRole('button', { name: /^(ดู|ดูรายละเอียด) / }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('วันที่เริ่มใช้ค่าเที่ยว', { exact: true }).fill('2026-04-01');
  await dialog.getByLabel('ค่าเที่ยว บาทต่อเที่ยว', { exact: true }).fill('340');
  await dialog.getByLabel('เหตุผลค่าเที่ยว', { exact: true }).fill('ราคาตกลง');
  await dialog.getByRole('button', { name: 'บันทึกค่าเที่ยว', exact: true }).click();
  await expect(dialog.getByRole('region', { name: 'ประวัติค่าเที่ยวรถ' })).toContainText('340.00');
  await dialog.getByRole('button', { name: 'ปิดรายละเอียด', exact: true }).click();
}

const noPageOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);

async function download(page: Page, name: string) {
  const event = page.waitForEvent('download');
  await page.getByRole('button', { name, exact: true }).click();
  return readFile((await (await event).path())!);
}

test('a rate set on the project turns the daily report into a payable team statement', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await seed(page);
  await openMenu(page, 'รายงาน');
  const summary = page.getByLabel('ยอดสรุปรายงาน');
  await expect(summary).toContainText('73');
  await expect(summary).toContainText('ยังไม่กำหนด');
  await setRate(page);
  await openMenu(page, 'รายงาน');
  await expect(summary).toContainText('24,820');
  await expect(page.getByRole('heading', { name: 'โครงการ Site', exact: true })).toBeVisible();
  const team = page.getByRole('region', { name: 'ทีมโก้หีด', exact: true });
  const table = team.getByRole('region', { name: /ตารางรายงาน/ });
  await expect(table.getByRole('columnheader')).toHaveText([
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
  await expect(table.getByRole('row', { name: /80-5277/ }).getByRole('cell')).toHaveText([
    /\d/,
    '80-5277',
    'พังงา',
    'เล่น 80-5277',
    '7',
    '8',
    '15',
    '340',
    '5,100',
  ]);
  await expect(table.getByRole('row', { name: /รวม 6 ล้อ/ }).getByRole('cell')).toHaveText([
    'รวม 6 ล้อ',
    '',
    '24',
    '49',
    '73',
    '340',
    '24,820',
  ]);
  const pay = team.getByRole('region', { name: /ยอดจ่ายรายวัน/ });
  await expect(pay).toContainText('8,160');
  await expect(pay).toContainText('16,660');
  await page.screenshot({ path: 'test-results/team-report.png', fullPage: true });

  const csv = (await download(page, 'ส่งออกรายงาน CSV')).toString('utf8');
  expect(csv).toContain('โครงการ Site');
  expect(csv).toContain('"รวม 6 ล้อ","","","","24","49","73","340","24820"');
  const bytes = await download(page, 'ส่งออกรายงาน Excel');
  const sheet = await readSheet(Uint8Array.from(bytes).buffer, 'รายงาน');
  expect(sheet.flat()).toContain('โครงการ Site');
  expect(sheet.find((row) => row[0] === 'รวม 6 ล้อ')?.slice(4, 9)).toEqual([
    24, 49, 73, 340, 24820,
  ]);

  await page.evaluate(() => {
    const open = window.open.bind(window);
    window.open = (...args) => {
      const target = open(...args);
      if (target) target.print = () => {};
      return target;
    };
  });
  const popupEvent = page.waitForEvent('popup');
  await page.getByRole('button', { name: 'พิมพ์ / บันทึกรายงาน PDF A4', exact: true }).click();
  const popup = await popupEvent;
  await expect(popup.getByText(/โครงการ Site/)).toBeVisible();
  await expect(popup.getByRole('columnheader', { name: 'ทีมโก้หีด' })).toBeVisible();
  await expect(popup.getByRole('cell', { name: '24,820' }).first()).toBeVisible();
  const pdf = await popup.pdf({ printBackground: true, preferCSSPageSize: true });
  expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
  await popup.setViewportSize({ width: 1120, height: 790 });
  await popup.screenshot({ path: 'test-results/team-report-print.png', fullPage: true });
  await popup.close();

  const plate = page.getByRole('combobox', { name: 'กรองทะเบียนรถ / คนขับ', exact: true });
  await plate.fill('805277');
  await page.getByRole('option', { name: '80-5277', exact: true }).click();
  await expect(summary).toContainText('5,100');
  const teamBox = page.getByRole('combobox', { name: 'กรองทีม', exact: true });
  await teamBox.fill('โก้');
  await teamBox.press('Enter');
  await expect(team).toBeVisible();
  await page.getByLabel('รายงานตั้งแต่วันที่', { exact: true }).fill('2027-01-01');
  await expect(team).toHaveCount(0);
  await expect(page.getByText(/ยังไม่พบรายการในช่วงที่เลือก/)).toBeVisible();
  await page.getByRole('button', { name: 'ล้างตัวกรองรายงาน', exact: true }).click();
  await expect(summary).toContainText('24,820');
});

for (const viewport of [
  { width: 800, height: 1000 },
  { width: 390, height: 844 },
]) {
  test(`the trip table scrolls inside itself with the plate pinned at ${viewport.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await seed(page);
    await setRate(page);
    await openMenu(page, 'รายงาน');
    const table = page.getByRole('region', { name: /ตารางรายงาน/ });
    const plate = table.getByRole('cell', { name: '80-5277', exact: true });
    const before = (await plate.boundingBox())!.x;
    const scrolled = await table.evaluate((element) => {
      element.scrollLeft = element.scrollWidth;
      return element.scrollLeft;
    });
    expect(scrolled).toBeGreaterThan(0);
    const after = (await plate.boundingBox())!.x;
    const label = (await table.getByRole('cell', { name: 'รวม 6 ล้อ' }).boundingBox())!;
    expect(label.x).toBeGreaterThanOrEqual((await table.boundingBox())!.x);
    // Pinned at its left offset: it never leaves the table when later columns come into view.
    expect(after).toBeGreaterThanOrEqual((await table.boundingBox())!.x);
    expect(after).toBeLessThanOrEqual(before);
    expect(await noPageOverflow(page)).toBe(true);
    await page.screenshot({ path: `test-results/team-report-${viewport.width}.png` });
  });
}
