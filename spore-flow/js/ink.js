// Ink engine: stroke stabilization (lazy string + exponential smoothing),
// spline smoothing, and rendering of Fineliner / Detail Scatter / erase ops.
'use strict';

SF.Ink = {};

// Records stabilized points [x, y, w, ...] from raw pointer input.
// `lazy` is the string length in doc px, `smooth` 0..1. `straight` makes the
// stroke an evenly sampled line from the start point to the latest point.
SF.StrokeRecorder = class {
  constructor({ lazy = 0, smooth = 0, size = 3, pressureAmt = 0.6, velocityAmt = 0.25, minDist = 0.75, straight = false }) {
    Object.assign(this, { lazy, smooth, size, pressureAmt, velocityAmt, minDist, straight });
    this.pts = [];
  }
  widthFor(pressure, speed) {
    const p = (pressure - 0.5) * 1.6 * this.pressureAmt;
    const v = this.velocityAmt * SF.clamp(speed / 3, 0, 1);
    return Math.max(0.3, this.size * (1 + p) * (1 - v));
  }
  begin(x, y, pressure, t) {
    this.start = { x, y };
    this.raw = { x, y };
    this.brush = { x, y };
    this.s = { x, y };
    this.t = t;
    this.speed = 0;
    this.pressure = pressure;
    this.w = this.widthFor(pressure, 0);
    this.pts.push(x, y, this.w);
  }
  // `screenScale` = screen px per doc px, so substeps/velocity are in screen space.
  move(x, y, pressure, t, screenScale) {
    if (this.straight) { this.lineTo(x, y); return true; }
    const dx = x - this.raw.x, dy = y - this.raw.y;
    const dist = Math.hypot(dx, dy);
    const dt = Math.max(1, t - this.t);
    this.speed = SF.lerp(this.speed, (dist * screenScale) / dt, 0.3);
    this.t = t;
    const steps = Math.max(1, Math.ceil((dist * screenScale) / 2));
    const p0 = this.pressure;
    let added = false;
    for (let i = 1; i <= steps; i++) {
      const k = i / steps;
      const qx = this.raw.x + dx * k, qy = this.raw.y + dy * k;
      const pr = SF.lerp(p0, pressure, k);
      // lazy string: brush is dragged only when the string is taut
      const bx = qx - this.brush.x, by = qy - this.brush.y;
      const bd = Math.hypot(bx, by);
      if (bd > this.lazy) {
        const m = (bd - this.lazy) / bd;
        this.brush.x += bx * m;
        this.brush.y += by * m;
      }
      const a = 1 - this.smooth * 0.88;
      this.s.x += (this.brush.x - this.s.x) * a;
      this.s.y += (this.brush.y - this.s.y) * a;
      this.w = SF.lerp(this.w, this.widthFor(pr, this.speed), 0.25);
      if (this.pushIfFar(this.s.x, this.s.y, this.w)) added = true;
    }
    this.raw = { x, y };
    this.pressure = pressure;
    return added;
  }
  // Straight mode: replace the points (in place, ops hold a reference) with the line.
  lineTo(x, y) {
    const { x: x0, y: y0 } = this.start;
    const n = Math.max(1, Math.ceil(Math.hypot(x - x0, y - y0) / 2));
    this.pts.length = 0;
    for (let i = 0; i <= n; i++) this.pts.push(SF.lerp(x0, x, i / n), SF.lerp(y0, y, i / n), this.w);
    this.raw = { x, y };
    this.brush = { x, y };
    this.s = { x, y };
  }
  pushIfFar(x, y, w) {
    const n = this.pts.length;
    if (Math.hypot(x - this.pts[n - 3], y - this.pts[n - 2]) < this.minDist) return false;
    this.pts.push(x, y, w);
    return true;
  }
  // Catch the smoothed point up to the brush so the stroke ends where the string is.
  end() {
    const sx = this.s.x, sy = this.s.y, bx = this.brush.x, by = this.brush.y;
    const d = Math.hypot(bx - sx, by - sy);
    const steps = Math.ceil(d / 2);
    for (let i = 1; i <= steps; i++) this.pushIfFar(SF.lerp(sx, bx, i / steps), SF.lerp(sy, by, i / steps), this.w);
    return this.pts;
  }
};

