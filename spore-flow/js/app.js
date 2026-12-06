// App shell: viewport, tools, input handling, toolbar and sidebar UI.
'use strict';

(() => {
const $ = (s) => document.querySelector(s);
const el = (tag, props = {}, ...kids) => {
  const e = Object.assign(document.createElement(tag), props);
  for (const k of kids) e.append(k);
  return e;
};

// ---------------------------------------------------------------- config
// Poster ramps (Ink, Mist & Stone, Rust & Straw, Slate Purple, Dusty Teal, Mint & Moss) plus
// matching ramps for the rest of the wheel, generated in OKLCH to the same light-to-dark shape.
const PALETTE = [
  { name: 'Ink', colors: ['#1d1b22', '#2c2934', '#3b3446', '#4a3a32', '#2a3a3a'] },
  { name: 'Mist & Stone', colors: ['#f1f0e4', '#dde9df', '#c8e3dc', '#acd2cd', '#91bfbd', '#bccac2', '#9fb2ab'] },
  { name: 'Bone & Umber', colors: ['#ede7dc', '#d3c9b7', '#baaa96', '#9f8d7a', '#837262', '#68584b', '#4d3f36'] },
  { name: 'Rust & Straw', colors: ['#eadb98', '#dbb662', '#ca8c4b', '#b6673d', '#9b4b31', '#7a3a2a'] },
  { name: 'Rose & Brick', colors: ['#f2d1d4', '#eeaeb2', '#e08f91', '#c87675', '#ab625d', '#8d4f48', '#703d35'] },
  { name: 'Mauve & Plum', colors: ['#f0d6e3', '#dcb3cb', '#c493b3', '#a77899', '#88607f', '#6a4964', '#4d334a'] },
  { name: 'Slate Purple', colors: ['#aba5bb', '#8c86a0', '#706984', '#59526b', '#473f57', '#363043'] },
  { name: 'Periwinkle & Indigo', colors: ['#d4d6ea', '#b4b8de', '#969ccd', '#7b82b3', '#616a95', '#495276', '#333b59'] },
  { name: 'Sky & Cerulean', colors: ['#c9ecf5', '#9ad3e5', '#72b8d4', '#589cbc', '#4780a0', '#386583', '#2a4b66'] },
  { name: 'Dusty Teal', colors: ['#86c4b8', '#64aca4', '#4c9491', '#3c7c82', '#2e6672', '#24515d'] },
  { name: 'Mint & Moss', colors: ['#d2ebd2', '#addbaa', '#93d273', '#73bb5c', '#529d55', '#3c7c49', '#2d5e40'] },
  { name: 'Olive & Sage', colors: ['#dee5cc', '#c0cba2', '#a3b07c', '#889460', '#6f794b', '#575f37', '#404625'] },
];

const ICONS = {
  fine: '<path d="M4 20l3-1 11-11-2-2L5 17z"/><path d="M14 6l2-2 4 4-2 2"/>',
  scatter: '<circle cx="6" cy="16" r="1.3"/><circle cx="11" cy="12" r="1"/><path d="M13 17l3-2"/><path d="M15 8l2 3 3 0"/><circle cx="19" cy="17" r="0.8"/><circle cx="8" cy="8" r="0.7"/>',
  fill: '<path d="M5 11l7-7 7 7-7 7z"/><path d="M5 11h14"/><path d="M20 15c0 2-1.2 3-1.2 3s-1.3-1-1.3-3 1.2-3 1.2-3 1.3 1 1.3 3z"/>',
  flat: '<path d="M14 4l6 6-7 7-6-6z"/><path d="M7 11c-2 1-3 3-3 6 3 0 5-1 6-3"/>',
  wash: '<path d="M12 3c3 4.5 6 8 6 11a6 6 0 0 1-12 0c0-3 3-6.5 6-11z"/><path d="M9 15a3 3 0 0 0 3 3"/>',
  erase: '<path d="M8 20h12"/><path d="M4 15l9-9 6 6-8 8H8z"/><path d="M9 10l6 6"/>',
  strokeErase: '<path d="M4 18c4-8 8-10 16-12"/><path d="M14 14l5 5M19 14l-5 5"/>',
  transform: '<path d="M5 9v10h10"/><path d="M5 9h4M15 19v-4"/><rect x="3.5" y="7.5" width="3" height="3"/><rect x="13.5" y="17.5" width="3" height="3"/><path d="M12 4a8 8 0 0 1 8 8"/><path d="M20 8v4h-4"/>',
  move: '<path d="M12 3v18M3 12h18"/><path d="M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/>',
  pick: '<path d="M14 6l4 4"/><path d="M16 4a2.1 2.1 0 0 1 3 3l-2 2-3-3z"/><path d="M14 8l-9 9-1 3 3-1 9-9"/>',
};

const STAB = [['lazy', 'Stabilizer', 0, 80, 1], ['smooth', 'Smoothing', 0, 1, 0.01]];
const TOOLS = {
  fine: { name: 'Fineliner', key: 'b', layer: 'ink', color: 'ink',
    opts: { size: 3, lazy: 14, smooth: 0.5 }, sliders: [['size', 'Size', 0.5, 24, 0.5], ...STAB] },
  scatter: { name: 'Detail Scatter', key: 'n', layer: 'ink', color: 'ink',
    opts: { size: 2.5, density: 1, lazy: 8, smooth: 0.3 },
    sliders: [['size', 'Size', 0.5, 12, 0.5], ['density', 'Density', 0.2, 3, 0.05], ...STAB] },
  fill: { name: 'Bucket Fill', key: 'g', layer: 'flat', color: 'paint',
    opts: { gap: 3, bleed: 2 }, sliders: [['gap', 'Gap close', 0, 12, 1], ['bleed', 'Bleed under ink', 0, 4, 1]] },
  flat: { name: 'Flat Brush', key: 'f', layer: 'flat', color: 'paint',
    opts: { size: 24, lazy: 6, smooth: 0.3, inside: false }, sliders: [['size', 'Size', 1, 300, 1], ...STAB] },
  wash: { name: 'Wash', key: 'w', layer: 'shade', color: 'paint',
    opts: { size: 90, opacity: 0.5, texture: 0.6, edges: 0.5, lazy: 0, smooth: 0.4, inside: false },
    sliders: [['size', 'Size', 5, 500, 1], ['opacity', 'Opacity', 0.05, 1, 0.01], ['texture', 'Mottling', 0, 1, 0.01],
      ['edges', 'Dried edges', 0, 1, 0.01], ...STAB] },
  erase: { name: 'Brush Eraser', key: 'e', layer: null,
    opts: { size: 20, lazy: 4, smooth: 0.2, inside: false }, sliders: [['size', 'Size', 1, 300, 1], ...STAB] },
  strokeErase: { name: 'Stroke Eraser', key: 'r', layer: 'ink',
    opts: { size: 10 }, sliders: [['size', 'Size', 2, 80, 1]] },
  move: { name: 'Move Set', key: 'v', opts: {}, sliders: [] },
  transform: { name: 'Transform', key: 't', opts: { scope: 'set' }, sliders: [] },
  pick: { name: 'Eyedropper', key: 'i', opts: {}, sliders: [] },
};
const TOOL_GROUPS = [['fine', 'scatter', 'strokeErase'], ['fill', 'flat', 'wash'], ['erase', 'move', 'transform', 'pick']];

// ---------------------------------------------------------------- state
const prefs = (() => { try { return JSON.parse(localStorage.getItem('sporeflow.prefs')) || {}; } catch { return {}; } })();
const savePrefs = () => {
  try {
    localStorage.setItem('sporeflow.prefs', JSON.stringify({
      tool: S.tool, colors: S.colors, opts: Object.fromEntries(Object.entries(TOOLS).map(([k, t]) => [k, t.opts])),
    }));
  } catch {}
};
if (prefs.opts) for (const k in prefs.opts) if (TOOLS[k]) Object.assign(TOOLS[k].opts, prefs.opts[k]);

const S = {
  doc: null,
  history: new SF.History(),
  tool: TOOLS[prefs.tool] ? prefs.tool : 'fine',
  colors: Object.assign({ ink: '#1d1b22', paint: '#93d273' }, prefs.colors),
  colorTarget: 'ink',
  activeSet: null,
  activeLayer: 'ink',
  zoom: 1, panX: 0, panY: 0,
  pointer: null,          // last pointer pos in screen px
  space: false,
  shift: false,
  lastEnd: null,          // where the last brush stroke ended {set, x, y} (set-local), for Shift+click lines
  action: null,           // current drag action
  live: null,             // in-progress stroke {set, layer, canvas, erase, alpha}
  xf: null,               // pending transform (Transform tool), previewed on the layers
  xfStale: true,          // rebuild the transform box from the set's content
  liveCanvas: null,
  viewDirty: true,
  lastAutosave: 0,
};
window.SporeFlow = S; // handy for console debugging

const view = $('#view');
const vctx = view.getContext('2d');
const stage = $('#stage');

const toast = (msg) => {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.h);
  toast.h = setTimeout(() => t.classList.remove('show'), 1800);
};

// ---------------------------------------------------------------- document
// Apply an edit and record it in the timelapse log.
const act = (ev) => {
  if (S.xf) settleXf(); // any other edit applies a pending transform first
  const res = SF.Actions.apply(S.doc, S.history, ev);
  if (res && !res.error) S.log.events.push(ev);
  S.xfStale = true;
  return res;
};

const setDocument = (doc, timelapse = null) => {
  S.doc = doc;
  S.liveCanvas = SF.makeCanvas(doc.width, doc.height);
  S.activeSet = doc.sets[doc.sets.length - 1] || null;
  S.history.clear();
  S.xf = null;
  S.xfStale = true;
  if (timelapse && timelapse.base) {
    S.log = timelapse;
    S.log.events.push({ t: 'session' });
  } else {
    S.log = { base: SF.IO.serialize(doc), events: [] };
  }
  fitView();
  syncSceneUI();
  renderSets();
  doc.changed();
};

const defaultDocument = (w = 1200, h = 1800) => {
  const doc = new SF.Document(w, h);
  const bg = doc.addSet('Background');
  bg.depth = 0.5;
  const mid = doc.addSet('Midground');
  mid.depth = 0.2;
  doc.addSet('Foreground');
  return doc;
};

// ---------------------------------------------------------------- viewport
const resizeView = () => {
  const dpr = window.devicePixelRatio || 1;
  const r = stage.getBoundingClientRect();
  view.width = Math.round(r.width * dpr);
  view.height = Math.round(r.height * dpr);
  S.viewDirty = true;
};
const fitView = () => {
  const r = stage.getBoundingClientRect();
  const d = S.doc;
  S.zoom = Math.min((r.width - 60) / d.width, (r.height - 60) / d.height);
  S.panX = (r.width - d.width * S.zoom) / 2;
  S.panY = (r.height - d.height * S.zoom) / 2;
  S.viewDirty = true;
};
const zoomAt = (factor, sx, sy) => {
  const z = SF.clamp(S.zoom * factor, 0.05, 32);
  const k = z / S.zoom;
  S.panX = sx - (sx - S.panX) * k;
  S.panY = sy - (sy - S.panY) * k;
  S.zoom = z;
  S.viewDirty = true;
};
const setZoom = (z) => {
  const r = stage.getBoundingClientRect();
  zoomAt(z / S.zoom, r.width / 2, r.height / 2);
};
const toDoc = (sx, sy) => ({ x: (sx - S.panX) / S.zoom, y: (sy - S.panY) / S.zoom });
const toLocal = (set, p) => ({ x: p.x - Math.round(set.ox), y: p.y - Math.round(set.oy) });

// ---------------------------------------------------------------- render loop
const drawView = () => {
  const dpr = window.devicePixelRatio || 1;
  const d = S.doc;
  vctx.setTransform(1, 0, 0, 1, 0, 0);
  vctx.fillStyle = '#1a1d21';
  vctx.fillRect(0, 0, view.width, view.height);
  vctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const w = d.width * S.zoom, h = d.height * S.zoom;
  vctx.fillStyle = 'rgba(0,0,0,.35)';
  vctx.fillRect(S.panX + 4, S.panY + 6, w, h);
  if (!d.sky.enabled) {
    // checkerboard behind transparent scenes
    vctx.save();
    vctx.beginPath();
    vctx.rect(S.panX, S.panY, w, h);
    vctx.clip();
    vctx.fillStyle = '#d8d8d8';
    vctx.fillRect(S.panX, S.panY, w, h);
    vctx.fillStyle = '#bcbcbc';
    const c = 12;
    for (let y = 0; y < h; y += c) for (let x = (Math.floor(y / c) % 2) * c; x < w; x += c * 2) vctx.fillRect(S.panX + x, S.panY + y, c, c);
    vctx.restore();
  }
  vctx.imageSmoothingEnabled = S.zoom < 2;
  vctx.imageSmoothingQuality = 'high';
  vctx.drawImage(d.scene, S.panX, S.panY, w, h);

  // move tool: show active set frame
  if (S.tool === 'move' && S.activeSet) {
    const s = S.activeSet;
    vctx.save();
    vctx.setLineDash([6, 4]);
    vctx.strokeStyle = 'rgba(127,192,180,.9)';
    vctx.strokeRect(S.panX + s.ox * S.zoom + 0.5, S.panY + s.oy * S.zoom + 0.5, w, h);
    vctx.restore();
  }
  if (S.tool === 'transform' && S.xf) drawXf();
  drawCursor();
};

const drawCursor = () => {
  const p = S.pointer;
  if (!p || S.space || S.action?.type === 'pan') return;
  const t = TOOLS[S.tool];
  vctx.save();
  const le = S.lastEnd;
  if (S.shift && !S.action && STRAIGHT_TOOLS.has(S.tool) && le && le.set === S.activeSet) {
    // Shift+click preview: dashed line from the last stroke's end
    vctx.strokeStyle = 'rgba(255,255,255,.6)';
    vctx.setLineDash([4, 4]);
    vctx.beginPath();
    vctx.moveTo((le.x + Math.round(le.set.ox)) * S.zoom + S.panX, (le.y + Math.round(le.set.oy)) * S.zoom + S.panY);
    vctx.lineTo(p.x, p.y);
    vctx.stroke();
    vctx.setLineDash([]);
  }
  if ('size' in t.opts) {
    let r = (t.opts.size / 2) * S.zoom;
    if (S.tool === 'strokeErase') r = t.opts.size; // screen px
    let cx = p.x, cy = p.y;
    const a = S.action;
    if (a?.rec) {
      // lazy-string: draw the string from pointer to the brush
      const set = a.set;
      cx = (a.rec.brush.x + Math.round(set.ox)) * S.zoom + S.panX;
      cy = (a.rec.brush.y + Math.round(set.oy)) * S.zoom + S.panY;
      vctx.strokeStyle = 'rgba(255,255,255,.35)';
      vctx.beginPath();
      vctx.moveTo(p.x, p.y);
      vctx.lineTo(cx, cy);
      vctx.stroke();
    } else if ((t.opts.lazy || 0) > 0) {
      vctx.strokeStyle = 'rgba(255,255,255,.12)';
      vctx.setLineDash([2, 4]);
      vctx.beginPath();
      vctx.arc(p.x, p.y, t.opts.lazy, 0, Math.PI * 2);
      vctx.stroke();
      vctx.setLineDash([]);
    }
    r = Math.max(r, 1.5);
    vctx.lineWidth = 1;
    vctx.strokeStyle = 'rgba(0,0,0,.6)';
    vctx.beginPath();
    vctx.arc(cx, cy, r + 1, 0, Math.PI * 2);
    vctx.stroke();
    vctx.strokeStyle = 'rgba(255,255,255,.85)';
    vctx.beginPath();
    vctx.arc(cx, cy, r, 0, Math.PI * 2);
    vctx.stroke();
  }
  vctx.restore();
};

const frame = () => {
  const d = S.doc;
  if (S.action?.redrawLive) { S.action.redrawLive(); S.action.redrawLive = null; }
  if (S.tool === 'transform' && !S.action) ensureXf();
  if (d.sceneDirty || S.live) {
    d.composeScene(S.live);
    S.viewDirty = true;
  }
  if (S.viewDirty) { drawView(); S.viewDirty = false; }
  maybeAutosave();
  requestAnimationFrame(frame);
};

const maybeAutosave = () => {
  const now = performance.now();
  if (S.action || S.xf?.previewed || now - S.lastAutosave < 15000) return;
  S.lastAutosave = now;
  if (S.doc.version === S.savedVersion) return;
  const v = S.doc.version;
  SF.IO.autosave(S.doc, S.log).then(() => { S.savedVersion = v; }).catch((e) => console.warn('autosave failed', e));
};

// ---------------------------------------------------------------- status
const updateStatus = (docPt) => {
  const d = S.doc;
  const set = S.activeSet;
  const parts = [`${Math.round(S.zoom * 100)}%`, `${d.width}×${d.height}`];
  if (docPt) parts.push(`${Math.round(docPt.x)}, ${Math.round(docPt.y)}`);
  if (set) parts.push(`${set.name} › ${SF.LAYER_INFO[S.activeLayer].label}`);
  if (S.tool === 'transform') {
    if (S.xf) parts.push(xfSummary(S.xf));
    parts.push('Drag inside to move · handles scale (Shift keep ratio, Alt from center) · drag outside to rotate (Shift 15°) · Enter apply · Esc cancel');
  } else parts.push('Space+drag pan · wheel zoom · 0 fit · [ ] size · right-click pick · Shift straight line');
  $('#status').textContent = parts.join('   ·   ');
};

// ---------------------------------------------------------------- tools
const toolLayer = (tool = S.tool) => TOOLS[tool].layer || S.activeLayer;

const requireSet = () => {
  const set = S.activeSet;
  if (!set) { toast('Add a layer set first'); return null; }
  if (!set.visible) { toast(`"${set.name}" is hidden`); return null; }
  return set;
};

const pressureOf = (e) => (e.pointerType === 'pen' ? SF.clamp(e.pressure || 0.5, 0.05, 1) : 0.5);

const clearLive = (rect) => {
  const c = S.liveCanvas.getContext('2d');
  if (rect) c.clearRect(rect.x, rect.y, rect.w, rect.h);
  else c.clearRect(0, 0, S.liveCanvas.width, S.liveCanvas.height);
};

// "Inside lines": the ink-enclosed region under the stroke's start point, using
// the bucket fill's gap/bleed. Returns {ev, reg}, null when off, or false (toasts)
// when the stroke can't start here.
const strokeRegion = (set, lp, opts) => {
  if (!opts.inside) return null;
  const { gap, bleed } = TOOLS.fill.opts;
  const reg = SF.Paint.regionCanvas(set, lp.x, lp.y, { gap, bleed });
  if (!reg) return false;
  if (reg.error) { toast('Inside lines: start the stroke inside an area, not on a line'); return false; }
  return { ev: { x: Math.floor(lp.x), y: Math.floor(lp.y), gap, bleed }, reg };
};

// Strokes that render their whole path each frame (ink, scatter, flat brush, eraser).
const beginPathStroke = (set, p, e, straight = false) => {
  const tool = S.tool;
  const o = TOOLS[tool].opts;
  const layer = toolLayer();
  const isInk = tool === 'fine' || tool === 'scatter';
  const rec = new SF.StrokeRecorder({
    lazy: (o.lazy || 0) / S.zoom,
    smooth: o.smooth || 0,
    size: o.size,
    pressureAmt: tool === 'fine' ? 0.6 : tool === 'scatter' ? 0.5 : 0.35,
    velocityAmt: tool === 'fine' ? 0.25 : 0,
    minDist: Math.max(0.35, 0.75 / S.zoom),
    straight,
  });
  const lp = toLocal(set, p);
  const region = layer === 'ink' ? null : strokeRegion(set, lp, o);
  if (region === false) return null;
  rec.begin(lp.x, lp.y, pressureOf(e), e.timeStamp);
  const erase = tool === 'erase';
  const op = isInk
    ? { type: 'ink', preset: tool === 'scatter' ? 'scatter' : 'fine', color: S.colors.ink, size: o.size, density: o.density, seed: (Math.random() * 2 ** 31) | 0, pts: rec.pts }
    : { type: 'erase', size: o.size, pts: rec.pts };
  S.live = { set, layer, canvas: S.liveCanvas, erase, alpha: 1 };
  let lastRect = null;
  const a = {
    type: 'stroke', set, rec, op,
    draw(final) {
      if (lastRect) clearLive(lastRect);
      const c = S.liveCanvas.getContext('2d');
      if (isInk) SF.Ink.drawOp(c, op, final, true);
      else SF.Actions.drawRasterStroke(c, op.pts, tool === 'flat' ? S.colors.paint : '#000');
      lastRect = SF.bboxRect(SF.Ink.opBBox(op), set.doc.width, set.doc.height, 4);
      if (region && lastRect) SF.Paint.clipToRegion(c, region.reg, lastRect);
    },
    move(p2, e2) {
      const l = toLocal(set, p2);
      if (rec.move(l.x, l.y, pressureOf(e2), e2.timeStamp, S.zoom)) a.redrawLive = () => a.draw(false);
    },
    end() {
      rec.end();
      rememberEnd(set, rec.pts);
      if (isInk || layer === 'ink') act({ t: 'ink', set: set.id, op });
      else {
        const ev = { t: 'raster', set: set.id, layer, erase, color: S.colors.paint, pts: op.pts };
        if (region) ev.region = region.ev;
        act(ev);
      }
      clearLive(lastRect);
      S.live = null;
    },
  };
  a.draw(false);
  return a;
};

// Wash: soft stamps accumulate into the live mask; texture is baked on release.
const beginWash = (set, p, e, straight = false) => {
  const o = TOOLS.wash.opts;
  const rec = new SF.StrokeRecorder({ lazy: o.lazy / S.zoom, smooth: o.smooth, size: o.size, minDist: 1, straight });
  const lp = toLocal(set, p);
  const region = strokeRegion(set, lp, o);
  if (region === false) return null;
  rec.begin(lp.x, lp.y, pressureOf(e), e.timeStamp);
  const ev = {
    t: 'wash', set: set.id, color: S.colors.paint, opacity: o.opacity, texture: o.texture, edges: o.edges,
    R: o.size / 2, stamps: [],
  };
  if (region) ev.region = region.ev;
  const stamp = SF.Actions.washStamp(ev.R, ev.color);
  const lc = S.liveCanvas.getContext('2d');
  const isPen = e.pointerType === 'pen';
  let done = 0, carry = 0;
  const spacing = Math.max(1, ev.R * 0.18);
  const put = (x, y, pr) => {
    const n = ev.stamps.length / 3;
    ev.stamps.push(x, y, stamp.width * (isPen ? 0.5 + pr : 1));
    SF.Actions.drawStamps(lc, stamp, ev.stamps, n, n + 1);
  };
  const flush = () => {
    const from = ev.stamps.length;
    flushStamps();
    if (region && ev.stamps.length > from) {
      const r = SF.Actions.stampRect(set.doc, ev.stamps.slice(from));
      if (r) SF.Paint.clipToRegion(lc, region.reg, r);
    }
  };
  const flushStamps = () => {
    const pts = rec.pts;
    if (done === 0) { put(pts[0], pts[1], rec.pressure); done = 3; }
    for (; done < pts.length; done += 3) {
      const x0 = pts[done - 3], y0 = pts[done - 2], x1 = pts[done], y1 = pts[done + 1];
      const len = Math.hypot(x1 - x0, y1 - y0);
      let t = spacing - carry;
      while (t <= len) {
        put(SF.lerp(x0, x1, t / len), SF.lerp(y0, y1, t / len), rec.pressure);
        t += spacing;
      }
      carry = len - (t - spacing);
    }
  };
  // Straight lines rewrite the whole path, so restamp from scratch.
  const restamp = () => {
    const r = SF.Actions.stampRect(set.doc, ev.stamps);
    if (r) clearLive(r);
    ev.stamps.length = 0;
    done = 0;
    carry = 0;
    flush();
  };
  S.live = { set, layer: 'shade', canvas: S.liveCanvas, erase: false, alpha: o.opacity * 0.85 };
  flush();
  const a = {
    type: 'stroke', set, rec,
    move(p2, e2) {
      const l = toLocal(set, p2);
      if (rec.move(l.x, l.y, pressureOf(e2), e2.timeStamp, S.zoom)) a.redrawLive = straight ? restamp : flush;
    },
    end() {
      rec.end();
      if (!straight) flush();
      rememberEnd(set, rec.pts);
      const rect = SF.Actions.stampRect(set.doc, ev.stamps);
      act(ev);
      if (rect) clearLive(rect);
      S.live = null;
    },
  };
  return a;
};

// Shift+drag: straight line from press to release. Shift+click (no drag):
// straight line from where the last brush stroke on this set ended.
const STRAIGHT_TOOLS = new Set(['fine', 'scatter', 'flat', 'erase', 'wash']);
const rememberEnd = (set, pts) => {
  const n = pts.length;
  if (n) S.lastEnd = { set, x: pts[n - 3], y: pts[n - 2] };
};
const beginStroke = (set, p, e, straight) =>
  (S.tool === 'wash' ? beginWash : beginPathStroke)(set, p, e, straight);
const beginStraight = (set, p, e) => {
  const sp0 = screenPt(e);
  const le = S.lastEnd && S.lastEnd.set === set ? S.lastEnd : null;
  let inner;
  return {
    type: 'straight', set,
    move(p2, e2) {
      if (inner !== undefined) { if (inner) inner.move(p2, e2); return; } // rest of a coalesced batch
      const sp = screenPt(e2);
      if (Math.hypot(sp.x - sp0.x, sp.y - sp0.y) < 4) return;
      // it's a drag: hand off to a real stroke anchored at the press point
      inner = beginStroke(set, p, e, true);
      S.action = inner;
      if (inner) inner.move(p2, e2);
    },
    end() {
      if (!le) { toast('Shift+click draws a line from the end of your last stroke'); return; }
      const from = { x: le.x + Math.round(set.ox), y: le.y + Math.round(set.oy) };
      const inner = beginStroke(set, from, e, true);
      if (!inner) return;
      inner.move(p, e);
      if (inner.redrawLive) inner.redrawLive();
      inner.end();
    },
  };
};

const beginStrokeErase = (set, p) => {
  const before = set.inkOps.slice();
  let last = toLocal(set, p);
  const hit = (l) => {
    const r = TOOLS.strokeErase.opts.size / S.zoom;
    const steps = Math.max(1, Math.ceil(Math.hypot(l.x - last.x, l.y - last.y) / Math.max(1, r / 2)));
    const keep = set.inkOps.filter((op) => {
      for (let i = 1; i <= steps; i++) {
        const x = SF.lerp(last.x, l.x, i / steps), y = SF.lerp(last.y, l.y, i / steps);
        if (SF.Ink.hitTest(op, x, y, r)) return false;
      }
      return true;
    });
    last = l;
    if (keep.length !== set.inkOps.length) {
      set.inkOps = keep;
      set.renderInk();
    }
  };
  hit(last);
  return {
    type: 'strokeErase', set,
    move(p2) { hit(toLocal(set, p2)); },
    end() {
      const kept = new Set(set.inkOps);
      const removed = [];
      before.forEach((op, i) => { if (!kept.has(op)) removed.push(i); });
      set.inkOps = before;
      if (removed.length) act({ t: 'strokeErase', set: set.id, removed });
      else set.renderInk();
    },
  };
};

const beginMove = (set, p) => {
  const ox = set.ox, oy = set.oy;
  return {
    type: 'move', set,
    move(p2) {
      set.ox = Math.round(ox + p2.x - p.x);
      set.oy = Math.round(oy + p2.y - p.y);
      set.doc.changed();
    },
    end() {
      const nx = set.ox, ny = set.oy;
      set.ox = ox; set.oy = oy;
      if (nx !== ox || ny !== oy) act({ t: 'move', set: set.id, ox: nx, oy: ny });
    },
  };
};

const doFill = (set, p) => {
  const o = TOOLS.fill.opts;
  const l = toLocal(set, p);
  const res = act({ t: 'fill', set: set.id, x: l.x, y: l.y, gap: o.gap, bleed: o.bleed, color: S.colors.paint });
  if (res && res.error) toast(res.error);
};

const pickColor = (p, target) => {
  const d = S.doc;
  const x = Math.floor(p.x), y = Math.floor(p.y);
  if (x < 0 || y < 0 || x >= d.width || y >= d.height) return;
  const px = SF.readPixels(d.scene, x, y, 1, 1).data;
  if (px[3] === 0) return;
  setColor(SF.rgbToHex(px[0], px[1], px[2]), target);
};

// ---------------------------------------------------------------- transform tool
// Rotate / scale / flip the active set (or just its selected layer). The pending
// transform is previewed on the layers from snapshots and logged as one 'transform'
// event when applied, so adjusting it back and forth never resamples twice.
// Ink points are mapped and keep their widths; Flat and Wash are resampled.
const XF_ID = [1, 0, 0, 1, 0, 0];
const xfLayers = () => (TOOLS.transform.opts.scope === 'layer' ? [S.activeLayer] : SF.LAYER_KEYS.slice());

// Set-local matrix: scale (sx, sy), then rotate, about the box center, then translate.
const xfMatrix = (x) => {
  const cs = Math.cos(x.rot), sn = Math.sin(x.rot);
  const m = [cs * x.sx, sn * x.sx, -sn * x.sy, cs * x.sy, 0, 0];
  m[4] = x.cx + x.tx - (m[0] * x.cx + m[2] * x.cy);
  m[5] = x.cy + x.ty - (m[1] * x.cx + m[3] * x.cy);
  // Snap flips and quarter turns to whole pixels so they stay lossless.
  const r = m.slice(0, 4).map((v) => (Math.abs(v) < 1e-9 ? 0 : Math.abs(Math.abs(v) - 1) < 1e-9 ? Math.sign(v) : v));
  if (r.every((v) => v === 0 || Math.abs(v) === 1)) return [...r, Math.round(m[4]), Math.round(m[5])];
  return m;
};
const xfIsIdentity = (m) => m.every((v, i) => v === XF_ID[i]);
const xfApplyPt = (m, px, py) => ({ x: m[0] * px + m[2] * py + m[4], y: m[1] * px + m[3] * py + m[5] });
const xfInvertPt = (m, px, py) => {
  const det = m[0] * m[3] - m[1] * m[2];
  const x = px - m[4], y = py - m[5];
  return { x: (m[3] * x - m[2] * y) / det, y: (m[0] * y - m[1] * x) / det };
};

const xfSummary = (x) => {
  let deg = Math.round((x.rot * 180) / Math.PI) % 360;
  if (deg > 180) deg -= 360;
  if (deg <= -180) deg += 360;
  return `rotate ${deg}° · scale ${Math.round(x.sx * 100)}% × ${Math.round(x.sy * 100)}%`;
};

const buildXf = () => {
  S.xf = null;
  const set = S.activeSet;
  if (!set || !set.visible) return;
  const layers = xfLayers();
  const b = SF.bboxEmpty();
  for (const key of layers) {
    if (key === 'ink') {
      for (const op of set.inkOps) {
        if (op.type !== 'ink') continue;
        for (let i = 0; i < op.pts.length; i += 3) SF.bboxAdd(b, op.pts[i], op.pts[i + 1], op.pts[i + 2] / 2);
      }
    } else {
      const r = SF.alphaBounds(set.layers[key].canvas);
      if (r) { SF.bboxAdd(b, r.x, r.y); SF.bboxAdd(b, r.x + r.w, r.y + r.h); }
    }
  }
  if (b.x0 > b.x1) return;
  const orig = { ink: set.inkOps.slice(), canvases: {} };
  for (const key of layers) {
    if (key === 'ink') continue;
    const c = SF.makeCanvas(S.doc.width, S.doc.height);
    c.getContext('2d').drawImage(set.layers[key].canvas, 0, 0);
    orig.canvases[key] = c;
  }
  S.xf = {
    set, layers, orig, previewed: false,
    cx: (b.x0 + b.x1) / 2, cy: (b.y0 + b.y1) / 2,
    hw: Math.max(0.5, (b.x1 - b.x0) / 2), hh: Math.max(0.5, (b.y1 - b.y0) / 2),
    sx: 1, sy: 1, rot: 0, tx: 0, ty: 0,
  };
};
const ensureXf = () => {
  if (!S.xfStale) return S.xf;
  S.xfStale = false;
  if (!S.xf) buildXf();
  S.viewDirty = true;
  updateStatus();
  return S.xf;
};

// Draw the layers through the current matrix, from the snapshots.
const previewXf = () => {
  const x = S.xf;
  if (!x) return;
  const m = xfMatrix(x), set = x.set;
  for (const key of x.layers) {
    if (key === 'ink') {
      set.inkOps = x.orig.ink.map((op) => SF.Ink.transformOp(op, m));
      set.renderInk();
    } else {
      SF.Actions.drawTransformed(set.layers[key].canvas, x.orig.canvases[key], m);
      set.touch(key);
    }
  }
  x.previewed = true;
  S.viewDirty = true;
  updateStatus();
};

// Put the layers back as they were, then (if `apply`) log the transform.
const settleXf = (apply = true) => {
  const x = S.xf;
  if (!x) return;
  S.xf = null;
  S.xfStale = true;
  S.viewDirty = true;
  if (x.previewed) {
    for (const key of x.layers) {
      if (key === 'ink') { x.set.inkOps = x.orig.ink.slice(); x.set.renderInk(); }
      else { SF.Actions.drawTransformed(x.set.layers[key].canvas, x.orig.canvases[key], XF_ID); x.set.touch(key); }
    }
  }
  const m = xfMatrix(x);
  if (apply && !xfIsIdentity(m) && S.doc.sets.includes(x.set)) {
    act({ t: 'transform', set: x.set.id, layers: x.layers, m });
    if (S.lastEnd?.set === x.set) S.lastEnd = null;
  }
  updateStatus();
};
const xfPending = () => !!S.xf && !xfIsIdentity(xfMatrix(S.xf));

// Button actions on the pending transform.
const xfEdit = (fn) => {
  const x = ensureXf();
  if (!x) { toast('Nothing to transform here'); return; }
  fn(x);
  previewXf();
};

const XF_HANDLES = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]];
const xfGeom = (x) => {
  const m = xfMatrix(x);
  const ox = Math.round(x.set.ox), oy = Math.round(x.set.oy);
  const at = (u, v) => {
    const p = xfApplyPt(m, x.cx + u * x.hw, x.cy + v * x.hh);
    return { x: (p.x + ox) * S.zoom + S.panX, y: (p.y + oy) * S.zoom + S.panY };
  };
  const c = at(0, 0), top = at(0, -1);
  let dx = top.x - c.x, dy = top.y - c.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) { dx = 0; dy = -1; } else { dx /= len; dy /= len; }
  return {
    m, c, top,
    corners: [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)],
    handles: XF_HANDLES.map(([u, v]) => ({ u, v, ...at(u, v) })),
    rot: { x: top.x + dx * 26, y: top.y + dy * 26 },
  };
};

