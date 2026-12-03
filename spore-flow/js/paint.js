// Raster paint algorithms: gap-tolerant bucket fill and watercolor wash commit.
'use strict';

SF.Paint = {};

// Separable square dilation of a 0/1 mask by r px.
SF.Paint.dilate = (src, W, H, r) => {
  if (r <= 0) return src;
  const tmp = new Uint8Array(W * H), out = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    const row = y * W;
    let count = 0;
    for (let x = 0; x < Math.min(r, W); x++) count += src[row + x];
    for (let x = 0; x < W; x++) {
      if (x + r < W) count += src[row + x + r];
      if (x - r - 1 >= 0) count -= src[row + x - r - 1];
      tmp[row + x] = count > 0 ? 1 : 0;
    }
  }
  for (let x = 0; x < W; x++) {
    let count = 0;
    for (let y = 0; y < Math.min(r, H); y++) count += tmp[y * W + x];
    for (let y = 0; y < H; y++) {
      if (y + r < H) count += tmp[(y + r) * W + x];
      if (y - r - 1 >= 0) count -= tmp[(y - r - 1) * W + x];
      out[y * W + x] = count > 0 ? 1 : 0;
    }
  }
  return out;
};

// Scanline flood fill over non-wall pixels. Returns {mask, bbox} or null.
SF.Paint.flood = (walls, W, H, sx, sy) => {
  const mask = new Uint8Array(W * H);
  const stack = [sx, sy];
  let x0 = sx, x1 = sx, y0 = sy, y1 = sy;
  const open = (i) => !walls[i] && !mask[i];
  while (stack.length) {
    const y = stack.pop(), x = stack.pop();
    let l = x;
    const row = y * W;
    if (!open(row + x)) continue;
    while (l > 0 && open(row + l - 1)) l--;
    let r = x;
    while (r < W - 1 && open(row + r + 1)) r++;
    for (let i = l; i <= r; i++) mask[row + i] = 1;
    if (l < x0) x0 = l;
    if (r > x1) x1 = r;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    for (const ny of [y - 1, y + 1]) {
      if (ny < 0 || ny >= H) continue;
      const nrow = ny * W;
      let inRun = false;
      for (let i = l; i <= r; i++) {
        if (open(nrow + i)) {
          if (!inRun) { stack.push(i, ny); inRun = true; }
        } else inRun = false;
      }
    }
  }
  return { mask, bbox: { x0, y0, x1, y1 } };
};

// Draw an ImageData over a layer (source-over) without a read-modify-write of
// the layer, so untouched pixels in the rect stay bit-exact (see SF.copyCanvas).
let stampCanvas = null;
SF.Paint.stampImage = (ctx, img, rect) => {
  if (!stampCanvas || stampCanvas.width < rect.w || stampCanvas.height < rect.h) {
    stampCanvas = SF.makeCanvas(Math.max(rect.w, stampCanvas ? stampCanvas.width : 0), Math.max(rect.h, stampCanvas ? stampCanvas.height : 0));
  }
  const sc = stampCanvas.getContext('2d');
  sc.putImageData(img, 0, 0);
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  ctx.drawImage(stampCanvas, 0, 0, rect.w, rect.h, rect.x, rect.y, rect.w, rect.h);
  ctx.restore();
};

// The region enclosed by the set's ink around (x, y), as a 0/1 mask + rect.
// gap:   lines are dilated by this many px first so small breaks don't leak.
// bleed: extra px the region extends under the ink to kill anti-alias halos.
// Returns {mask, rect}, {error} if (x, y) is on a line, or null if off-canvas.
SF.Paint.region = (set, x, y, { gap = 2, bleed = 1, threshold = 90 }) => {
  const W = set.doc.width, H = set.doc.height;
  const sx = Math.floor(x), sy = Math.floor(y);
  if (sx < 0 || sy < 0 || sx >= W || sy >= H) return null;
  const ink = SF.readPixels(set.layers.ink.canvas).data;
  const wall = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) wall[i] = ink[i * 4 + 3] > threshold ? 1 : 0;
  if (wall[sy * W + sx]) return { error: 'Clicked on an ink line' };
  const walls = SF.Paint.dilate(wall, W, H, gap);
  if (walls[sy * W + sx]) {
    // Clicked in the closed-off margin near a line: flood with no dilation instead.
    return SF.Paint.region(set, x, y, { gap: 0, bleed, threshold });
  }
  const { mask, bbox } = SF.Paint.flood(walls, W, H, sx, sy);
  // Regrow by gap + bleed into the line margin / under the ink.
  const grow = gap + bleed;
  let bx0 = bbox.x0, by0 = bbox.y0, bx1 = bbox.x1, by1 = bbox.y1;
  for (let k = 0; k < grow; k++) {
    bx0 = Math.max(0, bx0 - 1); by0 = Math.max(0, by0 - 1);
    bx1 = Math.min(W - 1, bx1 + 1); by1 = Math.min(H - 1, by1 + 1);
    const add = [];
    for (let yy = by0; yy <= by1; yy++) {
      for (let xx = bx0; xx <= bx1; xx++) {
        const i = yy * W + xx;
        if (mask[i] || !walls[i]) continue;
        if ((xx > 0 && mask[i - 1] === 1) || (xx < W - 1 && mask[i + 1] === 1) ||
            (yy > 0 && mask[i - W] === 1) || (yy < H - 1 && mask[i + W] === 1)) add.push(i);
      }
    }
    if (!add.length) break;
    for (const i of add) mask[i] = 1;
  }
  return { mask, rect: { x: bx0, y: by0, w: bx1 - bx0 + 1, h: by1 - by0 + 1 } };
};