// Quadratic-midpoint spline through the points -> dense polyline {xs, ys, ws}.
SF.Ink.smooth = (pts) => {
  const xs = [], ys = [], ws = [];
  const n = pts.length / 3;
  if (n === 0) return { xs, ys, ws };
  const X = (i) => pts[i * 3], Y = (i) => pts[i * 3 + 1], Wd = (i) => pts[i * 3 + 2];
  const push = (x, y, w) => { xs.push(x); ys.push(y); ws.push(w); };
  if (n < 3) {
    for (let i = 0; i < n; i++) push(X(i), Y(i), Wd(i));
    return { xs, ys, ws };
  }
  push(X(0), Y(0), Wd(0));
  let ax = (X(0) + X(1)) / 2, ay = (Y(0) + Y(1)) / 2, aw = (Wd(0) + Wd(1)) / 2;
  push(ax, ay, aw);
  for (let i = 1; i < n - 1; i++) {
    const cx = X(i), cy = Y(i), cw = Wd(i);
    const bx = (X(i) + X(i + 1)) / 2, by = (Y(i) + Y(i + 1)) / 2, bw = (Wd(i) + Wd(i + 1)) / 2;
    const len = Math.hypot(cx - ax, cy - ay) + Math.hypot(bx - cx, by - cy);
    const steps = Math.max(1, Math.ceil(len / 1.2));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps, u = 1 - t;
      push(u * u * ax + 2 * u * t * cx + t * t * bx, u * u * ay + 2 * u * t * cy + t * t * by, u * u * aw + 2 * u * t * cw + t * t * bw);
    }
    ax = bx; ay = by; aw = bw;
  }
  push(X(n - 1), Y(n - 1), Wd(n - 1));
  return { xs, ys, ws };
};

// Variable-width stroke. Segments are batched by quantized width so a long
// stroke costs a handful of stroke() calls instead of one per segment.
SF.Ink.drawVarLine = (ctx, sm, taperStart, taperEnd) => {
  const { xs, ys, ws } = sm;
  const n = xs.length;
  if (!n) return;
  if (n === 1) {
    ctx.beginPath();
    ctx.arc(xs[0], ys[0], ws[0] / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  const s = new Float32Array(n);
  for (let i = 1; i < n; i++) s[i] = s[i - 1] + Math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1]);
  const L = s[n - 1];
  const tS = Math.min(taperStart, L * 0.4), tE = Math.min(taperEnd, L * 0.4);
  const tp = (i) => {
    let t = 1;
    if (tS > 0) t *= SF.lerp(0.3, 1, SF.smoothstep(0, tS, s[i]));
    if (tE > 0) t *= SF.lerp(0.3, 1, SF.smoothstep(0, tE, L - s[i]));
    return t;
  };
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const Q = 0.2;
  let curQ = -1;
  let prevW = ws[0] * tp(0);
  for (let i = 0; i < n - 1; i++) {
    const nextW = ws[i + 1] * tp(i + 1);
    const q = Math.max(1, Math.round((prevW + nextW) / 2 / Q));
    if (q !== curQ) {
      if (curQ > 0) ctx.stroke();
      ctx.beginPath();
      ctx.lineWidth = q * Q;
      ctx.moveTo(xs[i], ys[i]);
      curQ = q;
    }
    ctx.lineTo(xs[i + 1], ys[i + 1]);
    prevW = nextW;
  }
  ctx.stroke();
};

