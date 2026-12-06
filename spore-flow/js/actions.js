// Every document edit is an event applied through SF.Actions.apply().
// The app logs these events, which makes the timelapse replay exact:
// replaying the log on the base snapshot re-runs the same code paths.
//
// Event shapes (set = LayerSet id):
//   {t:'ink', set, op}                         fineliner / scatter / ink brush-erase
//   {t:'raster', set, layer, erase, color, pts, region?} flat brush / eraser on flat or shade
//   {t:'wash', set, color, opacity, texture, edges, R, stamps:[x,y,size,...], region?}
//     region = {x, y, gap, bleed}: "Inside lines" — clip the stroke to the ink-enclosed
//     region around (x, y), found exactly like a bucket fill.
//   {t:'fill', set, x, y, gap, bleed, color}
//   {t:'strokeErase', set, removed:[opIndex,...]}
//   {t:'clear', set, layer}
//   {t:'move', set, ox, oy}
//   {t:'transform', set, layers:['ink',...], m:[a,b,c,d,e,f]}  affine transform (set-local coords);
//     ink points are mapped (widths kept), raster layers are resampled
//   {t:'addSet', id, name, index} {t:'dupSet', src, id, index} {t:'delSet', set} {t:'reorder', set, dir}
//   {t:'prop', set?, key:'a.b.c', value}       property change (no undo)
//   {t:'undo'} {t:'redo'} {t:'session'}        session = history was cleared (project reopened)
'use strict';

SF.Actions = {};

SF.Actions.byId = (doc, id) => doc.sets.find((s) => s.id === id);

SF.Actions.drawRasterStroke = (ctx, pts, color) => {
  ctx.save();
  ctx.fillStyle = ctx.strokeStyle = color;
  SF.Ink.drawVarLine(ctx, SF.Ink.smooth(pts), 0, 0);
  ctx.restore();
};

// Clip a stroke drawn in `ctx` (within `rect`) to the event's region, if any.
SF.Actions.clipRegion = (set, ctx, ev, rect) => {
  if (!ev.region) return;
  const r = ev.region;
  const reg = SF.Paint.regionCanvas(set, r.x, r.y, { gap: r.gap, bleed: r.bleed });
  if (reg && !reg.error) SF.Paint.clipToRegion(ctx, reg, rect);
  else ctx.clearRect(rect.x, rect.y, rect.w, rect.h); // start point is now on a line: paint nothing
};

SF.Actions.rasterRect = (doc, pts) => SF.bboxRect(SF.Ink.opBBox({ pts }), doc.width, doc.height, 4);

// Soft round wash stamp (cached by radius+color).
let stampCache = null;
SF.Actions.washStamp = (R, color) => {
  const key = R + color;
  if (stampCache && stampCache.key === key) return stampCache.canvas;
  const size = Math.ceil(R * 2) + 2;
  const c = SF.makeCanvas(size, size);
  const x = c.getContext('2d');
  const g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, R);
  const [r, gg, b] = SF.hexToRgb(color);
  g.addColorStop(0, `rgba(${r},${gg},${b},1)`);
  g.addColorStop(0.45, `rgba(${r},${gg},${b},0.9)`);
  g.addColorStop(1, `rgba(${r},${gg},${b},0)`);
  x.fillStyle = g;
  x.fillRect(0, 0, size, size);
  stampCache = { key, canvas: c };
  return c;
};
SF.Actions.drawStamps = (ctx, stamp, stamps, from, to) => {
  ctx.globalAlpha = 0.22;
  for (let i = from; i < to; i++) {
    const x = stamps[i * 3], y = stamps[i * 3 + 1], sz = stamps[i * 3 + 2];
    ctx.drawImage(stamp, x - sz / 2, y - sz / 2, sz, sz);
  }
  ctx.globalAlpha = 1;
};
SF.Actions.stampRect = (doc, stamps) => {
  const b = SF.bboxEmpty();
  for (let i = 0; i < stamps.length; i += 3) SF.bboxAdd(b, stamps[i], stamps[i + 1], stamps[i + 2] / 2);
  return SF.bboxRect(b, doc.width, doc.height, 2);
};

