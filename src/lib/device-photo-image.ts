// Runs in the browser. Tidies a photo of a phone so every model's picture
// looks alike: the plain background around the phone is cleared, the empty
// edges are cut off so the phone fills the picture, and it is shrunk to a
// sensible size. Works best on a phone photographed from the front against a
// plain white or single-colour background.

const WORK_EDGE = 1000; // px, long side while working
const OUT_EDGE = 800; // px, long side of the saved picture

export type TidiedPhoto = { file: File; previewUrl: string; cleared: boolean };

/** Colour distance (0–441) between two pixels. */
function distance(d: Uint8ClampedArray, i: number, r: number, g: number, b: number) {
  const dr = d[i] - r, dg = d[i + 1] - g, db = d[i + 2] - b;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

/** The background colour: the average of small patches in the four corners. */
function cornerColour(d: Uint8ClampedArray, w: number, h: number) {
  const patch = Math.max(2, Math.round(Math.min(w, h) * 0.02));
  let r = 0, g = 0, b = 0, a = 0, n = 0;
  for (const [cx, cy] of [[0, 0], [w - patch, 0], [0, h - patch], [w - patch, h - patch]]) {
    for (let y = cy; y < cy + patch; y++) {
      for (let x = cx; x < cx + patch; x++) {
        const i = (y * w + x) * 4;
        r += d[i]; g += d[i + 1]; b += d[i + 2]; a += d[i + 3]; n++;
      }
    }
  }
  return { r: r / n, g: g / n, b: b / n, a: a / n };
}

/**
 * Clears every background-coloured pixel that can be reached from the edge
 * of the picture, so a white phone on a white table keeps its own white
 * frame as long as there is an outline between them.
 */
function clearBackground(img: ImageData, bg: { r: number; g: number; b: number }, tolerance: number) {
  const { data: d, width: w, height: h } = img;
  const seen = new Uint8Array(w * h);
  const stack: number[] = [];
  const push = (p: number) => {
    if (seen[p]) return;
    seen[p] = 1;
    if (distance(d, p * 4, bg.r, bg.g, bg.b) <= tolerance) stack.push(p);
  };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (stack.length) {
    const p = stack.pop()!;
    d[p * 4 + 3] = 0;
    const x = p % w, y = (p - x) / w;
    if (x > 0) push(p - 1);
    if (x < w - 1) push(p + 1);
    if (y > 0) push(p - w);
    if (y < h - 1) push(p + w);
  }
  // Soften the outline: a kept pixel next to a cleared one, and still close
  // to the background colour, becomes partly see-through.
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const p = y * w + x;
      if (d[p * 4 + 3] === 0) continue;
      if (d[(p - 1) * 4 + 3] && d[(p + 1) * 4 + 3] && d[(p - w) * 4 + 3] && d[(p + w) * 4 + 3]) continue;
      const near = distance(d, p * 4, bg.r, bg.g, bg.b);
      if (near < tolerance * 2) d[p * 4 + 3] = Math.round((255 * near) / (tolerance * 2));
    }
  }
}

/** The smallest box holding everything that isn't background. */
function contentBox(img: ImageData, bg: { r: number; g: number; b: number }, transparent: boolean, tolerance: number) {
  const { data: d, width: w, height: h } = img;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const keep = transparent ? d[i + 3] > 24 : distance(d, i, bg.r, bg.g, bg.b) > tolerance;
      if (keep) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return { x: 0, y: 0, w, h };
  const pad = Math.round(Math.max(x1 - x0, y1 - y0) * 0.02);
  const x = Math.max(0, x0 - pad), y = Math.max(0, y0 - pad);
  return { x, y, w: Math.min(w, x1 + pad + 1) - x, h: Math.min(h, y1 + pad + 1) - y };
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality?: number) {
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
}

export async function tidyDevicePhoto(source: File, { clear }: { clear: boolean }): Promise<TidiedPhoto> {
  const bitmap = await createImageBitmap(source);
  const scale = Math.min(1, WORK_EDGE / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const work = document.createElement("canvas");
  work.width = w;
  work.height = h;
  const ctx = work.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("This browser can't edit pictures.");
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();

  const img = ctx.getImageData(0, 0, w, h);
  const bg = cornerColour(img.data, w, h);
  const alreadyClear = bg.a < 16;
  const tolerance = 38;
  let cleared = alreadyClear;
  if (clear && !alreadyClear) {
    clearBackground(img, bg, tolerance);
    ctx.putImageData(img, 0, 0);
    cleared = true;
  }
  const box = contentBox(img, bg, cleared, tolerance);

  const outScale = Math.min(1, OUT_EDGE / Math.max(box.w, box.h));
  const out = document.createElement("canvas");
  out.width = Math.max(1, Math.round(box.w * outScale));
  out.height = Math.max(1, Math.round(box.h * outScale));
  const octx = out.getContext("2d");
  if (!octx) throw new Error("This browser can't edit pictures.");
  octx.imageSmoothingQuality = "high";
  octx.drawImage(work, box.x, box.y, box.w, box.h, 0, 0, out.width, out.height);

  // WebP keeps the cleared background and stays small; a browser that can't
  // write WebP hands back PNG instead.
  let blob = await toBlob(out, "image/webp", 0.9);
  if (!blob || blob.type !== "image/webp") blob = await toBlob(out, "image/png");
  if (!blob) throw new Error("Couldn't prepare that picture.");
  const ext = blob.type === "image/webp" ? "webp" : "png";
  const file = new File([blob], `device.${ext}`, { type: blob.type, lastModified: Date.now() });
  return { file, previewUrl: URL.createObjectURL(blob), cleared };
}