const xfHit = (x, sp) => {
  const g = xfGeom(x);
  if (Math.hypot(sp.x - g.rot.x, sp.y - g.rot.y) <= 9) return { type: 'rotate' };
  for (const h of g.handles) if (Math.hypot(sp.x - h.x, sp.y - h.y) <= 8) return { type: 'scale', u: h.u, v: h.v, h, c: g.c };
  const d = toDoc(sp.x, sp.y);
  const l = xfInvertPt(g.m, d.x - Math.round(x.set.ox), d.y - Math.round(x.set.oy));
  if (Math.abs(l.x - x.cx) <= x.hw && Math.abs(l.y - x.cy) <= x.hh) return { type: 'move' };
  return { type: 'rotate' };
};

const XF_RESIZE = ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'];
const xfCursor = (hit) => {
  if (hit.type === 'move') return 'move';
  if (hit.type === 'rotate') return 'crosshair';
  const a = Math.atan2(hit.h.y - hit.c.y, hit.h.x - hit.c.x);
  return XF_RESIZE[((Math.round(a / (Math.PI / 4)) % 4) + 4) % 4];
};

const drawXf = () => {
  const g = xfGeom(S.xf);
  vctx.save();
  vctx.lineWidth = 1;
  vctx.strokeStyle = 'rgba(127,192,180,.95)';
  vctx.setLineDash([6, 4]);
  vctx.beginPath();
  g.corners.forEach((p, i) => (i ? vctx.lineTo(p.x, p.y) : vctx.moveTo(p.x, p.y)));
  vctx.closePath();
  vctx.stroke();
  vctx.setLineDash([]);
  vctx.beginPath();
  vctx.moveTo(g.top.x, g.top.y);
  vctx.lineTo(g.rot.x, g.rot.y);
  vctx.stroke();
  vctx.fillStyle = '#fff';
  vctx.strokeStyle = 'rgba(0,0,0,.7)';
  for (const h of g.handles) {
    vctx.fillRect(h.x - 4, h.y - 4, 8, 8);
    vctx.strokeRect(h.x - 4.5, h.y - 4.5, 9, 9);
  }
  vctx.beginPath();
  vctx.arc(g.rot.x, g.rot.y, 5, 0, Math.PI * 2);
  vctx.fill();
  vctx.stroke();
  vctx.restore();
};

