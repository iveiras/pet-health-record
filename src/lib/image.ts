/**
 * Pet photo processing in the browser: centre square crop, 512 px, WebP (JPEG if the
 * browser cannot encode WebP), base64 under the schema limit (see `Photo` in schema.ts).
 */
export const PHOTO_SIZE = 512;
export const PHOTO_MAX_BASE64 = 400_000;

export type ProcessedPhoto = { mime: 'image/webp' | 'image/jpeg'; data: string; size: number };

export class PhotoError extends Error {}

export async function processPhoto(file: Blob): Promise<ProcessedPhoto> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new PhotoError('photo.unsupported');
  }
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = PHOTO_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new PhotoError('photo.unsupported');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, PHOTO_SIZE, PHOTO_SIZE);
  bitmap.close();

  for (const quality of [0.8, 0.7, 0.6, 0.5]) {
    let blob = await toBlob(canvas, 'image/webp', quality);
    if (blob.type !== 'image/webp') blob = await toBlob(canvas, 'image/jpeg', quality);
    const data = await toBase64(blob);
    if (data.length <= PHOTO_MAX_BASE64) return { mime: blob.type as ProcessedPhoto['mime'], data, size: PHOTO_SIZE };
  }
  throw new PhotoError('photo.tooLarge');
}

const toBlob = (canvas: HTMLCanvasElement, type: string, quality: number) =>
  new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new PhotoError('photo.unsupported'))), type, quality));

async function toBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
