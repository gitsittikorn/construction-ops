import { render, screen } from '@testing-library/react';
import CustomerContact from '../CustomerContact';
import { validateProject } from '../domain';
import { validateCloudRecord } from '../cloudValidation';
import { recordTrip, findSession, truckCards } from '../quickRecord';
import { teamColors, teamPalette } from '../teamColors';
import { emptyData, type Data, type Master, type Project } from '../models';

const stamp = { createdAt: 'x', updatedAt: 'x' };
const project: Project = {
  ...stamp,
  id: 'p',
  name: 'p',
  customer: 'c',
  location: '',
  startDate: '',
  endDate: '',
  status: 'active',
  description: '',
};
const master = (id: string, kind: Master['kind'], extra: Partial<Master> = {}): Master => ({
  ...stamp,
  id,
  kind,
  name: id,
  detail: '',
  capacity: 6,
  active: true,
  ...extra,
});

it('accepts two phones and a LINE ID, rejects bad values and shows callable links', () => {
  const full = {
    ...project,
    customerPhone: '000-000-0001',
    customerPhone2: '+66 000 0002',
    customerLine: 'my.line',
  };
  expect(() => validateProject(full)).not.toThrow();
  expect(() => validateProject({ ...project, customerPhone: 'abc' })).toThrow('เบอร์โทรลูกค้า');
  expect(() => validateProject({ ...project, customerLine: 'x'.repeat(101) })).toThrow('LINE');
  const record = {
    schemaVersion: 1 as const,
    id: 'p',
    revision: 1,
    operationId: 'o',
    createdAt: 'x',
    updatedAt: 'x',
    deletedAt: null,
    payload: full,
  };
  expect(() => validateCloudRecord('projects', record)).not.toThrow();
  expect(() =>
    validateCloudRecord('projects', { ...record, payload: { ...full, customerPhone: 1 } }),
  ).toThrow('ติดต่อลูกค้า');
  render(<CustomerContact project={full} />);
  expect(screen.getByRole('link', { name: 'โทร 000-000-0001' })).toHaveAttribute(
    'href',
    'tel:0000000001',
  );
  expect(screen.getByText('LINE: my.line')).toBeInTheDocument();
});

it('filters trucks by team together with whether they already have a trip', () => {
  let data: Data = {
    ...emptyData,
    projects: [project],
    masters: [
      master('a', 'tag'),
      master('t1', 'truck', { tagIds: ['a'] }),
      master('t2', 'truck', { tagIds: ['a'] }),
      master('t3', 'truck'),
    ],
  };
  data = recordTrip(
    data,
    {
      projectId: 'p',
      date: '2026-11-02',
      truckId: 't1',
      tripId: 'one',
      driverId: '',
      sourceId: '',
      soilType: '',
    },
    'owner',
  );
  const session = findSession(data, 'p', '2026-11-02');
  const ids = (team: string, trips: '' | 'with' | 'without') =>
    truckCards(data, session, '', team, trips).map((card) => card.truck.id);
  expect(ids('a', '')).toEqual(['t1', 't2']);
  expect(ids('a', 'with')).toEqual(['t1']);
  expect(ids('a', 'without')).toEqual(['t2']);
  expect(ids('', 'without')).toEqual(['t2', 't3']);
});

it('gives each team its own colour and does not repaint when a team is added', () => {
  const teams = Array.from({ length: 14 }, (_, index) =>
    master(`team${index}`, 'tag', { createdAt: `2026-01-${String(index + 1).padStart(2, '0')}` }),
  );
  const before = teamColors(teams);
  expect(new Set([...before.values()].map(([background]) => background)).size).toBe(14);
  const after = teamColors([...teams, master('new', 'tag', { createdAt: '2026-02-01' })]);
  for (const team of teams) expect(after.get(team.id)).toEqual(before.get(team.id));
  expect(teamPalette.length).toBeGreaterThanOrEqual(14);
});
