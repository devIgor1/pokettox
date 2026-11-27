// Browser only. Shrinks a photo before upload: phone photos are 3–5 MB, WhatsApp recompresses
// images anyway, and storage is paid by size. Videos and anything that fails are left untouched.

export const PHOTO_MAX_SIDE = 1600; // px, longest side
const QUALITY = 0.82;

/** Size after fitting the longest side into `max`, keeping the proportions. Never enlarges. */
export function fitSize(width: number, height: number, max = PHOTO_MAX_SIDE) {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Returns a smaller JPEG of the photo, or the original file when reducing is not possible or not worth it. */
export async function reducePhoto(file: File): Promise<File> {
  if (!file.type.startsWith("image/")) return file;
  let bitmap: ImageBitmap | null = null;
  try {
    // from-image: respects the phone's rotation (EXIF), which the canvas would otherwise drop.
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const { width, height } = fitSize(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = width; canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) return file;
    context.fillStyle = "#fff"; // JPEG has no transparency
    context.fillRect(0, 0, width, height);
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", QUALITY));
    if (!blob || blob.size >= file.size) return file; // already small
    return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch { return file; }
  finally { bitmap?.close(); }
}