const beginXf = (sp, p) => {
  const x = ensureXf();
  if (!x) { toast('Nothing to transform here'); return null; }
  const hit = xfHit(x, sp);
  const x0 = { sx: x.sx, sy: x.sy, rot: x.rot, tx: x.tx, ty: x.ty };
  const ox = Math.round(x.set.ox), oy = Math.round(x.set.oy);
  const C0 = { x: x.cx + x0.tx + ox, y: x.cy + x0.ty + oy }; // box center, doc coords
  const cs = Math.cos(x0.rot), sn = Math.sin(x0.rot);
  const a = {
    type: 'transform', set: x.set,
    move(p2, e2) {
      if (hit.type === 'move') {
        let dx = p2.x - p.x, dy = p2.y - p.y;
        if (e2.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
        x.tx = x0.tx + dx;
        x.ty = x0.ty + dy;
      } else if (hit.type === 'rotate') {
        let r = x0.rot + Math.atan2(p2.y - C0.y, p2.x - C0.x) - Math.atan2(p.y - C0.y, p.x - C0.x);
        if (e2.shiftKey) r = Math.round(r / (Math.PI / 12)) * (Math.PI / 12);
        x.rot = r;
      } else {
        // Scale so the dragged handle follows the pointer while the anchor (the
        // opposite handle, or the center with Alt) stays put. (ax, ay) and (dX, dY)
        // are box-space offsets from the center.
        const { u, v } = hit;
        const ax = e2.altKey ? 0 : -u * x.hw, ay = e2.altKey ? 0 : -v * x.hh;
        const dX = u * x.hw - ax, dY = v * x.hh - ay;
        const Ax = C0.x + cs * x0.sx * ax - sn * x0.sy * ay, Ay = C0.y + sn * x0.sx * ax + cs * x0.sy * ay;
        // pointer relative to the anchor, in the box's rotated frame
        const qx = p2.x - Ax, qy = p2.y - Ay;
        const wx = cs * qx + sn * qy, wy = -sn * qx + cs * qy;
        let sx = u ? wx / dX : x0.sx, sy = v ? wy / dY : x0.sy;
        if (e2.shiftKey) {
          const bx = x0.sx * dX, by = x0.sy * dY;
          const k = (wx * bx + wy * by) / (bx * bx + by * by);
          sx = x0.sx * k;
          sy = x0.sy * k;
        }
        const minS = (s) => (Math.abs(s) < 0.01 ? (s < 0 ? -0.01 : 0.01) : s);
        x.sx = minS(sx);
        x.sy = minS(sy);
        // keep the anchor fixed: center = anchor - R·S·a
        x.tx = Ax - (cs * x.sx * ax - sn * x.sy * ay) - x.cx - ox;
        x.ty = Ay - (sn * x.sx * ax + cs * x.sy * ay) - x.cy - oy;
      }
      a.redrawLive = previewXf;
    },
    end() {},
  };
  return a;
};

// ---------------------------------------------------------------- pointer input
const screenPt = (e) => {
  const r = view.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
};

view.addEventListener('pointerdown', (e) => {
  if (S.action) return;
  view.setPointerCapture(e.pointerId);
  const sp = screenPt(e);
  S.pointer = sp;
  if (e.button === 1 || (e.button === 0 && S.space)) {
    S.action = { type: 'pan', sx: sp.x, sy: sp.y, px: S.panX, py: S.panY };
    view.style.cursor = 'grabbing';
    return;
  }
  const p = toDoc(sp.x, sp.y);
  const tool = TOOLS[S.tool];
  if (e.button === 2 || (e.button === 0 && e.altKey) || S.tool === 'pick') {
    pickColor(p, tool.color || S.colorTarget);
    if (S.tool === 'pick') S.action = { type: 'pick', move: (p2) => pickColor(p2, S.colorTarget), end() {} };
    return;
  }
  if (e.button !== 0) return;
  const set = requireSet();
  if (!set) return;
  if (tool.layer && S.activeLayer !== tool.layer) { S.activeLayer = tool.layer; renderSets(); }
  if (e.shiftKey && STRAIGHT_TOOLS.has(S.tool)) { S.action = beginStraight(set, p, e); S.viewDirty = true; return; }
  switch (S.tool) {
    case 'fine': case 'scatter': case 'flat': case 'erase':
      S.action = beginPathStroke(set, p, e); break;
    case 'wash': S.action = beginWash(set, p, e); break;
    case 'strokeErase': S.action = beginStrokeErase(set, p); break;
    case 'move': S.action = beginMove(set, p); break;
    case 'transform': S.action = beginXf(sp, p); break;
    case 'fill': doFill(set, p); break;
  }
  S.viewDirty = true;
});

view.addEventListener('pointermove', (e) => {
  const sp = screenPt(e);
  S.pointer = sp;
  S.shift = e.shiftKey;
  S.viewDirty = true;
  const a = S.action;
  updateStatus(toDoc(sp.x, sp.y));
  if (!a) {
    if (S.tool === 'transform' && !S.space) view.style.cursor = S.xf ? xfCursor(xfHit(S.xf, sp)) : 'default';
    return;
  }
  if (a.type === 'pan') {
    S.panX = a.px + sp.x - a.sx;
    S.panY = a.py + sp.y - a.sy;
    return;
  }
  const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
  for (const ce of evs.length ? evs : [e]) {
    const csp = screenPt(ce);
    a.move(toDoc(csp.x, csp.y), ce);
  }
});

const endAction = (e) => {
  const a = S.action;
  if (!a) return;
  S.action = null;
  if (a.type === 'pan') updateCursor();
  else {
    if (a.redrawLive) a.redrawLive();
    a.end(e);
  }
  S.viewDirty = true;
};
view.addEventListener('pointerup', endAction);
view.addEventListener('pointercancel', endAction);
view.addEventListener('pointerleave', () => { if (!S.action) { S.pointer = null; S.viewDirty = true; } });
view.addEventListener('contextmenu', (e) => e.preventDefault());
view.addEventListener('wheel', (e) => {
  e.preventDefault();
  const sp = screenPt(e);
  const dy = e.deltaMode === 1 ? e.deltaY * 20 : e.deltaY;
  zoomAt(Math.pow(1.0015, -dy), sp.x, sp.y);
  updateStatus(toDoc(sp.x, sp.y));
}, { passive: false });

const updateCursor = () => {
  if (S.space) view.style.cursor = 'grab';
  else if ('size' in TOOLS[S.tool].opts) view.style.cursor = 'none';
  else if (S.tool === 'move') view.style.cursor = 'move';
  else if (S.tool === 'transform') view.style.cursor = 'default';
  else view.style.cursor = 'crosshair';
};

// ---------------------------------------------------------------- keyboard
const isTyping = () => {
  const a = document.activeElement;
  return a && (a.tagName === 'INPUT' && a.type !== 'range' && a.type !== 'checkbox' || a.tagName === 'TEXTAREA' || a.isContentEditable);
};
window.addEventListener('keydown', (e) => {
  if (e.key === 'Shift' && !S.shift) { S.shift = true; S.viewDirty = true; }
  if (isTyping()) return;
  const k = e.key.toLowerCase();
  const mod = e.ctrlKey || e.metaKey;
  if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (mod && k === 'y') { e.preventDefault(); redo(); return; }
  if (mod && k === 's') { e.preventDefault(); saveProject(); return; }
  if (mod && k === 'c' && !window.getSelection().toString()) { e.preventDefault(); copyImage(false); return; }
  if (mod && k === 'o') { e.preventDefault(); $('#fileOpen').click(); return; }
  if (mod) return;
  if (e.code === 'Space') {
    e.preventDefault();
    if (!S.space) { S.space = true; updateCursor(); S.viewDirty = true; }
    return;
  }
  if (k === '0') { fitView(); updateStatus(); return; }
  if (k === '1') { setZoom(1); updateStatus(); return; }
  if (k === '=' || k === '+') { setZoom(S.zoom * 1.25); updateStatus(); return; }
  if (k === '-') { setZoom(S.zoom / 1.25); updateStatus(); return; }
  if (k === '[' || k === ']') {
    const t = TOOLS[S.tool];
    const def = t.sliders.find((s) => s[0] === 'size');
    if (!def) return;
    const [, , min, max, step] = def;
    const up = k === ']';
    let v = Math.round((t.opts.size * (up ? 1.15 : 1 / 1.15)) / step) * step;
    if (v === t.opts.size) v += up ? step : -step;
    t.opts.size = SF.clamp(v, min, max);
    renderToolOpts();
    S.viewDirty = true;
    return;
  }
  if (S.tool === 'transform' && (e.key === 'Enter' || e.key === 'Escape')) {
    if (!S.action) settleXf(e.key === 'Enter');
    return;
  }
  if (k === 'l' && 'inside' in TOOLS[S.tool].opts) {
    const o = TOOLS[S.tool].opts;
    o.inside = !o.inside;
    renderToolOpts();
    savePrefs();
    toast(`Inside lines ${o.inside ? 'on' : 'off'}`);
    return;
  }
  for (const id in TOOLS) {
    if (TOOLS[id].key === k) { selectTool(id); return; }
  }
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'Space') { S.space = false; updateCursor(); S.viewDirty = true; }
  if (e.key === 'Shift') { S.shift = false; S.viewDirty = true; }
});
window.addEventListener('blur', () => { S.space = false; S.shift = false; updateCursor(); });

