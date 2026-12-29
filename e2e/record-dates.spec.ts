import { test, expect, type Page } from '@playwright/test';
import { openMenu } from './nav';
import type { Data } from '../src/models';

// Local copies of the app's Bangkok date helpers so the spec follows the same rules.
const workDate = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
const shiftDate = (iso: string, days: number) => {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};
const displayDate = (iso: string) => {
  const [year, month, day] = iso.split('-').map(Number);
  return `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year + 543}`;
};

async function seedRecordPage(page: Page, startDate = '') {
  await page.goto('/');
  await page.evaluate(async (start) => {
    const path = '/src/storage.ts';
    const { persistData } = await import(path);
    const stamp = { createdAt: 'x', updatedAt: 'x' };
    const master = (
      id: string,
      kind: string,
      name: string,
      extra: Record<string, unknown> = {},
    ) => ({
      ...stamp,
      id,
      kind,
      name,
      detail: '',
      capacity: 0,
      active: true,
      ...extra,
    });
    await persistData('local', {
      projects: [
        {
          ...stamp,
          id: 'p',
          name: 'โครงการทดสอบ',
          customer: '',
          location: '',
          startDate: start,
          endDate: '',
          status: 'active',
          description: '',
        },
      ],
      masters: [
        master('driver', 'driver', 'หนึ่ง'),
        master('t1', 'truck', '80-0001', { capacity: 6, driverId: 'driver' }),
        master('s1', 'source', 'บ่อหนึ่ง'),
      ],
      trips: [],
      audit: [],
    } as unknown as Data);
  }, startDate);
  await page.reload();
}

async function seedDailyRows(page: Page) {
  await page.goto('/');
  await page.evaluate(async () => {
    const storagePath = '/src/storage.ts',
      dailyPath = '/src/daily.ts';
    const { persistData } = await import(storagePath);
    const stamp = { createdAt: 'x', updatedAt: 'x' };
    const master = (
      id: string,
      kind: string,
      name: string,
      extra: Record<string, unknown> = {},
    ) => ({
      ...stamp,
      id,
      kind,
      name,
      detail: '',
      capacity: 0,
      active: true,
      ...extra,
    });
    await persistData('local', {
      projects: [
        {
          ...stamp,
          id: 'p',
          name: 'โครงการทดสอบ',
          customer: '',
          location: '',
          startDate: '',
          endDate: '',
          status: 'active',
          description: '',
        },
      ],
      masters: [
        master('ta', 'tag', 'ทีมก'),
        master('tb', 'tag', 'ทีมข'),
        master('driver', 'driver', 'สมชาย'),
        master('t10', 'truck', '80-0010', { capacity: 6 }),
        master('t2', 'truck', '80-0002', { capacity: 6 }),
        master('t1', 'truck', '80-0001', { capacity: 6 }),
        master('t3', 'truck', '80-0003', { capacity: 6 }),
      ],
      trips: [],
      audit: [],
    } as unknown as Data);
    const daily = await import(dailyPath);
    const { updateData } = await import(storagePath);
    await updateData('local', (data: any) => {
      let next = daily.createDaily(data, 'p', workDateIso(), 'local');
      const row = (id: string, truckId: string, teamId: string, tripCount: number) => ({
        id,
        truckId,
        driverId: 'driver',
        teamId,
        sourceId: '',
        soilType: '',
        tripCount,
        capacity: 6,
        reportedTrips: null,
        notes: '',
      });
      for (const item of [
        row('r1', 't10', 'tb', 2),
        row('r2', 't2', 'tb', 1),
        row('r3', 't1', 'ta', 3),
        row('r4', 't3', '', 1),
      ]) {
        const session = daily.dailySessions(next)[0];
        next = daily.saveDailyRow(next, session.id, session.body.version, item, 'local');
      }
      return next;
    });
    function workDateIso() {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Bangkok',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date());
    }
  });
  await page.reload();
}

