import UTIF from "utif";

export type DecodedFrame = {
  width: number;
  height: number;
  imageData: ImageData;
};

/** Decode TIFF (single or multi-page) to RGBA ImageData frames. */
export function decodeTiff(buffer: ArrayBuffer): DecodedFrame[] {
  const ifds = UTIF.decode(buffer);
  if (!ifds.length) throw new Error("Invalid or empty TIFF");

  const frames: DecodedFrame[] = [];
  for (let i = 0; i < ifds.length; i++) {
    UTIF.decodeImage(buffer, ifds[i]);
    const rgba = UTIF.toRGBA8(ifds[i]);
    const w = ifds[i].width;
    const h = ifds[i].height;
    if (!w || !h) continue;
    const imageData = new ImageData(new Uint8ClampedArray(rgba), w, h);
    frames.push({ width: w, height: h, imageData });
  }
  if (!frames.length) throw new Error("Could not decode TIFF pages");
  return frames;
}