// ---------------------------------------------------------------- toolbar
const selectTool = (id) => {
  if (S.xf && id !== 'transform') settleXf();
  S.xfStale = true;
  S.tool = id;
  const t = TOOLS[id];
  if (t.layer && S.activeLayer !== t.layer) { S.activeLayer = t.layer; renderSets(); }
  if (t.color) setColorTarget(t.color);
  document.querySelectorAll('#tools button').forEach((b) => b.classList.toggle('on', b.dataset.tool === id));
  renderToolOpts();
  updateCursor();
  updateStatus();
  savePrefs();
  S.viewDirty = true;
};

const renderTools = () => {
  const box = $('#tools');
  box.innerHTML = '';
  TOOL_GROUPS.forEach((g, gi) => {
    if (gi) box.append(el('div', { className: 'sep' }));
    for (const id of g) {
      const t = TOOLS[id];
      const b = el('button', { title: `${t.name} (${t.key.toUpperCase()})` });
      b.dataset.tool = id;
      b.innerHTML = `<svg viewBox="0 0 24 24">${ICONS[id]}</svg>`;
      b.onclick = () => selectTool(id);
      box.append(b);
    }
  });
};

const fmt = (v, step) => (step < 1 ? (+v).toFixed(step < 0.1 ? 2 : 1) : String(Math.round(v)));