// Region as an opaque-where-inside canvas (doc-sized), for clipping strokes
// with destination-in. The last result is reused while the set's ink is
// unchanged and the new point falls inside it, so a stroke's live preview and
// its committed event share one flood.
let regionCache = null;
SF.Paint.regionCanvas = (set, x, y, { gap, bleed }) => {
  const W = set.doc.width;
  const c = regionCache;
  if (c && c.set === set && c.inkVersion === set.layers.ink.version && c.gap === gap && c.bleed === bleed &&
      c.mask[Math.floor(y) * W + Math.floor(x)]) return c.res;
  const reg = SF.Paint.region(set, x, y, { gap, bleed });
  if (!reg || reg.error) return reg;
  const { mask, rect } = reg;
  const img = new ImageData(rect.w, rect.h);
  for (let yy = 0; yy < rect.h; yy++) {
    for (let xx = 0; xx < rect.w; xx++) {
      if (mask[(yy + rect.y) * W + xx + rect.x]) img.data[(yy * rect.w + xx) * 4 + 3] = 255;
    }
  }
  const canvas = SF.makeCanvas(set.doc.width, set.doc.height);
  canvas.getContext('2d').putImageData(img, rect.x, rect.y);
  const res = { canvas, rect };
  regionCache = { set, inkVersion: set.layers.ink.version, gap, bleed, mask, res };
  return res;
};

// Keep only the part of `ctx`'s content inside the region (within `rect`).
SF.Paint.clipToRegion = (ctx, region, rect) => {
  ctx.save();
  ctx.globalCompositeOperation = 'destination-in';
  ctx.globalAlpha = 1;
  ctx.drawImage(region.canvas, rect.x, rect.y, rect.w, rect.h, rect.x, rect.y, rect.w, rect.h);
  ctx.restore();
};

// Fill the region enclosed by the set's ink, onto its flat layer.
// Returns the changed rect {x,y,w,h} (call before writing for undo), {error}, or null.
SF.Paint.bucketFill = (set, x, y, { gap = 2, bleed = 1, color, threshold = 90, beforeWrite }) => {
  const W = set.doc.width;
  const reg = SF.Paint.region(set, x, y, { gap, bleed, threshold });
  if (!reg || reg.error) return reg;
  const { mask, rect } = reg;
  if (beforeWrite) beforeWrite(rect);
  const img = new ImageData(rect.w, rect.h);
  const d = img.data;
  const [r, g, b] = SF.hexToRgb(color);
  for (let yy = 0; yy < rect.h; yy++) {
    for (let xx = 0; xx < rect.w; xx++) {
      if (!mask[(yy + rect.y) * W + xx + rect.x]) continue;
      const o = (yy * rect.w + xx) * 4;
      d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = 255;
    }
  }
  SF.Paint.stampImage(set.ctx('flat'), img, rect);
  set.touch('flat');
  return rect;
};

// Bake a wash stroke (soft alpha mask in `maskCanvas`) into the shade layer:
// pigment mottling from procedural noise, darker dried edges, clipped to flat.
SF.Paint.commitWash = (set, maskCanvas, rect, { color, opacity, texture, edges }) => {
  const { x, y, w, h } = rect;
  const m = SF.readPixels(maskCanvas, x, y, w, h).data;
  const f = SF.readPixels(set.layers.flat.canvas, x, y, w, h).data;
  const img = new ImageData(w, h);
  const d = img.data;
  const [cr, cg, cb] = SF.hexToRgb(color);
  const N = SF.NOISE_SIZE, noise = SF.washNoise;
  for (let yy = 0; yy < h; yy++) {
    const nrow = ((yy + y) % N) * N;
    for (let xx = 0; xx < w; xx++) {
      const o = (yy * w + xx) * 4;
      const ma = m[o + 3] / 255;
      if (ma < 0.02) continue;
      const fa = f[o + 3] < 8 ? 0 : f[o + 3] / 255;
      if (fa === 0) continue;
      const n = noise[nrow + ((xx + x) % N)];
      const core = SF.smoothstep(0.04, 0.5, ma);
      const rim = core * (1 - SF.smoothstep(0.3, 0.8, ma));
      let a = core * (1 - texture * 0.75 * n) + edges * rim * 0.6;
      a = SF.clamp(a * opacity, 0, 1) * fa;
      if (a <= 0) continue;
      const dk = 1 - 0.3 * edges * rim;
      d[o] = cr * dk; d[o + 1] = cg * dk; d[o + 2] = cb * dk;
      d[o + 3] = a * 255;
    }
  }
  SF.Paint.stampImage(set.ctx('shade'), img, rect);
  set.touch('shade');
};
