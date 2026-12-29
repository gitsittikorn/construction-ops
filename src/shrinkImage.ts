// A database document holds at most 1 MiB, so photos are reduced before they are saved.
export const maximumPhotoBytes = 900_000;
const keepBelow = 300_000;
const attempts = [
  { edge: 1600, quality: 0.75 },
  { edge: 1280, quality: 0.7 },
  { edge: 960, quality: 0.65 },
];

/** Returns a smaller JPEG, or the original file when it is already small or cannot be decoded. */
export async function shrinkImage<T extends Blob>(file: T): Promise<T | File> {
  if (file.size <= keepBelow || typeof createImageBitmap !== 'function') return file;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    return file;
  }
  try {
    for (const { edge, quality } of attempts) {
      const scale = Math.min(1, edge / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext('2d');
      if (!context) return file;
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', quality),
      );
      if (!blob) return file;
      if (blob.size <= maximumPhotoBytes) {
        if (blob.size >= file.size) return file;
        const original = (file as Blob & { name?: string }).name ?? 'photo';
        const name = `${original.replace(/\.[^.]*$/, '')}.jpg`;
        return new File([blob], name, { type: 'image/jpeg' });
      }
    }
    return file;
  } finally {
    bitmap.close();
  }
}