const renderToolOpts = () => {
  const box = $('#toolopts');
  const t = TOOLS[S.tool];
  box.innerHTML = '';
  box.append(el('span', { className: 'tname', textContent: t.name }));
  if ('inside' in t.opts) {
    const input = el('input', { type: 'checkbox', checked: t.opts.inside });
    input.onchange = () => { t.opts.inside = input.checked; input.blur(); savePrefs(); };
    box.append(el('label', { className: 'check', title: 'Keep the stroke inside the ink-enclosed area it starts in, like a bucket fill (L)' },
      input, 'Inside lines'));
  }
  for (const [key, label, min, max, step] of t.sliders) {
    const input = el('input', { type: 'range', min, max, step, value: t.opts[key] });
    const out = el('output', { textContent: fmt(t.opts[key], step) });
    input.oninput = () => {
      t.opts[key] = +input.value;
      out.textContent = fmt(input.value, step);
      S.viewDirty = true;
    };
    input.onchange = () => { input.blur(); savePrefs(); };
    box.append(el('label', {}, label, input, out));
  }
  if (S.tool === 'move') {
    const b = el('button', { textContent: 'Reset position' });
    b.onclick = () => {
      const s = S.activeSet;
      if (s && (s.ox || s.oy)) act({ t: 'move', set: s.id, ox: 0, oy: 0 });
    };
    box.append(b);
  }
  if (S.tool === 'transform') {
    const scope = el('select', { title: 'Transform the whole set, or only its selected layer' });
    for (const [v, label] of [['set', 'Set'], ['layer', 'Layer']]) {
      scope.append(el('option', { value: v, textContent: label, selected: t.opts.scope === v }));
    }
    scope.onchange = () => {
      settleXf();
      t.opts.scope = scope.value;
      scope.blur();
      savePrefs();
    };
    const btn = (label, title, fn) => {
      const b = el('button', { textContent: label, title });
      b.onclick = () => { b.blur(); fn(); };
      return b;
    };
    const apply = btn('Apply', 'Apply the transform (Enter)', () => settleXf());
    apply.className = 'accent';
    box.append(scope, el('div', { className: 'btn-row' },
      btn('⇋', 'Flip horizontally', () => xfEdit((x) => { x.rot = -x.rot; x.sx = -x.sx; })),
      btn('⇵', 'Flip vertically', () => xfEdit((x) => { x.rot = -x.rot; x.sy = -x.sy; })),
      btn('⟲', 'Rotate 90° counter-clockwise', () => xfEdit((x) => { x.rot -= Math.PI / 2; })),
      btn('⟳', 'Rotate 90° clockwise', () => xfEdit((x) => { x.rot += Math.PI / 2; }))),
    el('div', { className: 'btn-row' },
      btn('Reset', 'Discard the pending transform (Esc)', () => settleXf(false)), apply));
  }
  if (S.tool === 'erase') box.append(el('span', { className: 'tname', textContent: '→ erases the selected layer' }));
  if (S.tool === 'fill') box.append(el('span', { className: 'tname', textContent: 'reads this set’s ink as walls' }));
};

