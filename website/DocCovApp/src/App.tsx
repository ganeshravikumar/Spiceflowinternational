import { useCallback, useMemo, useRef, useState } from "react";
import "./App.css";
import {
  runConversion,
  zipOutputs,
  type JobSettings,
  type OutputFile,
  type JobError,
  type OutputFormat,
} from "./lib/jobs";

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export function App() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [outputs, setOutputs] = useState<OutputFile[]>([]);
  const [errors, setErrors] = useState<JobError[]>([]);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);

  const [outputMime, setOutputMime] = useState<OutputFormat>("image/jpeg");
  const [qualityPct, setQualityPct] = useState(88);
  const [maxWidth, setMaxWidth] = useState(4096);
  const [maxHeight, setMaxHeight] = useState(4096);
  const [pdfPageFrom, setPdfPageFrom] = useState(1);
  const [pdfPageTo, setPdfPageTo] = useState(9999);
  const [allowUpscale, setAllowUpscale] = useState(false);

  const settings: JobSettings = useMemo(
    () => ({
      outputMime,
      quality: qualityPct / 100,
      maxWidth: maxWidth > 0 ? maxWidth : 0,
      maxHeight: maxHeight > 0 ? maxHeight : 0,
      allowUpscale,
      pdfPageFrom,
      pdfPageTo,
    }),
    [outputMime, qualityPct, maxWidth, maxHeight, allowUpscale, pdfPageFrom, pdfPageTo]
  );

  const addFiles = useCallback((list: FileList | File[]) => {
    const incoming = Array.from(list);
    setFiles((prev) => [...prev, ...incoming]);
    setOutputs([]);
    setErrors([]);
  }, []);

  const onPick = () => inputRef.current?.click();

  const onInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.length) addFiles(e.target.files);
    e.target.value = "";
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDrag(false);
    if (e.dataTransfer.files?.length) addFiles(e.dataTransfer.files);
  };

  const convert = async () => {
    if (!files.length) return;
    setBusy(true);
    setOutputs([]);
    setErrors([]);
    try {
      const { outputs: out, errors: err } = await runConversion(files, settings);
      setOutputs(out);
      setErrors(err);
    } finally {
      setBusy(false);
    }
  };

  const clearFiles = () => {
    setFiles([]);
    setOutputs([]);
    setErrors([]);
  };

  const downloadZip = async () => {
    if (!outputs.length) return;
    setBusy(true);
    try {
      const blob = await zipOutputs(outputs);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "doccov-export.zip";
      a.click();
      URL.revokeObjectURL(a.href);
    } finally {
      setBusy(false);
    }
  };

  const downloadOne = (f: OutputFile) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(f.blob);
    a.download = f.filename;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const totalOutSize = outputs.reduce((s, o) => s + o.blob.size, 0);

  return (
    <div className="app">
      <header className="app-header">
        <h1>DocCov</h1>
        <p>
          Convert PDF pages and images, resize, and control quality — entirely in your browser.
          Files are not uploaded to any server.
        </p>
      </header>

      <div className="layout">
        <aside className="panel">
          <h2>Output</h2>
          <div className="field">
            <label htmlFor="fmt">Format</label>
            <select
              id="fmt"
              value={outputMime}
              onChange={(e) => setOutputMime(e.target.value as OutputFormat)}
            >
              <option value="image/jpeg">JPEG (smaller, lossy)</option>
              <option value="image/webp">WebP (smaller, modern)</option>
              <option value="image/png">PNG (larger, lossless)</option>
            </select>
          </div>
          {outputMime !== "image/png" && (
            <div className="field">
              <label htmlFor="q">
                Quality {qualityPct}% (lower = smaller files)
              </label>
              <input
                id="q"
                type="range"
                min={30}
                max={100}
                value={qualityPct}
                onChange={(e) => setQualityPct(Number(e.target.value))}
              />
            </div>
          )}
          <h2>Resize</h2>
          <p className="field-hint" style={{ marginBottom: "0.75rem" }}>
            Long edge is scaled down to fit. Use 0 for no limit on that axis.
          </p>
          <div className="row2">
            <div className="field">
              <label htmlFor="mw">Max width (px)</label>
              <input
                id="mw"
                type="number"
                min={0}
                step={1}
                value={maxWidth}
                onChange={(e) => setMaxWidth(Number(e.target.value))}
              />
            </div>
            <div className="field">
              <label htmlFor="mh">Max height (px)</label>
              <input
                id="mh"
                type="number"
                min={0}
                step={1}
                value={maxHeight}
                onChange={(e) => setMaxHeight(Number(e.target.value))}
              />
            </div>
          </div>
          <div className="field">
            <label style={{ display: "flex", alignItems: "center", gap: "0.5rem", cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={allowUpscale}
                onChange={(e) => setAllowUpscale(e.target.checked)}
              />
              Allow upscale to reach max width/height
            </label>
            <p className="field-hint">
              Off by default: images only shrink to fit. Turn on to enlarge small images toward your max dimensions (larger files).
            </p>
          </div>
          <h2>PDF pages</h2>
          <div className="row2">
            <div className="field">
              <label htmlFor="pf">From page</label>
              <input
                id="pf"
                type="number"
                min={1}
                value={pdfPageFrom}
                onChange={(e) => setPdfPageFrom(Number(e.target.value))}
              />
            </div>
            <div className="field">
              <label htmlFor="pt">To page</label>
              <input
                id="pt"
                type="number"
                min={1}
                value={pdfPageTo}
                onChange={(e) => setPdfPageTo(Number(e.target.value))}
              />
            </div>
          </div>
        </aside>

        <section className="panel">
          <h2>Files</h2>
          <div
            className={`dropzone${drag ? " drag" : ""}`}
            onDragOver={(e) => {
              e.preventDefault();
              setDrag(true);
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={onDrop}
          >
            <strong>Drop files here</strong>
            <p>or pick PDF, TIFF, PNG, JPEG, GIF, WebP, BMP</p>
          </div>
          <input
            ref={inputRef}
            type="file"
            multiple
            accept=".pdf,.tif,.tiff,.png,.jpg,.jpeg,.gif,.webp,.bmp,.avif"
            style={{ display: "none" }}
            onChange={onInputChange}
          />
          <div className="actions">
            <button type="button" className="btn btn-primary" onClick={onPick}>
              Choose files
            </button>
            <button
              type="button"
              className="btn"
              disabled={!files.length || busy}
              onClick={convert}
            >
              {busy ? "Working…" : "Convert"}
            </button>
            <button
              type="button"
              className="btn"
              disabled={!files.length || busy}
              onClick={clearFiles}
            >
              Clear
            </button>
          </div>
          {!!files.length && (
            <div className="file-list">
              {files.map((f, i) => (
                <div key={`${i}-${f.name}-${f.size}-${f.lastModified}`}>
                  {f.name} ({formatBytes(f.size)})
                </div>
              ))}
            </div>
          )}

          {!!errors.length && (
            <div className="errors">
              <strong>Some files failed</strong>
              <ul>
                {errors.map((e) => (
                  <li key={e.file + e.message}>
                    <span style={{ color: "var(--text)" }}>{e.file}</span> — {e.message}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {!!outputs.length && (
            <div className="results">
              <h3>
                Results <span className="badge">{outputs.length} files</span>{" "}
                <span style={{ color: "var(--muted)", fontWeight: 400, fontSize: "0.85rem" }}>
                  {formatBytes(totalOutSize)} total
                </span>
              </h3>
              <ul className="result-list">
                {outputs.map((o, i) => (
                  <li key={i + o.filename}>
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
                      {o.filename}
                      <span style={{ color: "var(--muted)", display: "block", fontSize: "0.75rem" }}>
                        {o.sourceLabel} · {formatBytes(o.blob.size)}
                      </span>
                    </span>
                    <a href="#" onClick={(e) => { e.preventDefault(); downloadOne(o); }}>
                      Download
                    </a>
                  </li>
                ))}
              </ul>
              <div className="actions" style={{ marginTop: "0.75rem" }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busy}
                  onClick={downloadZip}
                >
                  Download all as ZIP
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
