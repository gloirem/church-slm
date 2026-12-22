import { rgbToHex, rgbToHsl } from "./model";

/**
 * The main colours of a logo, most used first. White, black and grey
 * (backgrounds, outlines) are left out. Runs in the browser on a small copy
 * of the picture.
 */
export async function colorsFromImage(src: string): Promise<string[]> {
  const image = new Image();
  image.decoding = "async";
  image.src = src;
  await image.decode();
  const size = 96;
  const scale = Math.min(1, size / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return [];
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  const buckets = new Map<string, { r: number; g: number; b: number; n: number }>();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
    const [, s, l] = rgbToHsl(r, g, b);
    if (l > 0.9 || l < 0.07 || s < 0.15) continue;
    const key = `${r >> 5},${g >> 5},${b >> 5}`;
    const bucket = buckets.get(key) ?? { r: 0, g: 0, b: 0, n: 0 };
    bucket.r += r; bucket.g += g; bucket.b += b; bucket.n += 1;
    buckets.set(key, bucket);
  }
  // Neighbouring buckets of nearly the same colour become one.
  const groups: { r: number; g: number; b: number; n: number }[] = [];
  for (const bucket of [...buckets.values()].sort((a, b) => b.n - a.n)) {
    const color = { r: bucket.r / bucket.n, g: bucket.g / bucket.n, b: bucket.b / bucket.n };
    const near = groups.find((group) => Math.hypot(group.r / group.n - color.r, group.g / group.n - color.g, group.b / group.n - color.b) < 48);
    if (near) {
      near.r += bucket.r; near.g += bucket.g; near.b += bucket.b; near.n += bucket.n;
    } else groups.push({ ...bucket });
  }
  return groups
    .filter((group) => group.n >= 4)
    .sort((a, b) => b.n - a.n)
    .slice(0, 8)
    .map((group) => rgbToHex(group.r / group.n, group.g / group.n, group.b / group.n));
}