// With a transform pending, undo/redo just discard it.
const undo = () => { if (S.action) return; if (xfPending()) settleXf(false); else act({ t: 'undo' }); };
const redo = () => { if (S.action) return; if (xfPending()) settleXf(false); else act({ t: 'redo' }); };
// Any history change may add/remove sets: keep the selection valid and refresh the panel.
S.history.onChange = () => {
  $('#btnUndo').disabled = !S.history.canUndo;
  $('#btnRedo').disabled = !S.history.canRedo;
  if (!S.doc) return;
  if (!S.doc.sets.includes(S.activeSet)) S.activeSet = S.doc.sets[S.doc.sets.length - 1] || null;
  renderSets();
  updateStatus();
};
$('#btnUndo').onclick = undo;
$('#btnRedo').onclick = redo;

// ---------------------------------------------------------------- colors
const setColorTarget = (target) => {
  S.colorTarget = target;
  $('#swInk').classList.toggle('on', target === 'ink');
  $('#swPaint').classList.toggle('on', target === 'paint');
  $('#customColor').value = S.colors[target];
  markPalette();
};
const setColor = (hex, target = S.colorTarget) => {
  S.colors[target] = hex;
  $('#swInk i').style.background = S.colors.ink;
  $('#swPaint i').style.background = S.colors.paint;
  if (target === S.colorTarget) $('#customColor').value = hex;
  markPalette();
  savePrefs();
};
const markPalette = () => {
  const cur = S.colors[S.colorTarget].toLowerCase();
  document.querySelectorAll('#palette .pal-row button').forEach((b) => b.classList.toggle('on', b.dataset.c === cur));
};
const renderPalette = () => {
  const box = $('#palette');
  box.innerHTML = '';
  for (const g of PALETTE) {
    const row = el('div', { className: 'pal-row' });
    for (const c of g.colors) {
      const b = el('button', { title: c });
      b.dataset.c = c.toLowerCase();
      b.style.background = c;
      b.onclick = () => setColor(c);
      row.append(b);
    }
    box.append(el('div', { className: 'pal-group' }, el('div', { className: 'pname', textContent: g.name }), row));
  }
};
$('#swInk').onclick = () => setColorTarget('ink');
$('#swPaint').onclick = () => setColorTarget('paint');
$('#customColor').oninput = (e) => setColor(e.target.value);

