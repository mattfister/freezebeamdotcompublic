// Timelapse video: replays the action log on a fresh copy of the base document,
// animating strokes along their paths, and records the canvas with MediaRecorder.
'use strict';

SF.Timelapse = {};

const MIMES = [
  ['video/mp4;codecs=avc1.640033', 'mp4'],
  ['video/mp4', 'mp4'],
  ['video/webm;codecs=vp9', 'webm'],
  ['video/webm;codecs=vp8', 'webm'],
  ['video/webm', 'webm'],
];
SF.Timelapse.supportedMime = () => {
  if (typeof MediaRecorder === 'undefined') return null;
  return MIMES.find(([m]) => MediaRecorder.isTypeSupported(m)) || null;
};

const pathLen = (pts) => {
  let L = 0;
  for (let i = 3; i < pts.length; i += 3) L += Math.hypot(pts[i] - pts[i - 3], pts[i + 1] - pts[i - 2]);
  return L;
};

// Animation length of each event, in frames at natural speed.
const cost = (ev) => {
  switch (ev.t) {
    case 'ink': return 4 + Math.min(60, pathLen(ev.op.pts) / 18);
    case 'raster': return 4 + Math.min(50, pathLen(ev.pts) / 25);
    case 'wash': return 5 + Math.min(50, ev.stamps.length / 3 / 5);
    case 'fill': return 12;
    case 'strokeErase': case 'clear': return 5;
    case 'move': return 8;
    case 'transform': return 10;
    case 'addSet': case 'dupSet': case 'delSet': case 'reorder': return 3;
    case 'prop': return 2;
    case 'undo': case 'redo': return 3;
    default: return 0;
  }
};

const PUSHES = new Set(['ink', 'raster', 'wash', 'fill', 'strokeErase', 'clear', 'move', 'transform', 'addSet', 'dupSet', 'delSet', 'reorder']);

// Drop work that was undone and never redone (plus the undo/redo events),
// leaving a clean sequence that ends in the same final state.
SF.Timelapse.withoutUndone = (events) => {
  const dead = new Set();
  let stack = [], idx = 0;
  events.forEach((ev, i) => {
    if (PUSHES.has(ev.t)) {
      for (let k = idx; k < stack.length; k++) dead.add(stack[k]);
      stack.length = idx;
      stack.push(i);
      idx = stack.length;
    } else if (ev.t === 'undo') idx = Math.max(0, idx - 1);
    else if (ev.t === 'redo') idx = Math.min(stack.length, idx + 1);
    else if (ev.t === 'session') { stack = []; idx = 0; }
  });
  for (let k = idx; k < stack.length; k++) dead.add(stack[k]);
  return events.filter((ev, i) => !dead.has(i) && ev.t !== 'undo' && ev.t !== 'redo');
};

// Steps through events; `live` is the in-progress stroke for the compositor.
class Player {
  constructor(doc, history, events) {
    Object.assign(this, { doc, history, events });
    this.i = 0;
    this.progress = 0;
    this.anim = null;
    this.live = null;
    this.liveCanvas = SF.makeCanvas(doc.width, doc.height);
    this.lc = this.liveCanvas.getContext('2d');
  }
  get done() { return this.i >= this.events.length; }

  startAnim(ev) {
    const doc = this.doc;
    const set = ev.set ? SF.Actions.byId(doc, ev.set) : null;
    if (!set) return null;
    const lc = this.lc;
    let rect = null;
    const clear = () => { if (rect) lc.clearRect(rect.x, rect.y, rect.w, rect.h); };
    const strokeAnim = (layer, erase, pts, draw) => {
      this.live = { set, layer, canvas: this.liveCanvas, erase, alpha: 1 };
      const n = pts.length / 3;
      return {
        update: (f) => {
          clear();
          const sub = pts.slice(0, Math.max(1, Math.ceil(f * n)) * 3);
          draw(sub);
          rect = SF.Actions.rasterRect(doc, sub);
          if (rect) { rect.x -= 40; rect.y -= 40; rect.w += 80; rect.h += 80; } // scatter marks reach further
          if (rect) SF.Actions.clipRegion(set, lc, ev, rect);
        },
        finish: () => { clear(); this.apply(ev); },
      };
    };
    switch (ev.t) {
      case 'ink': {
        const op = ev.op;
        return strokeAnim('ink', op.type === 'erase', op.pts, (sub) => SF.Ink.drawOp(lc, { ...op, pts: sub }, false, true));
      }
      case 'raster':
        return strokeAnim(ev.layer, ev.erase, ev.pts, (sub) => SF.Actions.drawRasterStroke(lc, sub, ev.erase ? '#000' : ev.color));
      case 'wash': {
        this.live = { set, layer: 'shade', canvas: this.liveCanvas, erase: false, alpha: ev.opacity * 0.85 };
        const stamp = SF.Actions.washStamp(ev.R, ev.color);
        const n = ev.stamps.length / 3;
        let drawn = 0;
        return {
          update: (f) => {
            const k = Math.ceil(f * n);
            SF.Actions.drawStamps(lc, stamp, ev.stamps, drawn, k);
            if (k > drawn) {
              const r = SF.Actions.stampRect(doc, ev.stamps.slice(drawn * 3, k * 3));
              if (r) SF.Actions.clipRegion(set, lc, ev, r);
            }
            drawn = Math.max(drawn, k);
          },
          finish: () => {
            const r = SF.Actions.stampRect(doc, ev.stamps);
            if (r) lc.clearRect(r.x, r.y, r.w, r.h);
            this.apply(ev);
          },
        };
      }
      case 'fill': {
        // Apply now, then reveal the new flat layer in a circle growing from the click.
        const flat = set.layers.flat.canvas;
        const old = SF.makeCanvas(doc.width, doc.height);
        old.getContext('2d').drawImage(flat, 0, 0);
        const res = this.apply(ev);
        if (!res || res.error) return null;
        const filled = SF.makeCanvas(doc.width, doc.height);
        filled.getContext('2d').drawImage(flat, 0, 0);
        const fc = flat.getContext('2d');
        fc.globalCompositeOperation = 'copy';
        fc.drawImage(old, 0, 0);
        fc.globalCompositeOperation = 'source-over';
        set.touch('flat');
        const maxR = Math.max(
          Math.hypot(ev.x - res.x, ev.y - res.y), Math.hypot(ev.x - res.x - res.w, ev.y - res.y),
          Math.hypot(ev.x - res.x, ev.y - res.y - res.h), Math.hypot(ev.x - res.x - res.w, ev.y - res.y - res.h));
        this.live = { set, layer: 'flat', canvas: this.liveCanvas, erase: false, alpha: 1 };
        rect = res;
        return {
          update: (f) => {
            clear();
            lc.save();
            lc.beginPath();
            lc.arc(ev.x, ev.y, maxR * SF.smoothstep(0, 1, f), 0, Math.PI * 2);
            lc.clip();
            // Only the filled rect: the circle reaches past it, and `clear` only clears the rect.
            lc.drawImage(filled, rect.x, rect.y, rect.w, rect.h, rect.x, rect.y, rect.w, rect.h);
            lc.restore();
          },
          finish: () => {
            clear();
            fc.globalCompositeOperation = 'copy';
            fc.drawImage(filled, 0, 0);
            fc.globalCompositeOperation = 'source-over';
            set.touch('flat');
          },
        };
      }
    }
    return null;
  }