// Draw `src` into `dst` through matrix m. Axis-aligned unit matrices (flips, 90°
// turns, whole-pixel moves) are drawn without smoothing, so they stay lossless.
SF.Actions.drawTransformed = (dst, src, m) => {
  const c = dst.getContext('2d');
  c.save();
  c.globalCompositeOperation = 'copy';
  c.globalAlpha = 1;
  c.setTransform(...m);
  c.imageSmoothingEnabled = !SF.Actions.isPixelExact(m);
  c.imageSmoothingQuality = 'high';
  c.drawImage(src, 0, 0);
  c.restore();
};
SF.Actions.isPixelExact = (m) =>
  m.slice(0, 4).every((v) => v === 0 || Math.abs(v) === 1) && Number.isInteger(m[4]) && Number.isInteger(m[5]);

const insertSet = (doc, set, index) => {
  doc.sets.splice(index, 0, set);
  set.dirty = set.paintDirty = true;
  doc.changed();
};
const removeSet = (doc, set) => {
  const i = doc.sets.indexOf(set);
  doc.sets.splice(i, 1);
  doc.changed();
  return i;
};
const setPath = (obj, path, value) => {
  const keys = path.split('.');
  const last = keys.pop();
  for (const k of keys) obj = obj[k];
  obj[last] = value;
};