// ---------------------------------------------------------------- layer sets panel
// Property edits preview live while dragging and are logged once on release.
const prop = (set, key, value) => act({ t: 'prop', set: set ? set.id : undefined, key, value });

const slider = (label, value, min, max, step, onInput, onCommit) => {
  const input = el('input', { type: 'range', min, max, step, value });
  const out = el('output', { textContent: fmt(value, step) });
  input.oninput = () => { out.textContent = fmt(input.value, step); onInput(+input.value); };
  input.onchange = () => { input.blur(); onCommit(+input.value); };
  return el('label', { className: 'slider' }, label, input, out);
};
const EYE_SVG = '<svg viewBox="0 0 24 24"><path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="2.8"/><path class="slash" d="M4 4l16 16"/></svg>';
const eye = (checked, onChange) => {
  const input = el('input', { type: 'checkbox', checked });
  input.onchange = () => onChange(input.checked);
  const icon = el('span');
  icon.innerHTML = EYE_SVG;
  const l = el('label', { className: 'eye', title: 'Show / hide' }, input, icon);
  l.onclick = (e) => e.stopPropagation();
  return l;
};

const selectSet = (set) => {
  if (S.activeSet === set) return;
  settleXf();
  S.activeSet = set;
  renderSets();
  updateStatus();
  S.viewDirty = true;
};

const startRename = (set, nameEl) => {
  const input = el('input', { value: set.name });
  nameEl.replaceChildren(input);
  input.focus();
  input.select();
  let finished = false;
  const done = (commit) => {
    if (finished) return;
    finished = true;
    const v = input.value.trim();
    if (commit && v && v !== set.name) prop(set, 'name', v);
    renderSets();
  };
  input.onkeydown = (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') done(true);
    if (e.key === 'Escape') done(false);
  };
  input.onblur = () => done(true);
};

const BLENDS = [['multiply', 'multiply'], ['source-over', 'normal'], ['overlay', 'overlay'], ['soft-light', 'soft-light'], ['screen', 'screen'], ['color', 'color']];

const renderSets = () => {
  const box = $('#sets');
  box.innerHTML = '';
  const doc = S.doc;
  for (let i = doc.sets.length - 1; i >= 0; i--) {
    const set = doc.sets[i];
    const active = set === S.activeSet;
    const card = el('div', { className: 'set' + (active ? ' active' : '') });
    const name = el('span', { className: 'name', textContent: set.name, title: 'Double-click to rename' });
    name.ondblclick = (e) => { e.stopPropagation(); startRename(set, name); };
    const head = el('div', { className: 'set-head' },
      eye(set.visible, (v) => prop(set, 'visible', v)),
      name,
      el('span', { className: 'tag', textContent: set.depth > 0 ? `depth ${Math.round(set.depth * 100)}%` : '' }));
    head.onclick = () => selectSet(set);
    card.append(head);
    if (active) {
      const subs = el('div', { className: 'sublayers' });
      for (const key of SF.LAYER_KEYS) {
        const L = set.layers[key];
        let blend;
        if (key === 'shade') {
          blend = el('select', { title: 'Shade blend (clipped to Flat)' });
          for (const [v, label] of BLENDS) blend.append(el('option', { value: v, textContent: label, selected: set.shadeBlend === v }));
          blend.onclick = (e) => e.stopPropagation();
          blend.onchange = () => { prop(set, 'shadeBlend', blend.value); blend.blur(); };
        } else blend = el('span', { className: 'blend', textContent: SF.LAYER_INFO[key].blend + (key === 'ink' ? ' 🔒' : '') });
        const op = el('input', { type: 'range', min: 0, max: 1, step: 0.01, value: L.opacity, title: 'Opacity' });
        op.onclick = (e) => e.stopPropagation();
        op.oninput = () => { L.opacity = +op.value; set.touch(); };
        op.onchange = () => { op.blur(); prop(set, `layers.${key}.opacity`, +op.value); };
        const row = el('div', { className: 'sub' + (S.activeLayer === key ? ' on' : '') },
          eye(L.visible, (v) => prop(set, `layers.${key}.visible`, v)),
          el('span', { textContent: SF.LAYER_INFO[key].label }), blend, op);
        row.onclick = () => {
          if (S.activeLayer !== key && TOOLS.transform.opts.scope === 'layer') settleXf();
          S.activeLayer = key;
          const t = TOOLS[S.tool];
          if (t.layer && t.layer !== key) selectTool(key === 'ink' ? 'fine' : key === 'flat' ? 'fill' : 'wash');
          renderSets();
          updateStatus();
        };
        subs.append(row);
      }
      card.append(subs);
      const tag = head.querySelector('.tag');
      card.append(el('div', { className: 'props' },
        slider('Set opacity', set.opacity, 0, 1, 0.01, (v) => { set.opacity = v; doc.changed(); }, (v) => prop(set, 'opacity', v)),
        slider('Atmospheric depth', set.depth, 0, 1, 0.01, (v) => {
          set.depth = v; set.dirty = true; doc.changed();
          tag.textContent = v > 0 ? `depth ${Math.round(v * 100)}%` : '';
        }, (v) => prop(set, 'depth', v)),
        slider('Pigment mottle', set.mottle, 0, 1, 0.01, (v) => { set.mottle = v; set.touch(); }, (v) => prop(set, 'mottle', v))));
      const exp = el('button', { textContent: 'Export set PNG' });
      exp.onclick = () => exportSet(set);
      const clr = el('button', { textContent: 'Clear layer', title: 'Clear the selected layer of this set' });
      clr.onclick = () => act({ t: 'clear', set: set.id, layer: S.activeLayer });
      card.append(el('div', { className: 'set-actions' }, exp, clr));
    }
    box.append(card);
  }
};

