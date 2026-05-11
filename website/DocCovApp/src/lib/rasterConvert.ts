import { canvasToBlob, extensionForMime, fitInside, type OutputFormat } from "./canvasExport";

export type RasterResult = { blob: Blob; filename: string };

export async function bitmapToOutput(
  bitmap: ImageBitmap,
  options: {
    outputMime: OutputFormat;
    quality: number;
    maxWidth: number;
    maxHeight: number;
    allowUpscale: boolean;
    baseName: string;
  }
): Promise<RasterResult> {
  const { width, height } = fitInside(
    bitmap.width,
    bitmap.height,
    options.maxWidth || 0,
    options.maxHeight || 0,
    options.allowUpscale
  );
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unsupported");
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await canvasToBlob(canvas, options.outputMime, options.quality);
  const ext = extensionForMime(options.outputMime);
  return { blob, filename: `${options.baseName}.${ext}` };
}

export async function fileToImageBitmap(file: File): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file);
  } catch {
    throw new Error(
      `This browser cannot decode "${file.name}". Try a different format or browser.`
    );
  }
}