// Returns a truthy result on success (fill may return {error}), falsy if nothing happened.
SF.Actions.apply = (doc, history, ev) => {
  const set = ev.set ? SF.Actions.byId(doc, ev.set) : null;
  if (ev.set && !set) return false;
  const W = doc.width, H = doc.height;
  switch (ev.t) {
    case 'ink': {
      const before = set.inkOps.slice();
      set.inkOps.push(ev.op);
      SF.Ink.drawOp(set.ctx('ink'), ev.op, true);
      set.touch('ink');
      history.push(SF.inkOpsEntry(set, before, set.inkOps.slice()));
      return true;
    }
    case 'raster': {
      const rect = SF.Actions.rasterRect(doc, ev.pts);
      if (!rect) return false;
      const tc = doc.scratchA.getContext('2d');
      tc.clearRect(rect.x, rect.y, rect.w, rect.h);
      SF.Actions.drawRasterStroke(tc, ev.pts, ev.erase ? '#000' : ev.color);
      SF.Actions.clipRegion(set, tc, ev, rect);
      const patch = SF.rasterPatch(set, ev.layer, rect);
      const c = set.ctx(ev.layer);
      c.globalCompositeOperation = ev.erase ? 'destination-out' : 'source-over';
      c.drawImage(doc.scratchA, rect.x, rect.y, rect.w, rect.h, rect.x, rect.y, rect.w, rect.h);
      c.globalCompositeOperation = 'source-over';
      set.touch(ev.layer);
      history.push(patch.finish());
      return true;
    }
    case 'wash': {
      const rect = SF.Actions.stampRect(doc, ev.stamps);
      if (!rect) return false;
      const tc = doc.scratchA.getContext('2d');
      tc.clearRect(rect.x, rect.y, rect.w, rect.h);
      SF.Actions.drawStamps(tc, SF.Actions.washStamp(ev.R, ev.color), ev.stamps, 0, ev.stamps.length / 3);
      SF.Actions.clipRegion(set, tc, ev, rect);
      const patch = SF.rasterPatch(set, 'shade', rect);
      SF.Paint.commitWash(set, doc.scratchA, rect, ev);
      history.push(patch.finish());
      return true;
    }
    case 'fill': {
      let patch = null;
      const res = SF.Paint.bucketFill(set, ev.x, ev.y, {
        gap: ev.gap, bleed: ev.bleed, color: ev.color,
        beforeWrite: (r) => { patch = SF.rasterPatch(set, 'flat', r); },
      });
      if (res && !res.error) history.push(patch.finish());
      return res;
    }
    case 'strokeErase': {
      const before = set.inkOps.slice();
      const rm = new Set(ev.removed);
      set.inkOps = before.filter((_, i) => !rm.has(i));
      set.renderInk();
      history.push(SF.inkOpsEntry(set, before, set.inkOps.slice()));
      return true;
    }
    case 'clear': {
      if (ev.layer === 'ink') {
        const before = set.inkOps.slice();
        set.inkOps = [];
        set.renderInk();
        history.push(SF.inkOpsEntry(set, before, []));
      } else {
        const patch = SF.rasterPatch(set, ev.layer, { x: 0, y: 0, w: W, h: H });
        set.ctx(ev.layer).clearRect(0, 0, W, H);
        set.touch(ev.layer);
        history.push(patch.finish());
      }
      return true;
    }
    case 'move': {
      const ox = set.ox, oy = set.oy, nx = ev.ox, ny = ev.oy;
      set.ox = nx; set.oy = ny;
      doc.changed();
      history.push({
        undo() { set.ox = ox; set.oy = oy; doc.changed(); },
        redo() { set.ox = nx; set.oy = ny; doc.changed(); },
      });
      return true;
    }
    case 'transform': {
      const entries = [];
      for (const key of ev.layers) {
        if (key === 'ink') {
          const before = set.inkOps.slice();
          set.inkOps = before.map((op) => SF.Ink.transformOp(op, ev.m));
          set.renderInk();
          entries.push(SF.inkOpsEntry(set, before, set.inkOps.slice()));
        } else {
          const patch = SF.rasterPatch(set, key, { x: 0, y: 0, w: W, h: H });
          const tmp = doc.scratchA;
          tmp.getContext('2d').clearRect(0, 0, W, H);
          tmp.getContext('2d').drawImage(set.layers[key].canvas, 0, 0);
          SF.Actions.drawTransformed(set.layers[key].canvas, tmp, ev.m);
          set.touch(key);
          entries.push(patch.finish());
        }
      }
      history.push({
        undo() { for (let i = entries.length - 1; i >= 0; i--) entries[i].undo(); },
        redo() { for (const e of entries) e.redo(); },
      });
      return true;
    }
    case 'addSet':
    case 'dupSet': {
      const ns = new SF.LayerSet(doc, ev.name || 'Set');
      ns.id = ev.id;
      if (ev.t === 'dupSet') {
        const src = SF.Actions.byId(doc, ev.src);
        if (!src) return false;
        ns.name = src.name + ' copy';
        for (const k of ['visible', 'opacity', 'ox', 'oy', 'depth', 'mottle', 'shadeBlend']) ns[k] = src[k];
        for (const k of SF.LAYER_KEYS) {
          Object.assign(ns.layers[k], { visible: src.layers[k].visible, opacity: src.layers[k].opacity, version: 1 });
          ns.ctx(k).drawImage(src.layers[k].canvas, 0, 0);
        }
        ns.inkOps = src.inkOps.slice();
      }
      insertSet(doc, ns, ev.index);
      history.push({ undo() { removeSet(doc, ns); }, redo() { insertSet(doc, ns, ev.index); } });
      return true;
    }
    case 'delSet': {
      const i = removeSet(doc, set);
      history.push({ undo() { insertSet(doc, set, i); }, redo() { removeSet(doc, set); } });
      return true;
    }
    case 'reorder': {
      const sets = doc.sets;
      const i = sets.indexOf(set), j = i + ev.dir;
      if (j < 0 || j >= sets.length) return false;
      const swap = (a, b) => { [sets[a], sets[b]] = [sets[b], sets[a]]; doc.changed(); };
      swap(i, j);
      history.push({ undo() { swap(j, i); }, redo() { swap(i, j); } });
      return true;
    }
    case 'prop': {
      setPath(set || doc, ev.key, ev.value);
      if (set) set.touch();
      else {
        if (ev.key.startsWith('sky')) doc.renderSky();
        doc.markAllDirty();
      }
      return true;
    }
    case 'undo':
      if (!history.canUndo) return false;
      history.undo();
      return true;
    case 'redo':
      if (!history.canRedo) return false;
      history.redo();
      return true;
    case 'session':
      history.clear();
      return true;
  }
  return false;
};