// After adding/duplicating, select the new set (onChange would otherwise keep the old one).
const selectById = (id) => {
  S.activeSet = SF.Actions.byId(S.doc, id) || S.activeSet;
  renderSets();
  updateStatus();
};
$('#setAdd').onclick = () => {
  const doc = S.doc;
  const index = S.activeSet ? doc.sets.indexOf(S.activeSet) + 1 : doc.sets.length;
  const id = SF.uid();
  act({ t: 'addSet', id, name: `Set ${doc.sets.length + 1}`, index });
  selectById(id);
  startRename(S.activeSet, document.querySelector('#sets .set.active .name'));
};
$('#setDup').onclick = () => {
  const src = S.activeSet;
  if (!src) return;
  const id = SF.uid();
  act({ t: 'dupSet', src: src.id, id, index: S.doc.sets.indexOf(src) + 1 });
  selectById(id);
};
$('#setDel').onclick = () => {
  const set = S.activeSet;
  if (!set) return;
  const i = S.doc.sets.indexOf(set);
  S.activeSet = S.doc.sets[i + 1] || S.doc.sets[i - 1] || null;
  act({ t: 'delSet', set: set.id });
  toast(`Deleted "${set.name}" (Ctrl+Z to restore)`);
};
$('#setUp').onclick = () => S.activeSet && act({ t: 'reorder', set: S.activeSet.id, dir: 1 });
$('#setDown').onclick = () => S.activeSet && act({ t: 'reorder', set: S.activeSet.id, dir: -1 });

// ---------------------------------------------------------------- scene settings
const syncSceneUI = () => {
  const d = S.doc;
  $('#skyOn').checked = d.sky.enabled;
  $('#skyTop').value = d.sky.top;
  $('#skyBottom').value = d.sky.bottom;
  $('#mistColor').value = d.mist;
  const g = $('#grain');
  g.value = d.grain;
  g.nextElementSibling.textContent = fmt(d.grain, 0.01);
};
$('#skyOn').onchange = (e) => prop(null, 'sky.enabled', e.target.checked);
$('#skyTop').oninput = (e) => { S.doc.sky.top = e.target.value; S.doc.renderSky(); };
$('#skyTop').onchange = (e) => prop(null, 'sky.top', e.target.value);
$('#skyBottom').oninput = (e) => { S.doc.sky.bottom = e.target.value; S.doc.renderSky(); };
$('#skyBottom').onchange = (e) => prop(null, 'sky.bottom', e.target.value);
$('#mistColor').oninput = (e) => { S.doc.mist = e.target.value; S.doc.markAllDirty(); };
$('#mistColor').onchange = (e) => prop(null, 'mist', e.target.value);
$('#grain').oninput = (e) => {
  S.doc.grain = +e.target.value;
  e.target.nextElementSibling.textContent = fmt(S.doc.grain, 0.01);
  S.doc.changed();
};
$('#grain').onchange = (e) => { e.target.blur(); prop(null, 'grain', +e.target.value); };

// ---------------------------------------------------------------- file / export
const projectName = () => S.projectName || 'scene';
const saveProject = () => {
  settleXf();
  SF.IO.saveFile(S.doc, S.log, projectName());
  toast('Project saved');
};
const exportSet = async (set) => {
  settleXf();
  if (!(await SF.IO.exportSetPNG(S.doc, set))) toast(`"${set.name}" is empty`);
};
const copyImage = async (setOnly) => {
  settleXf();
  try {
    if (setOnly) {
      const set = S.activeSet;
      if (!set) return;
      if (await SF.IO.copySet(S.doc, set)) toast(`Copied "${set.name}" to clipboard`);
      else toast(`"${set.name}" is empty`);
    } else {
      await SF.IO.copyScene(S.doc);
      toast('Copied scene to clipboard');
    }
  } catch (err) {
    console.error(err);
    toast('Copy failed: ' + err.message);
  }
};
$('#btnCopy').onclick = (e) => copyImage(e.shiftKey);
$('#btnSave').onclick = saveProject;
$('#btnOpen').onclick = () => $('#fileOpen').click();
$('#fileOpen').onchange = async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    const { doc, timelapse } = await SF.IO.openFile(f);
    setDocument(doc, timelapse);
    S.projectName = f.name.replace(/\.sporeflow\.json$|\.json$/i, '');
    toast(`Opened ${f.name}`);
  } catch (err) {
    console.error(err);
    toast('Could not open: ' + err.message);
  }
};
$('#btnExport').onclick = (e) => { e.stopPropagation(); $('#exportMenu').classList.toggle('open'); };
document.addEventListener('click', () => $('#exportMenu').classList.remove('open'));
$('#exportMenu').onclick = async (e) => {
  const kind = e.target.dataset.export;
  if (!kind) return;
  $('#exportMenu').classList.remove('open');
  settleXf();
  if (kind !== 'video') toast('Exporting…');
  if (kind === 'png') await SF.IO.exportPNG(S.doc, projectName());
  if (kind === 'set') { if (S.activeSet) await exportSet(S.activeSet); }
  if (kind === 'zip') await SF.IO.exportZip(S.doc, projectName());
  if (kind === 'video') openVideoDialog();
};

// ---------------------------------------------------------------- timelapse video
const vdlg = $('#videoDialog');
let videoJob = null;
const videoInfo = () => {
  const n = S.log.events.filter((e) => !['prop', 'session'].includes(e.t)).length;
  $('#vInfo').textContent = `${n} recorded actions` + (n ? '' : ' — paint something first');
};
const openVideoDialog = () => {
  videoInfo();
  $('#vDur').value = SF.clamp(Math.round(S.log.events.length / 6), 10, 60);
  $('#vDur').nextElementSibling.textContent = $('#vDur').value + 's';
  $('#vProgress').value = 0;
  $('#vPreview').replaceChildren();
  $('#vStatus').textContent = SF.Timelapse.supportedMime() ? '' : 'This browser cannot record video (try Chrome or Edge).';
  $('#vRender').disabled = false;
  vdlg.showModal();
};
$('#vDur').oninput = (e) => { e.target.nextElementSibling.textContent = e.target.value + 's'; };
$('#vCancel').onclick = () => {
  if (videoJob) videoJob.abort();
  else vdlg.close();
};
$('#vRender').onclick = async () => {
  $('#vRender').disabled = true;
  $('#vStatus').textContent = 'Rendering — keep this tab visible…';
  const ctrl = new AbortController();
  videoJob = ctrl;
  try {
    const { blob, ext } = await SF.Timelapse.render({
      log: S.log,
      duration: +$('#vDur').value,
      maxSize: +$('#vSize').value,
      hideUndone: $('#vSkipUndone').checked,
      preview: $('#vPreview'),
      signal: ctrl.signal,
      onProgress: (f) => { $('#vProgress').value = f; },
    });
    SF.download(blob, SF.safeName(projectName()) + '_timelapse.' + ext);
    $('#vStatus').textContent = `Done — saved ${(blob.size / 1e6).toFixed(1)} MB .${ext}`;
  } catch (err) {
    if (ctrl.signal.aborted) $('#vStatus').textContent = 'Cancelled';
    else { console.error(err); $('#vStatus').textContent = 'Failed: ' + err.message; }
  }
  videoJob = null;
  $('#vRender').disabled = false;
};

const dlg = $('#newDialog');
$('#btnNew').onclick = () => {
  $('#newW').value = S.doc.width;
  $('#newH').value = S.doc.height;
  dlg.showModal();
};
dlg.querySelectorAll('[data-wh]').forEach((b) => {
  b.onclick = () => { const [w, h] = b.dataset.wh.split('x'); $('#newW').value = w; $('#newH').value = h; };
});
dlg.addEventListener('close', () => {
  if (dlg.returnValue !== 'ok') return;
  const w = SF.clamp(+$('#newW').value | 0, 64, 4096), h = SF.clamp(+$('#newH').value | 0, 64, 4096);
  S.projectName = null;
  setDocument(defaultDocument(w, h));
});

// ---------------------------------------------------------------- boot
const boot = async () => {
  SF.initTextures();
  $('#skyCard .eye span').innerHTML = EYE_SVG;
  renderTools();
  renderPalette();
  resizeView();
  new ResizeObserver(() => resizeView()).observe(stage);
  let saved = null;
  try { saved = await SF.IO.loadAutosave(); } catch (e) { console.warn('no autosave', e); }
  if (saved) setDocument(saved.doc, saved.timelapse);
  else setDocument(defaultDocument());
  S.savedVersion = S.doc.version;
  if (saved) toast('Restored your last session');
  setColor(S.colors.ink, 'ink');
  setColor(S.colors.paint, 'paint');
  selectTool(S.tool);
  requestAnimationFrame(frame);
};
boot();
})();
