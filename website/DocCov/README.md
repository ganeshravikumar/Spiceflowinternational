# DocCov

Browser-based converter: PDF pages and common images to JPEG / WebP / PNG, with resize and quality controls. Processing runs locally in your browser (suitable for static hosting).

## Requirements

- [Node.js](https://nodejs.org/) 18+ (includes `npm`)

## Setup

```bash
cd DocCov
npm install
npm run dev
```

Open the URL shown in the terminal. With the default config, the app is served under **`/DocCov/`** (for example `http://localhost:5173/DocCov/`).

## Production build

```bash
npm run build
```

Deploy **everything inside `dist`** into a folder named **`DocCov`** next to your existing site root `index.html`, so the app is available at **`https://your-domain/DocCov/`** (and `https://your-domain/DocCov/index.html`).

To use a different path, change `base` in `vite.config.ts` to match (for example `"/tools/converter/"`) and rebuild.

On your main site, add a normal link, for example: `<a href="/DocCov/">DocCov</a>`.

## Supported inputs

- PDF (pages rendered to raster images)
- TIFF / TIF (including multi-page)
- PNG, JPEG, GIF, WebP, BMP, AVIF (if the browser can decode them)

## Limits

Very large files may fail due to browser memory. PDF optimization (recompressing inside the PDF) is not included; this tool rasterizes pages to images.
