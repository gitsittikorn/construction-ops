import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import CameraCapture from '../CameraCapture';

const stop = vi.fn();
const stream = { getTracks: () => [{ stop }] } as unknown as MediaStream;
const getUserMedia = vi.fn();

beforeEach(() => {
  stop.mockReset();
  getUserMedia.mockReset().mockResolvedValue(stream);
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  vi.spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get').mockReturnValue(1280);
  vi.spyOn(HTMLVideoElement.prototype, 'videoHeight', 'get').mockReturnValue(720);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage: vi.fn(),
  } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) =>
    done(new Blob(['photo'], { type: 'image/jpeg' })),
  );
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const open = () => fireEvent.click(screen.getByRole('button', { name: 'เปิดกล้องถ่ายภาพ' }));
async function ready() {
  await waitFor(() => expect(HTMLMediaElement.prototype.play).toHaveBeenCalled());
  fireEvent.playing(document.querySelector('video')!);
}

it('opens the requested camera, returns one JPEG and releases the camera', async () => {
  const capture = vi.fn();
  render(<CameraCapture facing="user" onCapture={capture} />);
  open();
  await ready();
  expect(getUserMedia.mock.calls[0][0].video.facingMode).toBe('user');
  fireEvent.click(screen.getByRole('button', { name: 'ถ่ายรูป' }));
  expect(capture).toHaveBeenCalledOnce();
  expect(capture.mock.calls[0][0]).toMatchObject({ type: 'image/jpeg' });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(stop).toHaveBeenCalled();
});

it('switches between the front and back camera', async () => {
  render(<CameraCapture onCapture={vi.fn()} />);
  open();
  await ready();
  fireEvent.click(screen.getByRole('button', { name: 'สลับกล้องหน้า/หลัง' }));
  await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(2));
  expect(getUserMedia.mock.calls[1][0].video.facingMode).toBe('user');
  expect(stop).toHaveBeenCalled();
});

it.each([
  ['NotAllowedError', 'ไม่ได้รับอนุญาต'],
  ['NotFoundError', 'ไม่พบกล้อง'],
  ['NotReadableError', 'โปรแกรมอื่น'],
])('explains %s and does not allow shooting', async (name, message) => {
  getUserMedia.mockRejectedValue(new DOMException('failed', name));
  const capture = vi.fn();
  render(<CameraCapture onCapture={capture} />);
  open();
  expect(await screen.findByRole('alert')).toHaveTextContent(message);
  expect(screen.getByRole('button', { name: 'ถ่ายรูป' })).toBeDisabled();
  expect(capture).not.toHaveBeenCalled();
});

it('reports a browser without camera support', async () => {
  vi.stubGlobal('navigator', {});
  render(<CameraCapture onCapture={vi.fn()} />);
  open();
  expect(await screen.findByRole('alert')).toHaveTextContent('เลือกรูปจากเครื่อง');
});

it('releases a camera that is granted after the dialog was closed', async () => {
  let grant: (value: MediaStream) => void = () => {};
  getUserMedia.mockReturnValue(new Promise<MediaStream>((resolve) => (grant = resolve)));
  render(<CameraCapture onCapture={vi.fn()} />);
  open();
  await waitFor(() => expect(getUserMedia).toHaveBeenCalled());
  fireEvent.click(screen.getByRole('button', { name: 'ปิดกล้อง' }));
  grant(stream);
  await waitFor(() => expect(stop).toHaveBeenCalled());
});

it('opens the device only once under React Strict Mode', async () => {
  render(
    <StrictMode>
      <CameraCapture onCapture={vi.fn()} />
    </StrictMode>,
  );
  open();
  await ready();
  expect(getUserMedia).toHaveBeenCalledOnce();
});

it('stops offering to shoot when the camera ends unexpectedly', async () => {
  const track: { stop: () => void; onended?: () => void } = { stop };
  getUserMedia.mockResolvedValue({ getTracks: () => [track] });
  render(<CameraCapture onCapture={vi.fn()} />);
  open();
  await ready();
  act(() => track.onended!());
  expect(screen.getByRole('alert')).toHaveTextContent('กล้องหยุดทำงาน');
  expect(screen.getByRole('button', { name: 'ถ่ายรูป' })).toBeDisabled();
});
