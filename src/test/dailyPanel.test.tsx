import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import DailyPanel from '../DailyPanel';
import { createDaily, dailySessions, saveDailyRow } from '../daily';
import { workDate } from '../domain';
import { emptyData, type Data, type Master, type Project } from '../models';

const stamp = { createdAt: 'x', updatedAt: 'x' };
const master = (id: string, kind: Master['kind'], name: string, extra: Partial<Master> = {}) => ({
  ...stamp,
  id,
  kind,
  name,
  detail: '',
  capacity: 0,
  active: true,
  ...extra,
});
const project: Project = {
  ...stamp,
  id: 'p',
  name: 'โครงการทดสอบ',
  customer: '',
  location: '',
  startDate: '',
  endDate: '',
  status: 'active',
  description: '',
};
/** Rows are saved out of team and plate order on purpose. */
function dayData(): Data {
  let data: Data = {
    ...emptyData,
    projects: [project],
    masters: [
      master('tb', 'tag', 'ทีมข'),
      master('ta', 'tag', 'ทีมก'),
      master('d1', 'driver', 'คนขับหนึ่ง'),
      master('t10', 'truck', '80-0010', { capacity: 6 }),
      master('t2', 'truck', '80-0002', { capacity: 6 }),
      master('t1', 'truck', '80-0001', { capacity: 6 }),
      master('t3', 'truck', '80-0003', { capacity: 6 }),
    ],
  };
  data = createDaily(data, 'p', workDate(), 'owner');
  const row = (id: string, truckId: string, teamId: string, tripCount: number) => ({
    id,
    truckId,
    driverId: 'd1',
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
    const session = dailySessions(data)[0];
    data = saveDailyRow(data, session.id, session.body.version, item, 'owner');
  }
  return data;
}

function Harness({ initial, owner }: { initial: Data; owner: string }) {
  const [data, setData] = useState(initial);
  return (
    <DailyPanel owner={owner} data={data} onChange={async (change) => setData(change)} online />
  );
}

/** Plate names in table order; the owner view puts the sequence and checkbox cells first. */
const dataRows = () =>
  within(screen.getByRole('table')).getAllByRole('row').slice(1) as HTMLTableRowElement[];
const plates = () => dataRows().map((row) => row.cells[2].textContent);
const sequences = () => dataRows().map((row) => row.cells[0].textContent);
const summary = () =>
  screen.getByText(
    (_, element) => element?.tagName === 'P' && element.textContent?.startsWith('รถ '),
  );

it('numbers rows, groups them by team and sorts plates inside each team', async () => {
  render(<Harness initial={dayData()} owner="daily-ui-one" />);
  await screen.findByRole('table');
  expect(screen.getByRole('columnheader', { name: 'ลำดับ' })).toBeInTheDocument();
  // ทีมก first, then ทีมข with numeric plate order, and the unteamed truck last.
  expect(plates()).toEqual(['80-0001', '80-0002', '80-0010', '80-0003']);
  expect(sequences()).toEqual(['1', '2', '3', '4']);
});

it('filters by team, renumbers the sequence and totals only the filtered rows', async () => {
  render(<Harness initial={dayData()} owner="daily-ui-two" />);
  await screen.findByRole('table');
  expect(screen.getByLabelText('กรองทีมรายวัน')).toHaveValue('');
  expect(screen.getByRole('option', { name: 'ทุกทีม' })).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('กรองทีมรายวัน'), { target: { value: 'tb' } });
  expect(plates()).toEqual(['80-0002', '80-0010']);
  expect(sequences()).toEqual(['1', '2']);
  // ทีมข holds 1 + 2 trips (18 m³); the whole day keeps 7 trips (42 m³) next to it.
  expect(summary().textContent).toContain('เที่ยวบันทึก 3');
  expect(summary().textContent).toContain('ทั้งวัน: รถ 4 คัน · เที่ยวบันทึก 7');
  expect(summary().textContent).toContain('18 m³');
  fireEvent.change(screen.getByLabelText('กรองทีมรายวัน'), { target: { value: '' } });
  expect(plates()).toEqual(['80-0001', '80-0002', '80-0010', '80-0003']);
  expect(summary().textContent).not.toContain('ทั้งวัน');
});
