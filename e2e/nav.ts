import type { Page } from '@playwright/test';

const parents: Record<string, string> = {
  ยืนยันยอดประจำวัน: 'บันทึกเที่ยวดิน',
  ประวัติแบบเดิม: 'บันทึกเที่ยวดิน',
  ซิงก์และสำรองข้อมูล: 'การตั้งค่า',
};

/** Opens a page from the sidebar, expanding its main menu first when needed. */
export async function openMenu(page: Page, name: string) {
  const nav = page.getByRole('navigation', { name: 'เมนูหลัก' });
  const label = name === 'รายงาน' ? 'รายงานและสรุปยอด' : name;
  const target = nav.getByRole('button', { name: label, exact: true });
  await nav.getByRole('button', { name: 'โครงการ', exact: true }).waitFor();
  if (!(await target.isVisible()))
    await nav.getByRole('button', { name: parents[label], exact: true }).click();
  await target.click();
}
