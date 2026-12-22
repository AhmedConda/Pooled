// Rasterise an SVG string to a canvas, and write a canvas as an uncompressed RGB TIFF.

// The colour R put behind the plot: svglite's first rectangle.
export const pageColour = svg => svg.querySelector('rect')?.style.fill || '#fff';

export async function svgToCanvas(svgText, wPx, hPx) {
  const w = Math.round(wPx), h = Math.round(hPx);
  const doc = new DOMParser().parseFromString(svgText, 'image/svg+xml');
  const svg = doc.documentElement;
  svg.setAttribute('width', w); svg.setAttribute('height', h);
  const src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg));
  const img = new Image();
  img.decoding = 'async';
  await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('The plot could not be rasterised.')); img.src = src; });
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = pageColour(svg); g.fillRect(0, 0, w, h);
  g.drawImage(img, 0, 0, w, h);
  return c;
}

export function canvasToTIFF(canvas, dpi = 300) {
  const w = canvas.width, h = canvas.height;
  const rgba = canvas.getContext('2d').getImageData(0, 0, w, h).data;
  const pixBytes = w * h * 3;
  const nTags = 12;
  const ifdOff = 8;
  const ifdLen = 2 + nTags * 12 + 4;
  const bpsOff = ifdOff + ifdLen;           // 3 x SHORT
  const xresOff = bpsOff + 6;               // RATIONAL
  const yresOff = xresOff + 8;              // RATIONAL
  const dataOff = yresOff + 8;
  const buf = new ArrayBuffer(dataOff + pixBytes);
  const v = new DataView(buf);
  v.setUint16(0, 0x4949); v.setUint16(2, 42, true); v.setUint32(4, ifdOff, true);
  v.setUint16(ifdOff, nTags, true);
  let p = ifdOff + 2;
  const tag = (id, type, count, val) => {
    v.setUint16(p, id, true); v.setUint16(p + 2, type, true); v.setUint32(p + 4, count, true);
    if (type === 3 && count === 1) v.setUint16(p + 8, val, true); else v.setUint32(p + 8, val, true);
    p += 12;
  };
  tag(256, 4, 1, w);            // ImageWidth
  tag(257, 4, 1, h);            // ImageLength
  tag(258, 3, 3, bpsOff);       // BitsPerSample 8,8,8
  tag(259, 3, 1, 1);            // Compression none
  tag(262, 3, 1, 2);            // Photometric RGB
  tag(273, 4, 1, dataOff);      // StripOffsets
  tag(277, 3, 1, 3);            // SamplesPerPixel
  tag(278, 4, 1, h);            // RowsPerStrip
  tag(279, 4, 1, pixBytes);     // StripByteCounts
  tag(282, 5, 1, xresOff);      // XResolution
  tag(283, 5, 1, yresOff);      // YResolution
  tag(296, 3, 1, 2);            // ResolutionUnit inch
  v.setUint32(p, 0, true);
  v.setUint16(bpsOff, 8, true); v.setUint16(bpsOff + 2, 8, true); v.setUint16(bpsOff + 4, 8, true);
  v.setUint32(xresOff, dpi, true); v.setUint32(xresOff + 4, 1, true);
  v.setUint32(yresOff, dpi, true); v.setUint32(yresOff + 4, 1, true);
  const out = new Uint8Array(buf, dataOff);
  for (let i = 0, j = 0; i < rgba.length; i += 4, j += 3) {
    const a = rgba[i + 3] / 255;
    out[j] = Math.round(rgba[i] * a + 255 * (1 - a));
    out[j + 1] = Math.round(rgba[i + 1] * a + 255 * (1 - a));
    out[j + 2] = Math.round(rgba[i + 2] * a + 255 * (1 - a));
  }
  return buf;
}
