// Shared helpers: math, RNG, color, canvases, procedural textures, ZIP writer.
'use strict';
const SF = (window.SF = {});

SF.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
SF.lerp = (a, b, t) => a + (b - a) * t;
SF.smoothstep = (a, b, x) => {
  const t = SF.clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

let uidCounter = 0;
SF.uid = () => 'id' + Date.now().toString(36) + (uidCounter++).toString(36);

SF.rng = (seed) => {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

SF.hexToRgb = (h) => {
  h = h.replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
SF.rgbToHex = (r, g, b) =>
  '#' + [r, g, b].map((v) => SF.clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');

// Canvas anti-fingerprinting (some browsers / extensions) can inject noise into
// a canvas *in place* whenever it is read with getImageData / toDataURL / toBlob.
// Never read a live layer directly: copy it to a throwaway canvas and read that.
SF.copyCanvas = (src, x = 0, y = 0, w = src.width, h = src.height) => {
  const c = SF.makeCanvas(w, h);
  c.getContext('2d', { willReadFrequently: true }).drawImage(src, x, y, w, h, 0, 0, w, h);
  return c;
};
SF.readPixels = (src, x, y, w, h) => {
  const c = SF.copyCanvas(src, x, y, w, h);
  return c.getContext('2d').getImageData(0, 0, c.width, c.height);
};

// Remove near-invisible pixels (alpha < 8/255) from a layer, on the GPU: an SVG
// filter thresholds alpha into a 0/1 mask, applied with destination-in, so
// surviving pixels are untouched. Projects saved before canvas reads went
// through SF.copyCanvas carry a faint noise haze (alpha ~1-3) over the whole
// layer, which shows up as a hard edge once the set is moved.
// Alpha mask of a canvas (alpha < 8/255 -> 0, else fully opaque), thresholded on
// the GPU by an SVG filter. Null if canvas filters are unsupported.
SF.alphaMask = (canvas) => {
  const m = SF.makeCanvas(canvas.width, canvas.height);
  const mx = m.getContext('2d');
  if (!('filter' in mx)) return null;
  if (!document.getElementById('sf-alpha-threshold')) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', '0');
    svg.setAttribute('height', '0');
    svg.style.position = 'absolute';
    const steps = new Array(32).fill(1);
    steps[0] = 0; // alpha in [0, 1/32) -> 0, everything else -> 1
    svg.innerHTML = `<filter id="sf-alpha-threshold" color-interpolation-filters="sRGB"><feComponentTransfer>
      <feFuncA type="discrete" tableValues="${steps.join(' ')}"/></feComponentTransfer></filter>`;
    document.body.append(svg);
  }
  mx.filter = 'url(#sf-alpha-threshold)';
  mx.drawImage(canvas, 0, 0);
  return m;
};

// Remove near-invisible pixels (alpha < 8/255) from a layer: the alpha mask is
// applied with destination-in, so surviving pixels are untouched. Projects saved
// before canvas reads went through SF.copyCanvas carry a faint noise haze (alpha
// ~1-3) over the whole layer, which shows up as a hard edge once the set is moved.
SF.stripFaintAlpha = (canvas) => {
  const m = SF.alphaMask(canvas);
  if (!m) return;
  const ctx = canvas.getContext('2d');
  ctx.save();
  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(m, 0, 0);
  ctx.restore();
};

SF.makeCanvas = (w, h) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};

// ---- bounding boxes {x0,y0,x1,y1} ----
SF.bboxEmpty = () => ({ x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
SF.bboxAdd = (b, x, y, r = 0) => {
  if (x - r < b.x0) b.x0 = x - r;
  if (y - r < b.y0) b.y0 = y - r;
  if (x + r > b.x1) b.x1 = x + r;
  if (y + r > b.y1) b.y1 = y + r;
  return b;
};
SF.bboxUnion = (a, b) => ({
  x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0),
  x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1),
});
// Integer rect clamped to canvas, or null if empty.
SF.bboxRect = (b, W, H, pad = 2) => {
  if (!b || b.x0 > b.x1) return null;
  const x = Math.max(0, Math.floor(b.x0 - pad));
  const y = Math.max(0, Math.floor(b.y0 - pad));
  const x1 = Math.min(W, Math.ceil(b.x1 + pad));
  const y1 = Math.min(H, Math.ceil(b.y1 + pad));
  if (x1 <= x || y1 <= y) return null;
  return { x, y, w: x1 - x, h: y1 - y };
};

// ---- procedural textures ----
// Tileable fractal value noise, normalized to 0..1.
SF.noiseTile = (size, periods, weights, seed) => {
  const rng = SF.rng(seed);
  const out = new Float32Array(size * size);
  periods.forEach((period, o) => {
    const cells = Math.max(1, Math.round(size / period));
    const grid = new Float32Array(cells * cells);
    for (let i = 0; i < grid.length; i++) grid[i] = rng();
    const w = weights[o];
    for (let y = 0; y < size; y++) {
      const gy = (y / size) * cells;
      const y0 = Math.floor(gy), fy = gy - y0;
      const sy = fy * fy * (3 - 2 * fy);
      const r0 = (y0 % cells) * cells, r1 = ((y0 + 1) % cells) * cells;
      for (let x = 0; x < size; x++) {
        const gx = (x / size) * cells;
        const x0 = Math.floor(gx), fx = gx - x0;
        const sx = fx * fx * (3 - 2 * fx);
        const c0 = x0 % cells, c1 = (x0 + 1) % cells;
        const a = grid[r0 + c0] + (grid[r0 + c1] - grid[r0 + c0]) * sx;
        const b = grid[r1 + c0] + (grid[r1 + c1] - grid[r1 + c0]) * sx;
        out[y * size + x] += w * (a + (b - a) * sy);
      }
    }
  });
  let mn = Infinity, mx = -Infinity;
  for (const v of out) { if (v < mn) mn = v; if (v > mx) mx = v; }
  for (let i = 0; i < out.length; i++) out[i] = (out[i] - mn) / (mx - mn || 1);
  return out;
};

SF.NOISE_SIZE = 512;
SF.initTextures = () => {
  const N = SF.NOISE_SIZE;
  // Wash mottling: blotchy low-frequency pigment pooling.
  SF.washNoise = SF.noiseTile(N, [256, 128, 64, 24, 8], [0.4, 0.3, 0.17, 0.09, 0.04], 1337);

  // Mottle texture for flat color (multiply; white = no change).
  const mott = SF.noiseTile(N, [128, 48, 16, 4], [0.45, 0.3, 0.17, 0.08], 4242);
  const mc = SF.makeCanvas(N, N);
  const mx = mc.getContext('2d');
  const md = mx.createImageData(N, N);
  for (let i = 0; i < N * N; i++) {
    const v = 255 - 70 * Math.pow(mott[i], 1.6);
    md.data[i * 4] = v; md.data[i * 4 + 1] = v; md.data[i * 4 + 2] = v * 0.99; md.data[i * 4 + 3] = 255;
  }
  mx.putImageData(md, 0, 0);
  SF.mottleCanvas = mc;

  // Film/paper grain (overlay; mid-grey = neutral).
  const gc = SF.makeCanvas(N, N);
  const gx = gc.getContext('2d');
  const gd = gx.createImageData(N, N);
  const rng = SF.rng(99);
  const fiber = SF.noiseTile(N, [64, 8], [0.6, 0.4], 7);
  for (let i = 0; i < N * N; i++) {
    const g = (rng() + rng() + rng() - 1.5) * 70 + (fiber[i] - 0.5) * 30;
    const v = 128 + g;
    gd.data[i * 4] = v; gd.data[i * 4 + 1] = v; gd.data[i * 4 + 2] = v; gd.data[i * 4 + 3] = 255;
  }
  gx.putImageData(gd, 0, 0);
  SF.grainCanvas = gc;
};

// ---- files ----
SF.download = (blob, name) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};
SF.canvasToBlob = (c) => new Promise((res) => SF.copyCanvas(c).toBlob(res, 'image/png'));
SF.canvasToBytes = async (c) => new Uint8Array(await (await SF.canvasToBlob(c)).arrayBuffer());
SF.safeName = (s) => (s || 'untitled').replace(/[^a-z0-9_\- ]/gi, '').trim().replace(/\s+/g, '_') || 'untitled';

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
SF.crc32 = (u8) => {
  let c = 0xffffffff;
  for (let i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

// Minimal store-only (uncompressed) ZIP. PNGs are already compressed.
SF.makeZip = (files) => {
  const enc = new TextEncoder();
  const parts = [], central = [];
  let offset = 0;
  const DOS_DATE = (2026 - 1980) << 9 | 1 << 5 | 1;
  for (const f of files) {
    const name = enc.encode(f.name);
    const data = typeof f.data === 'string' ? enc.encode(f.data) : f.data;
    const crc = SF.crc32(data), size = data.length;
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true);
    lh.setUint16(4, 20, true);
    lh.setUint16(6, 0x0800, true);
    lh.setUint16(8, 0, true);
    lh.setUint16(10, 0, true);
    lh.setUint16(12, DOS_DATE, true);
    lh.setUint32(14, crc, true);
    lh.setUint32(18, size, true);
    lh.setUint32(22, size, true);
    lh.setUint16(26, name.length, true);
    lh.setUint16(28, 0, true);
    parts.push(new Uint8Array(lh.buffer), name, data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true);
    ch.setUint16(4, 20, true);
    ch.setUint16(6, 20, true);
    ch.setUint16(8, 0x0800, true);
    ch.setUint16(10, 0, true);
    ch.setUint16(12, 0, true);
    ch.setUint16(14, DOS_DATE, true);
    ch.setUint32(16, crc, true);
    ch.setUint32(20, size, true);
    ch.setUint32(24, size, true);
    ch.setUint16(28, name.length, true);
    ch.setUint32(42, offset, true);
    central.push(new Uint8Array(ch.buffer), name);
    offset += 30 + name.length + size;
  }
  const cdSize = central.reduce((s, a) => s + a.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, cdSize, true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: 'application/zip' });
};

// Alpha bounding box of a canvas, or null if fully transparent.
// Reads the thresholded mask (0 or 255) when possible, so readback noise from
// anti-fingerprinting can't turn transparent pixels into content.
SF.alphaBounds = (c) => {
  const { width: W, height: H } = c;
  const mask = SF.alphaMask(c);
  const d = SF.readPixels(mask || c).data;
  const min = mask ? 127 : 2;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) {
    const row = y * W * 4;
    for (let x = 0; x < W; x++) {
      if (d[row + x * 4 + 3] > min) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        y1 = y;
      }
    }
  }
  if (x1 < 0) return null;
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
};

SF.cropCanvas = (c, r) => {
  const o = SF.makeCanvas(r.w, r.h);
  o.getContext('2d').drawImage(c, -r.x, -r.y);
  return o;
};
