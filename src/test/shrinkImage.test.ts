import { File as NodeFile } from 'node:buffer';
import { maximumPhotoBytes, shrinkImage } from '../shrinkImage';

const file = (size: number, name = 'big.png') =>
  new NodeFile(['x'.repeat(size)], name, { type: 'image/png' }) as unknown as File;
const draw = vi.fn();
function stubCanvas(sizes: number[]) {
  const canvases: { width: number; height: number }[] = [];
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    fillRect: vi.fn(),
    drawImage: draw,
  } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (
    this: HTMLCanvasElement,
    done,
  ) {
    canvases.push({ width: this.width, height: this.height });
    done(new NodeFile(['y'.repeat(sizes.shift()!)], 'x') as unknown as Blob);
  });
  return canvases;
}
beforeEach(() => {
  vi.stubGlobal('File', NodeFile);
  vi.stubGlobal(
    'createImageBitmap',
    vi.fn(async () => ({ width: 4000, height: 3000, close: vi.fn() })),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('reduces a large photo to a 1600 px JPEG', async () => {
  const canvases = stubCanvas([200_000]);
  const result = await shrinkImage(file(2_000_000));
  expect(canvases).toEqual([{ width: 1600, height: 1200 }]);
  expect(result).toMatchObject({ name: 'big.jpg', type: 'image/jpeg', size: 200_000 });
});

it('tries a smaller size until the photo fits the database limit', async () => {
  const canvases = stubCanvas([maximumPhotoBytes + 1, 100_000]);
  expect((await shrinkImage(file(3_000_000))).size).toBe(100_000);
  expect(canvases.map((c) => c.width)).toEqual([1600, 1280]);
});

it('keeps the original when it is small, unreadable or cannot be processed', async () => {
  const small = file(1000);
  expect(await shrinkImage(small)).toBe(small);
  const large = file(1_000_000);
  vi.mocked(createImageBitmap).mockRejectedValueOnce(Error('not an image'));
  expect(await shrinkImage(large)).toBe(large);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  expect(await shrinkImage(large)).toBe(large);
});
