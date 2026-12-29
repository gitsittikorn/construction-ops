import { openMenu } from './nav';
import { test, expect } from '@playwright/test';
import type { Data } from '../src/models';
for (const viewport of [
  { width: 1440, height: 1000 },
  { width: 800, height: 1280 },
  { width: 390, height: 844 },
]) {
  test(`novice workflow: five main menus, readable forms, report recovery and preserved data at ${viewport.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto('/');
    await openMenu(page, 'โครงการ');
    await page.evaluate(async () => {
      const storagePath = '/src/storage.ts',
        fixturePath = '/src/test/syncFixtures.ts';
      const { persistData } = await import(storagePath);
      const { fixture } = await import(fixturePath);
      await persistData('local', fixture());
    });
    await page.reload();
    await openMenu(page, 'โครงการ');
    const nav = page.getByRole('navigation');
    await expect(page.getByText('Site', { exact: true })).toBeVisible();
    expect(await nav.locator('.nav-item > button').allTextContents()).toEqual([
      expect.stringContaining('บันทึกเที่ยวดิน'),
      'โครงการ',
      'ข้อมูลพื้นฐาน',
      'รายงานและสรุปยอด',
      'การตั้งค่า',
    ]);
    await openMenu(page, 'รายงาน');
    await page.getByLabel('รายงานตั้งแต่วันที่', { exact: true }).fill('2027-01-01');
    await page.getByLabel('รายงานถึงวันที่', { exact: true }).fill('2026-01-01');
    await expect(
      page.getByRole('button', { name: 'ส่งออกรายงาน Excel', exact: true }),
    ).toBeDisabled();
    await expect(page.getByRole('alert')).toContainText('ช่วงวันที่รายงานไม่ถูกต้อง');
    await page.getByRole('button', { name: 'ล้างตัวกรองรายงาน', exact: true }).click();
    await expect(page.getByRole('alert')).toHaveCount(0);
    const labels = [
      'ยืนยันยอดประจำวัน',
      'ประวัติแบบเดิม',
      'โครงการ',
      'ข้อมูลพื้นฐาน',
      'รายงานและสรุปยอด',
      'ซิงก์และสำรองข้อมูล',
      'การตั้งค่า',
    ];
    for (const label of labels) {
      await openMenu(page, label);
      await page.getByRole('heading', { level: 1, name: label, exact: true }).waitFor();
      const guide = page.locator('.page-guide');
      await guide.locator('summary').click();
      await expect(guide.getByRole('listitem')).toHaveCount(3);
      await expect(guide.getByRole('listitem').first()).toBeVisible();
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2))
        .toBe(true);
      const gaps = await page
        .locator('main label')
        .evaluateAll((labels) =>
          labels
            .filter(
              (label) =>
                label.querySelector('select, input:not([type="checkbox"]):not([type="radio"])') &&
                label.getBoundingClientRect().height > 0,
            )
            .map((label) => parseFloat(getComputedStyle(label).rowGap)),
        );
      expect(gaps.every((gap) => gap >= 8)).toBe(true);
      if (label === 'ข้อมูลพื้นฐาน' && viewport.width === 1440)
        await page.screenshot({ path: test.info().outputPath('masters.png'), fullPage: false });
    }
    const stored: Data = await page.evaluate(async () => {
      const path = '/src/storage.ts';
      return (await import(path)).loadData('local');
    });
    expect(stored.projects).toHaveLength(1);
    expect(stored.trips).toHaveLength(1);
    expect(stored.trips[0].syncStatus).toBe('pending');
  });
}
