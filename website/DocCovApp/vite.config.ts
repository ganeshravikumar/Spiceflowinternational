import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // Must match the folder URL on your server (e.g. https://example.com/DocCov/)
  base: "/DocCov/",
  // Emit production files next to the main site so static hosts serve /DocCov/ correctly.
  build: {
    outDir: "../DocCov",
    emptyOutDir: true,
  },
  worker: {
    format: "es",
  },
  optimizeDeps: {
    exclude: ["pdfjs-dist"],
  },
});