// Organic nicks, cracks and stipple along the path (rock / bark texture).
SF.Ink.drawScatter = (ctx, sm, op) => {
  const { xs, ys, ws } = sm;
  const n = xs.length;
  if (!n) return;
  const rng = SF.rng(op.seed);
  const size = op.size;
  const spacing = (size * 2.4) / (op.density || 1);
  const mark = (x, y, ang, w) => {
    const k = w / size;
    const off = (rng() - 0.5) * size * 3;
    x += -Math.sin(ang) * off;
    y += Math.cos(ang) * off;
    const r = rng();
    if (r < 0.5) {
      // stipple dot
      const rad = size * (0.16 + rng() * 0.34) * k;
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, Math.PI * 2);
      ctx.fill();
      if (rng() < 0.3) {
        // little satellite dot
        const a = rng() * Math.PI * 2, d = rad * (2 + rng() * 2);
        ctx.beginPath();
        ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, rad * 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (r < 0.8) {
      // nick: thin lens-shaped dash, roughly following the path
      const a = ang + (rng() - 0.5) * 1.3;
      const len = size * (0.9 + rng() * 2.2) * k;
      const wid = size * (0.22 + rng() * 0.22) * k;
      const cx = Math.cos(a), cy = Math.sin(a), nx = -cy, ny = cx;
      const x0 = x - cx * len / 2, y0 = y - cy * len / 2, x1 = x + cx * len / 2, y1 = y + cy * len / 2;
      const bend = (rng() - 0.5) * wid * 1.5;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo(x + nx * (wid + bend), y + ny * (wid + bend), x1, y1);
      ctx.quadraticCurveTo(x - nx * (wid - bend), y - ny * (wid - bend), x0, y0);
      ctx.fill();
    } else {
      // crack: short wandering polyline that thins out, sometimes forks
      let a = ang + Math.PI / 2 + (rng() - 0.5) * 1.6;
      let px = x, py = y;
      let lw = size * 0.38 * k;
      const segs = 2 + Math.floor(rng() * 3);
      ctx.lineCap = 'round';
      for (let s = 0; s < segs; s++) {
        const len = size * (0.6 + rng() * 1.1);
        a += (rng() - 0.5) * 1.1;
        const nx2 = px + Math.cos(a) * len, ny2 = py + Math.sin(a) * len;
        ctx.lineWidth = Math.max(0.3, lw);
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(nx2, ny2);
        ctx.stroke();
        if (rng() < 0.25) {
          const fa = a + (rng() < 0.5 ? 0.8 : -0.8);
          ctx.lineWidth = Math.max(0.3, lw * 0.6);
          ctx.beginPath();
          ctx.moveTo(nx2, ny2);
          ctx.lineTo(nx2 + Math.cos(fa) * len * 0.6, ny2 + Math.sin(fa) * len * 0.6);
          ctx.stroke();
        }
        px = nx2; py = ny2;
        lw *= 0.7;
      }
    }
  };
  if (n === 1) { mark(xs[0], ys[0], 0, ws[0]); return; }
  let acc = 0;
  let nextAt = rng() * spacing * 0.5;
  for (let i = 0; i < n - 1; i++) {
    const dx = xs[i + 1] - xs[i], dy = ys[i + 1] - ys[i];
    const len = Math.hypot(dx, dy);
    if (len === 0) continue;
    const ang = Math.atan2(dy, dx);
    while (acc + len >= nextAt) {
      const t = (nextAt - acc) / len;
      mark(xs[i] + dx * t, ys[i] + dy * t, ang, SF.lerp(ws[i], ws[i + 1], t));
      nextAt += spacing * (0.4 + rng() * 1.2);
    }
    acc += len;
  }
};

// Draw one ink op. `asMask` draws erase ops as plain black (for live preview,
// where the compositor applies destination-out itself).
SF.Ink.drawOp = (ctx, op, final = true, asMask = false) => {
  const sm = SF.Ink.smooth(op.pts);
  ctx.save();
  if (op.type === 'erase') {
    if (!asMask) ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = ctx.strokeStyle = '#000';
    SF.Ink.drawVarLine(ctx, sm, 0, 0);
  } else {
    ctx.fillStyle = ctx.strokeStyle = op.color;
    if (op.preset === 'scatter') SF.Ink.drawScatter(ctx, sm, op);
    else {
      const taper = op.size * 4;
      SF.Ink.drawVarLine(ctx, sm, taper, final ? taper : 0);
    }
  }
  ctx.restore();
};

SF.Ink.opBBox = (op) => {
  const b = SF.bboxEmpty();
  const pad = op.preset === 'scatter' ? op.size * 6 : 2;
  for (let i = 0; i < op.pts.length; i += 3) SF.bboxAdd(b, op.pts[i], op.pts[i + 1], op.pts[i + 2] + pad);
  return b;
};

// Copy of `op` with its points mapped through the affine matrix m = [a, b, c, d, e, f]
// (canvas setTransform order). Widths are kept, so line weight never changes.
SF.Ink.transformOp = (op, m) => {
  const [a, b, c, d, e, f] = m;
  const src = op.pts, pts = new Array(src.length);
  for (let i = 0; i < src.length; i += 3) {
    const x = src[i], y = src[i + 1];
    pts[i] = a * x + c * y + e;
    pts[i + 1] = b * x + d * y + f;
    pts[i + 2] = src[i + 2];
  }
  const out = { ...op, pts };
  delete out._bbox;
  return out;
};

// Distance from point to the op's polyline <= r ?
SF.Ink.hitTest = (op, x, y, r) => {
  if (op.type !== 'ink') return false;
  const b = op._bbox || (op._bbox = SF.Ink.opBBox(op));
  if (x < b.x0 - r || x > b.x1 + r || y < b.y0 - r || y > b.y1 + r) return false;
  const p = op.pts;
  const extra = op.preset === 'scatter' ? op.size * 1.5 : 0;
  if (p.length === 3) return Math.hypot(p[0] - x, p[1] - y) <= r + p[2] / 2 + extra;
  for (let i = 0; i < p.length - 3; i += 3) {
    const ax = p[i], ay = p[i + 1], bx = p[i + 3], by = p[i + 4];
    const dx = bx - ax, dy = by - ay;
    const l2 = dx * dx + dy * dy;
    const t = l2 ? SF.clamp(((x - ax) * dx + (y - ay) * dy) / l2, 0, 1) : 0;
    if (Math.hypot(ax + dx * t - x, ay + dy * t - y) <= r + p[i + 2] / 2 + extra) return true;
  }
  return false;
};
