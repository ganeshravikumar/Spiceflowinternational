import * as pdfjsLib from "pdfjs-dist";
import pdfWorker from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { canvasToBlob, fitInside, type OutputFormat } from "./canvasExport";

let workerConfigured = false;

function ensurePdfWorker() {
  if (workerConfigured) return;
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker;
  workerConfigured = true;
}

export type PdfPageResult = { blob: Blob; pageIndex: number; filename: string };

export async function pdfFileToImages(
  file: File,
  options: {
    outputMime: OutputFormat;
    quality: number;
    maxWidth: number;
    maxHeight: number;
    allowUpscale: boolean;
    pageFrom: number;
    pageTo: number;
    baseName: string;
  }
): Promise<PdfPageResult[]> {
  ensurePdfWorker();
  const data = new Uint8Array(await file.arrayBuffer());
  const doc = await pdfjsLib.getDocument({ data }).promise;
  const total = doc.numPages;
  const from = Math.max(1, Math.min(options.pageFrom, total));
  const to = Math.max(from, Math.min(options.pageTo, total));
  const results: PdfPageResult[] = [];

  for (let p = from; p <= to; p++) {
    const page = await doc.getPage(p);
    const vp1 = page.getViewport({ scale: 1 });
    const { width, height } = fitInside(
      vp1.width,
      vp1.height,
      options.maxWidth || 0,
      options.maxHeight || 0,
      options.allowUpscale
    );
    const scale = Math.min(width / vp1.width, height / vp1.height);
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement("canvas");
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas unsupported");

    await page.render({ canvasContext: ctx, viewport }).promise;
    const blob = await canvasToBlob(canvas, options.outputMime, options.quality);
    const ext =
      options.outputMime === "image/jpeg"
        ? "jpg"
        : options.outputMime === "image/webp"
          ? "webp"
          : "png";
    results.push({
      blob,
      pageIndex: p,
      filename: `${options.baseName}-page-${p}.${ext}`,
    });
  }

  return results;
}
