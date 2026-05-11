export type OutputFormat = "image/jpeg" | "image/png" | "image/webp";

export function canvasToBlob(
  canvas: HTMLCanvasElement,
  mime: OutputFormat,
  quality: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error("Could not encode image"));
      },
      mime,
      mime === "image/png" ? undefined : quality
    );
  });
}

/** Fit dimensions inside maxW x maxH while keeping aspect ratio. Use 0 for no cap on that axis. */
export function fitInside(
  w: number,
  h: number,
  maxW: number,
  maxH: number,
  allowUpscale = false
): { width: number; height: number } {
  if (w <= 0 || h <= 0) return { width: 1, height: 1 };
  let tw = w;
  let th = h;
  const capW = maxW > 0 ? maxW : Infinity;
  const capH = maxH > 0 ? maxH : Infinity;
  const rRaw = Math.min(capW / tw, capH / th);
  if (!Number.isFinite(rRaw) || rRaw <= 0) {
    return { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) };
  }
  const r = allowUpscale ? rRaw : Math.min(rRaw, 1);
  if (r !== 1) {
    tw = Math.max(1, Math.round(tw * r));
    th = Math.max(1, Math.round(th * r));
  }
  return { width: tw, height: th };
}

export function extensionForMime(mime: OutputFormat): string {
  switch (mime) {
    case "image/jpeg":
      return "jpg";
    case "image/webp":
      return "webp";
    default:
      return "png";
  }
}
