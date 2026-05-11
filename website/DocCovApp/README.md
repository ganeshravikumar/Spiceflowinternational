# DocCov (source)

Browser-based converter: PDF pages and common images to JPEG / WebP / PNG, with resize and quality controls. Processing runs locally in your browser (suitable for static hosting).

Source lives in **`DocCovApp/`**. Production static files are written to **`../DocCov/`** (next to `index.html`) when you run `npm run build`, so static hosts and Cloudflare Workers can serve **`/DocCov/`** without extra copy steps.

## Requirements

- [Node.js](https://nodejs.org/) 18+ (includes `npm`)

## Setup

```bash
cd website/DocCovApp
npm install
npm run dev
```

Open the URL shown in the terminal. With the default config, the app is served under **`/DocCov/`** (for example `http://localhost:5173/DocCov/`).

## Production build

```bash
cd website/DocCovApp
npm run build
```

This refreshes **`website/DocCov/`** (`index.html` plus `assets/`). Commit that folder when you deploy from the repo so production never serves the dev `index.html` (the one that points at `/src/main.tsx`).

To use a different URL path, change `base` in `vite.config.ts` and `build.outDir` if you rename the output folder, then rebuild.

On your main site, add a normal link, for example: `<a href="/DocCov/">DocCov</a>`.

## Supported inputs

- PDF (pages rendered to raster images)
- TIFF / TIF (including multi-page)
- PNG, JPEG, GIF, WebP, BMP, AVIF (if the browser can decode them)

## Limits

Very large files may fail due to browser memory. PDF optimization (recompressing inside the PDF) is not included; this tool rasterizes pages to images.
