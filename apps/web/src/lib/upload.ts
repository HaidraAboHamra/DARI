import type { MediaUpload } from '@dari/contracts';

const MAX_SIDE = 1600;
const SMALL_ENOUGH = 600_000;

/** A phone's photo weighs several megabytes: too much for the limit, and for the sender's data. */
async function shrink(file: File): Promise<File> {
  if (file.size <= SMALL_ENOUGH) return file;
  try {
    const picture = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const k = Math.min(1, MAX_SIDE / Math.max(picture.width, picture.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(picture.width * k);
    canvas.height = Math.round(picture.height * k);
    canvas.getContext('2d')!.drawImage(picture, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.82));
    return blob && blob.size < file.size ? new File([blob], 'photo.jpg', { type: 'image/jpeg' }) : file;
  } catch {
    return file;
  }
}

/** Sends one picture and returns its address. */
export async function uploadImage(file: File): Promise<string> {
  const body = new FormData();
  body.set('file', await shrink(file));
  const res = await fetch('/api/upload', { method: 'POST', body });
  const data = (await res.json().catch(() => null)) as (MediaUpload & { error?: { message: string } }) | null;
  if (!res.ok || !data) throw new Error(data?.error?.message ?? 'تعذر رفع الصورة');
  return data.url;
}
