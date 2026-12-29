import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import ProjectTripRates from '../ProjectTripRates';
import { financeRecords } from '../finance';
import type { Data } from '../models';
import { fixture, project } from './syncFixtures';

let latest: Data;
function Harness({ status = 'active' as const, fail = false }) {
  const [data, setData] = useState(() => {
    const value = fixture();
    latest = value;
    return value;
  });
  return (
    <ProjectTripRates
      data={data}
      project={{ ...project, status }}
      owner="admin"
      onChange={async (make) => {
        if (fail) throw Error('บันทึกในเครื่องไม่สำเร็จ');
        latest = make(latest);
        setData(latest);
      }}
    />
  );
}
const rates = () =>
  financeRecords(latest, project.id).flatMap((record) =>
    record.body.kind === 'rate' ? [record.body.entry] : [],
  );
async function fill(user: ReturnType<typeof userEvent.setup>, amount: string, reason: string) {
  const input = screen.getByLabelText('ค่าเที่ยว บาทต่อเที่ยว');
  await user.clear(input);
  await user.type(input, amount);
  await user.type(screen.getByLabelText('เหตุผลค่าเที่ยว'), reason);
  await user.click(screen.getByRole('button', { name: 'บันทึกค่าเที่ยว' }));
}

it('adds a per-trip truck rate and revises it while keeping the history', async () => {
  const user = userEvent.setup();
  render(<Harness />);
  expect(screen.getByText('ยังไม่กำหนดค่าเที่ยว')).toBeInTheDocument();
  await user.clear(screen.getByLabelText('วันที่เริ่มใช้ค่าเที่ยว'));
  await user.type(screen.getByLabelText('วันที่เริ่มใช้ค่าเที่ยว'), '2026-04-01');
  await fill(user, '340', 'ราคาเริ่มต้น');
  expect(await screen.findByRole('status')).toHaveTextContent('รอซิงก์');
  expect(rates()[0]).toMatchObject({
    side: 'truck',
    unit: 'trip',
    partyId: '',
    satang: 34000,
    effectiveFrom: '2026-04-01',
    revision: 1,
  });
  await user.click(screen.getByRole('button', { name: /^แก้ไขเรต/ }));
  await fill(user, '350.50', 'แก้ราคาที่ตกลง');
  expect(rates().map((rate) => [rate.revision, rate.satang])).toEqual([
    [1, 34000],
    [2, 35050],
  ]);
  const history = within(screen.getByRole('region', { name: 'ประวัติค่าเที่ยวรถ' }));
  expect(history.getByText('1 (ถูกแทนที่)')).toBeInTheDocument();
  expect(history.getByText('ราคาเริ่มต้น')).toBeInTheDocument();
  expect(history.getByText('แก้ราคาที่ตกลง')).toBeInTheDocument();
  expect(latest.audit.filter((a) => a.action === 'finance-rate-added')).toHaveLength(2);
});

it('rejects an invalid price and keeps the input when saving fails', async () => {
  const user = userEvent.setup();
  const view = render(<Harness />);
  await fill(user, '1.234', 'x');
  expect(screen.getByRole('alert')).toHaveTextContent('ทศนิยม');
  expect(rates()).toEqual([]);
  view.unmount();
  render(<Harness fail />);
  await fill(user, '340', 'x');
  expect(await screen.findByRole('alert')).toBeInTheDocument();
  expect(screen.getByLabelText('ค่าเที่ยว บาทต่อเที่ยว')).toHaveValue('340');
  expect(rates()).toEqual([]);
});

it('is read only for a project that is not active', () => {
  render(<Harness status={'completed' as 'active'} />);
  expect(screen.getByRole('button', { name: 'บันทึกค่าเที่ยว' })).toBeDisabled();
});
