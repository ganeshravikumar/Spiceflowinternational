import JSZip from "jszip";
import { extensionForMime, type OutputFormat } from "./canvasExport";
import { pdfFileToImages } from "./pdfToImages";
import { bitmapToOutput, fileToImageBitmap } from "./rasterConvert";
import { decodeTiff } from "./tiffDecode";

export type JobSettings = {
  outputMime: OutputFormat;
  quality: number;
  maxWidth: number;
  maxHeight: number;
  allowUpscale: boolean;
  pdfPageFrom: number;
  pdfPageTo: number;
};

export type OutputFile = { blob: Blob; filename: string; sourceLabel: string };
export type JobError = { file: string; message: string };

function baseName(file: File): string {
  const n = file.name;
  const dot = n.lastIndexOf(".");
  return dot > 0 ? n.slice(0, dot) : n;
}

const PDF_EXT = /\.pdf$/i;
const TIFF_EXT = /\.(tif|tiff)$/i;
const IMAGE_EXT = /\.(png|jpe?g|jpg|gif|webp|bmp|avif)$/i;

async function convertOne(file: File, settings: JobSettings): Promise<OutputFile[]> {
  const name = file.name;
  const bn = baseName(file);
  const chunk: OutputFile[] = [];

  if (PDF_EXT.test(name)) {
    const pages = await pdfFileToImages(file, {
      outputMime: settings.outputMime,
      quality: settings.quality,
      maxWidth: settings.maxWidth,
      maxHeight: settings.maxHeight,
      allowUpscale: settings.allowUpscale,
      pageFrom: settings.pdfPageFrom,
      pageTo: settings.pdfPageTo,
      baseName: bn,
    });
    for (const p of pages) {
      chunk.push({
        blob: p.blob,
        filename: p.filename,
        sourceLabel: `${name} (page ${p.pageIndex})`,
      });
    }
    return chunk;
  }

  if (TIFF_EXT.test(name)) {
    const buf = await file.arrayBuffer();
    const frames = decodeTiff(buf);
    let i = 0;
    for (const frame of frames) {
      i++;
      const canvas = document.createElement("canvas");
      canvas.width = frame.width;
      canvas.height = frame.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas unsupported");
      ctx.putImageData(frame.imageData, 0, 0);

      const bitmap = await createImageBitmap(canvas);
      const r = await bitmapToOutput(bitmap, {
        outputMime: settings.outputMime,
        quality: settings.quality,
        maxWidth: settings.maxWidth,
        maxHeight: settings.maxHeight,
        allowUpscale: settings.allowUpscale,
        baseName: frames.length > 1 ? `${bn}-page-${i}` : bn,
      });
      chunk.push({
        blob: r.blob,
        filename: r.filename,
        sourceLabel: frames.length > 1 ? `${name} (page ${i})` : name,
      });
    }
    return chunk;
  }

  if (IMAGE_EXT.test(name)) {
    const bmp = await fileToImageBitmap(file);
    const r = await bitmapToOutput(bmp, {
      outputMime: settings.outputMime,
      quality: settings.quality,
      maxWidth: settings.maxWidth,
      maxHeight: settings.maxHeight,
      allowUpscale: settings.allowUpscale,
      baseName: bn,
    });
    chunk.push({ blob: r.blob, filename: r.filename, sourceLabel: name });
    return chunk;
  }

  throw new Error(
    `Unsupported type. Use PDF, TIFF, or PNG / JPEG / GIF / WebP / BMP.`
  );
}

export async function runConversion(
  files: File[],
  settings: JobSettings
): Promise<{ outputs: OutputFile[]; errors: JobError[] }> {
  const outputs: OutputFile[] = [];
  const errors: JobError[] = [];

  for (const file of files) {
    try {
      const part = await convertOne(file, settings);
      outputs.push(...part);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      errors.push({ file: file.name, message });
    }
  }

  return { outputs, errors };
}

export async function zipOutputs(files: OutputFile[]): Promise<Blob> {
  const zip = new JSZip();
  const used = new Map<string, number>();
  for (const f of files) {
    let name = f.filename;
    const c = used.get(name) ?? 0;
    used.set(name, c + 1);
    if (c > 0) {
      const dot = name.lastIndexOf(".");
      const base = dot > 0 ? name.slice(0, dot) : name;
      const ext = dot > 0 ? name.slice(dot) : "";
      name = `${base}-${c}${ext}`;
    }
    zip.file(name, f.blob);
  }
  return zip.generateAsync({ type: "blob", compression: "DEFLATE" });
}

export { extensionForMime, type OutputFormat };
