import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { emptyData } from '../models';
import { persistData } from '../storage';
import { firestoreTransport } from '../cloudFirestore';
import { fixture } from './syncFixtures';
import type { DriveAutoSyncOutcome } from '../driveAutoSync';

const autoMock = vi.hoisted(() => ({
  deferred: null as null | {
    resolve: (value: DriveAutoSyncOutcome) => void;
    reject: (error: Error) => void;
  },
  owners: [] as string[],
}));
vi.mock('../cloudFirestore', () => ({
  firestoreTransport: {
    authorize: vi.fn().mockResolvedValue(undefined),
    pull: vi.fn().mockResolvedValue({ records: [], cursors: {} }),
    push: vi.fn(
      async (_owner: string, _collection: string, entry: { desired: unknown }) => entry.desired,
    ),
    read: vi.fn().mockResolvedValue(null),
    watch: vi.fn(() => vi.fn()),
  },
}));
vi.mock('../firebase', () => ({
  configured: true,
  observeAuth: (callback: (user: { uid: string } | null) => void) => {
    queueMicrotask(() => callback({ uid: 'test-owner' }));
    return () => {};
  },
  login: vi.fn(),
  logout: vi.fn(),
  getSessionIdentity: () => ({ uid: 'test-owner', email: 'test@company.com' }),
  resolveDriveFolders: vi.fn(),
  saveDocumentMetadata: vi.fn(),
}));
vi.mock('../driveAutoSync', () => ({
  autoSyncDriveOnLogin: (owner: string) =>
    new Promise<DriveAutoSyncOutcome>((resolve, reject) => {
      autoMock.owners.push(owner);
      autoMock.deferred = { resolve, reject };
    }),
}));

const success = (uploaded: number): DriveAutoSyncOutcome => ({
  status: 'success',
  connected: true,
  uploaded,
  failed: 0,
  pending: 0,
  message: `ซิงก์สำเร็จ · อัปโหลด ${uploaded} ไฟล์ขึ้น Google Drive แล้ว`,
});
const failure: DriveAutoSyncOutcome = {
  status: 'failure',
  connected: false,
  uploaded: 0,
  failed: 0,
  pending: 2,
  message: 'เชื่อมต่อ Google Drive ไม่สำเร็จ: ยังไม่อนุญาตสิทธิ์',
};

beforeEach(async () => {
  autoMock.deferred = null;
  autoMock.owners = [];
  await persistData('test-owner', fixture() ?? emptyData);
});

it('runs the silent Drive sync once after login and reports success in a modal', async () => {
  render(<App />);
  await screen.findByText('Site', { exact: true });
  await waitFor(() => expect(autoMock.owners).toEqual(['test-owner']));
  expect(
    screen.getByRole('dialog', { name: 'กำลังซิงก์ Google Drive อัตโนมัติ' }),
  ).toBeInTheDocument();
  autoMock.deferred!.resolve(success(3));
  const done = await screen.findByRole('dialog', { name: 'ซิงก์ Google Drive สำเร็จ' });
  expect(done).toHaveTextContent('อัปโหลด 3 ไฟล์');
  await userEvent.click(screen.getByRole('button', { name: 'รับทราบ' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('reports a failed sync as an alert and keeps the pending-file warning', async () => {
  render(<App />);
  await screen.findByText('Site', { exact: true });
  await waitFor(() => expect(autoMock.deferred).not.toBeNull());
  autoMock.deferred!.resolve(failure);
  const dialog = await screen.findByRole('dialog', { name: 'ซิงก์ Google Drive ไม่สำเร็จ' });
  expect(screen.getByRole('alert')).toHaveTextContent('เชื่อมต่อ Google Drive ไม่สำเร็จ');
  expect(dialog).toHaveTextContent('มีไฟล์ 2 ไฟล์รอส่งอยู่ในเครื่อง');
  await userEvent.click(screen.getByRole('button', { name: 'รับทราบ' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it('lets the user hide the running state and still shows the result when it finishes', async () => {
  const user = userEvent.setup();
  render(<App />);
  await screen.findByText('Site', { exact: true });
  await screen.findByRole('dialog', { name: 'กำลังซิงก์ Google Drive อัตโนมัติ' });
  await user.click(screen.getByRole('button', { name: 'ซ่อนระหว่างซิงก์' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  autoMock.deferred!.resolve(success(1));
  expect(await screen.findByRole('dialog', { name: 'ซิงก์ Google Drive สำเร็จ' })).toBeVisible();
});

it('does not repeat the automatic sync for the same login while the app stays open', async () => {
  render(<App />);
  await screen.findByText('Site', { exact: true });
  await waitFor(() => expect(autoMock.owners).toEqual(['test-owner']));
  autoMock.deferred!.resolve(success(0));
  await screen.findByRole('dialog', { name: 'ซิงก์ Google Drive สำเร็จ' });
  await userEvent.click(screen.getByRole('button', { name: 'รับทราบ' }));
  await waitFor(() => expect(screen.getByText('Site', { exact: true })).toBeVisible());
  expect(autoMock.owners).toEqual(['test-owner']);
});