  apply(ev) { return SF.Actions.apply(this.doc, this.history, ev); }

  // Advance by `budget` natural frames.
  step(budget) {
    while (budget > 0 && !this.done) {
      const ev = this.events[this.i];
      const c = cost(ev);
      if (!this.anim) {
        this.anim = this.startAnim(ev) || { update() {}, finish: () => this.apply(ev) };
      }
      const need = c - this.progress;
      if (budget >= need) {
        this.anim.finish();
        budget -= need;
        this.i++;
        this.progress = 0;
        this.anim = null;
        this.live = null;
      } else {
        this.progress += budget;
        budget = 0;
        this.anim.update(this.progress / c);
      }
    }
  }
}

SF.Timelapse.render = async ({ log, duration = 20, maxSize = 1920, fps = 30, hideUndone = false, preview, signal, onProgress }) => {
  const mime = SF.Timelapse.supportedMime();
  if (!mime) throw new Error('MediaRecorder is not supported in this browser');
  const doc = await SF.IO.deserialize(log.base);
  const events = hideUndone ? SF.Timelapse.withoutUndone(log.events) : log.events.slice();
  const player = new Player(doc, new SF.History(), events);

  const natural = events.reduce((s, ev) => s + cost(ev), 0);
  const frames = Math.max(1, Math.round(duration * fps));
  const speed = Math.max(natural / frames, 0.35);

  const scale = Math.min(1, maxSize / Math.max(doc.width, doc.height));
  const vw = Math.max(2, Math.round((doc.width * scale) / 2) * 2);
  const vh = Math.max(2, Math.round((doc.height * scale) / 2) * 2);
  const vc = SF.makeCanvas(vw, vh);
  const vx = vc.getContext('2d');
  vx.imageSmoothingQuality = 'high';
  if (preview) preview.replaceChildren(vc);

  const stream = vc.captureStream(0);
  const track = stream.getVideoTracks()[0];
  const rec = new MediaRecorder(stream, { mimeType: mime[0], videoBitsPerSecond: Math.round(vw * vh * fps * 0.25) });
  const chunks = [];
  rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  const stopped = new Promise((res) => { rec.onstop = res; });

  const draw = () => {
    if (doc.sceneDirty || player.live) doc.composeScene(player.live);
    if (!doc.sky.enabled) { vx.fillStyle = '#fff'; vx.fillRect(0, 0, vw, vh); }
    vx.drawImage(doc.scene, 0, 0, vw, vh);
    track.requestFrame();
  };
  // Pace frames in real time; MediaRecorder timestamps frames by wall clock.
  let next = performance.now();
  const wait = () => {
    next += 1000 / fps;
    return new Promise((res) => setTimeout(res, Math.max(0, next - performance.now())));
  };

  rec.start(1000);
  try {
    for (let f = 0; f < fps * 0.6; f++) { draw(); await wait(); }
    while (!player.done) {
      if (signal && signal.aborted) throw new Error('aborted');
      player.step(speed);
      draw();
      if (onProgress) onProgress(player.i / Math.max(1, events.length));
      await wait();
    }
    for (let f = 0; f < fps * 2; f++) { draw(); await wait(); }
  } finally {
    rec.stop();
    track.stop();
    await stopped;
  }
  return { blob: new Blob(chunks, { type: mime[0].split(';')[0] }), ext: mime[1] };
};
