const LONGEST_SIDE = 1600;
/** In base64. The proxy in front of the shop takes requests up to 1 MB. */
const MOST_CHARACTERS = 950_000;

/** Makes a photo small enough to send. Returns base64. */
export async function shrinkPhoto(file: File): Promise<string> {
  const photo = await createImageBitmap(file);
  const scale = Math.min(1, LONGEST_SIDE / Math.max(photo.width, photo.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(photo.width * scale);
  canvas.height = Math.round(photo.height * scale);
  canvas.getContext("2d")!.drawImage(photo, 0, 0, canvas.width, canvas.height);
  photo.close();
  for (const quality of [0.85, 0.7, 0.5, 0.3]) {
    let url = canvas.toDataURL("image/webp", quality);
    // Safari cannot write WebP and gives a PNG instead.
    if (!url.startsWith("data:image/webp")) url = canvas.toDataURL("image/jpeg", quality);
    const data = url.slice(url.indexOf(",") + 1);
    if (data.length <= MOST_CHARACTERS) return data;
  }
  throw new Error("This photo is too big");
}