const storedWorkspaces = (page: Page) =>
  page.evaluate(async () => {
    const path = '/src/storage.ts';
    const data = await (await import(path)).loadData('local');
    return data.workspaces ?? [];
  });

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 375, height: 812 },
]) {
  test(`calendar restrictions, quick dates and backdated recording at ${viewport.width}px`, async ({
    page,
  }) => {
    const today = workDate(),
      yesterday = shiftDate(today, -1),
      earlier = shiftDate(today, -5);
    await page.setViewportSize(viewport);
    await seedRecordPage(page);
    const fits = () =>
      page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2);

    // History calendar: today selectable, unrecorded past days and future days disabled.
    await page.getByRole('button', { name: 'ย้อนหลัง', exact: true }).click();
    const calendar = page.getByRole('dialog', { name: 'เลือกวันที่ที่บันทึกแล้ว' });
    const day = (iso: string, recorded = false) =>
      calendar.getByRole('button', {
        name: `${displayDate(iso)}${recorded ? ' · มีรายการบันทึก' : ''}`,
        exact: true,
      });
    if (earlier.slice(0, 7) === today.slice(0, 7)) await expect(day(earlier)).toBeDisabled();
    if (yesterday.slice(0, 7) === today.slice(0, 7)) await expect(day(yesterday)).toBeDisabled();
    await expect(day(today)).toBeEnabled();
    if (shiftDate(today, 1).slice(0, 7) === today.slice(0, 7))
      await expect(day(shiftDate(today, 1))).toBeDisabled();
    expect(await fits()).toBe(true);
    await calendar.getByRole('button', { name: 'ปิด', exact: true }).click();

    // Yesterday without records leads straight into the backdate flow.
    await page.getByRole('button', { name: 'เมื่อวาน', exact: true }).click();
    await expect(page.getByText(/เมื่อวานยังไม่มีรายการบันทึก/)).toBeVisible();
    const backdate = page.getByRole('dialog', { name: 'เพิ่มบันทึกย้อนหลัง' });
    const backDay = backdate.getByRole('button', { name: displayDate(yesterday), exact: true });
    // Month boundaries: walk back one month when yesterday is not visible yet.
    for (let steps = 0; steps < 2 && !(await backDay.isVisible().catch(() => false)); steps++)
      await backdate.getByRole('button', { name: 'เดือนก่อนหน้า', exact: true }).click();
    await backDay.click();
    await expect(
      page.getByText(new RegExp(`กำลังดูและบันทึกย้อนหลังวันที่ ${displayDate(yesterday)}`)),
    ).toBeVisible();
    // No day is created in storage until a trip is actually saved.
    expect(await storedWorkspaces(page)).toEqual([]);

    await page.getByRole('button', { name: 'บันทึก 1 เที่ยว 80-0001', exact: true }).click();
    await expect(page.getByLabel('เที่ยวทั้งหมดของวัน')).toHaveText('1');
    const sessions = await storedWorkspaces(page);
    expect(sessions).toHaveLength(1);
    expect(sessions[0].body.date).toBe(yesterday);
    expect(sessions[0].body.rows[0].tripCount).toBe(1);

    // The recorded day is immediately available in the normal calendar with its marker.
    await page.getByRole('button', { name: 'ย้อนหลัง', exact: true }).click();
    const recorded = day(yesterday, true);
    for (let steps = 0; steps < 2 && !(await recorded.isVisible().catch(() => false)); steps++)
      await calendar.getByRole('button', { name: 'เดือนก่อนหน้า', exact: true }).click();
    await expect(recorded).toBeEnabled();
    await expect(recorded).toHaveClass(/has-trips/);
    await recorded.click();
    await expect(page.getByLabel('เที่ยวทั้งหมดของวัน')).toHaveText('1');
    await page.getByRole('button', { name: 'วันนี้', exact: true }).click();
    await expect(page.getByLabel('เที่ยวทั้งหมดของวัน')).toHaveText('0');
    expect(await fits()).toBe(true);
  });

  test(`daily summary numbers, groups and filters by team at ${viewport.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await seedDailyRows(page);
    await openMenu(page, 'ยืนยันยอดประจำวัน');
    const table = page.locator('section[aria-label="งานรายวัน"] table');
    await expect(table.getByRole('columnheader', { name: 'ลำดับ', exact: true })).toBeVisible();
    const rowTexts = table.locator('tbody tr');
    await expect(rowTexts).toHaveCount(4);
    // ทีมก first, ทีมข with numeric plates inside, and the unteamed truck last.
    await expect(rowTexts.nth(0)).toContainText('80-0001');
    await expect(rowTexts.nth(0)).toContainText('1');
    await expect(rowTexts.nth(1)).toContainText('80-0002');
    await expect(rowTexts.nth(2)).toContainText('80-0010');
    await expect(rowTexts.nth(3)).toContainText('80-0003');

    // Team filter renumbers the sequence and totals only the filtered rows.
    await page.getByLabel('กรองทีมรายวัน', { exact: true }).selectOption('tb');
    await expect(rowTexts).toHaveCount(2);
    await expect(rowTexts.nth(0)).toContainText('80-0002');
    await expect(rowTexts.nth(1)).toContainText('80-0010');
    await expect(
      page.getByText(/รถ 2 คัน · คนขับ 1 คน · เที่ยวบันทึก 3 · ปริมาตร 18 m³/),
    ).toBeVisible();
    await expect(
      page.getByText(/ทั้งวัน: รถ 4 คัน · เที่ยวบันทึก 7 · ปริมาตร 42 m³/),
    ).toBeVisible();
    await page.getByLabel('กรองทีมรายวัน', { exact: true }).selectOption('');
    await expect(rowTexts).toHaveCount(4);
    await expect(page.getByText(/เที่ยวบันทึก 7 · ปริมาตร 42 m³/)).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2),
    ).toBe(true);
  });
}

test('backdating respects the project start date', async ({ page }) => {
  const today = workDate(),
    yesterday = shiftDate(today, -1);
  await seedRecordPage(page, yesterday);
  await page.getByRole('button', { name: '+ เพิ่มบันทึกย้อนหลัง', exact: true }).click();
  const backdate = page.getByRole('dialog', { name: 'เพิ่มบันทึกย้อนหลัง' });
  await expect(backdate.getByRole('note')).toContainText(displayDate(yesterday));
  const backDay = backdate.getByRole('button', { name: displayDate(yesterday), exact: true });
  for (let steps = 0; steps < 2 && !(await backDay.isVisible().catch(() => false)); steps++)
    await backdate.getByRole('button', { name: 'เดือนก่อนหน้า', exact: true }).click();
  await expect(backDay).toBeEnabled();
  // Navigating further back is locked to the project start month.
  await expect(backdate.getByRole('button', { name: 'เดือนก่อนหน้า', exact: true })).toBeDisabled();
  await backDay.click();
  await page.getByRole('button', { name: 'บันทึก 1 เที่ยว 80-0001', exact: true }).click();
  await expect(page.getByLabel('เที่ยวทั้งหมดของวัน')).toHaveText('1');
});
