// Document model + compositor.
//
// A scene = Sky (bottom) + a stack of LayerSets. Every LayerSet has the same
// fixed internal structure, composited like this:
//
//   Ink    (multiply, vector ops)          <- top
//   Shade  (wash, clipped to Flat, blend selectable)
//   Flat   (flat fills, normal)            <- bottom
//   + mottle texture (clipped to Flat), atmospheric depth (cooler, flatter)
//
// Each LayerSet is independently exportable (e.g. one creature = one set).
'use strict';

SF.LAYER_KEYS = ['ink', 'shade', 'flat'];
SF.LAYER_INFO = {
  ink: { label: 'Ink', blend: 'Multiply' },
  shade: { label: 'Wash / Shade', blend: null },
  flat: { label: 'Flat Color', blend: 'Normal' },
};

SF.LayerSet = class {
  constructor(doc, name) {
    this.doc = doc;
    this.id = SF.uid();
    this.name = name;
    this.visible = true;
    this.opacity = 1;
    this.ox = 0;
    this.oy = 0;
    this.depth = 0;
    this.mottle = 0.35;
    this.shadeBlend = 'multiply';
    this.inkOps = [];
    this.layers = {};
    for (const k of SF.LAYER_KEYS) {
      this.layers[k] = { visible: true, opacity: 1, canvas: SF.makeCanvas(doc.width, doc.height), version: 0 };
    }
    this.paintComp = SF.makeCanvas(doc.width, doc.height);
    this.comp = SF.makeCanvas(doc.width, doc.height);
    this.paintDirty = true;
    this.dirty = true;
  }
  ctx(key) { return this.layers[key].canvas.getContext('2d'); }
  touch(key) {
    if (key) this.layers[key].version++;
    if (key !== 'ink') this.paintDirty = true;
    this.dirty = true;
    this.doc.changed();
  }
  renderInk() {
    const c = this.ctx('ink');
    c.clearRect(0, 0, this.doc.width, this.doc.height);
    for (const op of this.inkOps) SF.Ink.drawOp(c, op, true);
    this.touch('ink');
  }
};

SF.Document = class {
  constructor(width = 1200, height = 1800) {
    this.width = width;
    this.height = height;
    this.sets = []; // index 0 = back
    this.sky = { enabled: true, top: '#cfe6e1', bottom: '#eef1e2' };
    this.mist = '#b7d6d2';
    this.grain = 0.25;
    this.scene = SF.makeCanvas(width, height);
    this.skyCanvas = SF.makeCanvas(width, height);
    this.scratchLive = SF.makeCanvas(width, height);
    this.scratchA = SF.makeCanvas(width, height);
    this.scratchB = SF.makeCanvas(width, height);
    this.version = 0;
    this.renderSky();
  }
  changed() { this.version++; this.sceneDirty = true; }
  addSet(name, index = this.sets.length) {
    const s = new SF.LayerSet(this, name);
    this.sets.splice(index, 0, s);
    this.changed();
    return s;
  }
  markAllDirty() {
    for (const s of this.sets) { s.dirty = true; s.paintDirty = true; }
    this.changed();
  }
  renderSky() {
    const c = this.skyCanvas.getContext('2d');
    const g = c.createLinearGradient(0, 0, 0, this.height);
    g.addColorStop(0, this.sky.top);
    g.addColorStop(1, this.sky.bottom);
    c.fillStyle = g;
    c.fillRect(0, 0, this.width, this.height);
    this.changed();
  }

  // Layer canvas, with an in-progress live stroke applied if it targets it.
  layerSource(set, key, live) {
    const L = set.layers[key];
    if (!live || live.set !== set || live.layer !== key) return L.canvas;
    const S = this.scratchLive, c = S.getContext('2d');
    c.globalCompositeOperation = 'copy';
    c.globalAlpha = 1;
    c.drawImage(L.canvas, 0, 0);
    c.globalCompositeOperation = live.erase ? 'destination-out' : 'source-over';
    c.globalAlpha = live.alpha;
    c.drawImage(live.canvas, 0, 0);
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = 1;
    return S;
  }

  composePaint(set, live) {
    const W = this.width, H = this.height;
    const P = set.paintComp.getContext('2d');
    P.clearRect(0, 0, W, H);
    const { flat, shade } = set.layers;
    if (flat.visible) {
      const src = this.layerSource(set, 'flat', live);
      P.globalAlpha = flat.opacity;
      P.drawImage(src, 0, 0);
      if (set.mottle > 0) {
        const A = this.scratchA.getContext('2d');
        A.globalCompositeOperation = 'source-over';
        A.globalAlpha = 1;
        A.fillStyle = A.createPattern(SF.mottleCanvas, 'repeat');
        A.fillRect(0, 0, W, H);
        A.globalCompositeOperation = 'destination-in';
        A.drawImage(src, 0, 0);
        A.globalCompositeOperation = 'source-over';
        P.globalCompositeOperation = 'multiply';
        P.globalAlpha = set.mottle;
        P.drawImage(this.scratchA, 0, 0);
      }
    }
    if (shade.visible) {
      const src = this.layerSource(set, 'shade', live);
      const A = this.scratchA.getContext('2d');
      A.globalCompositeOperation = 'copy';
      A.globalAlpha = 1;
      A.drawImage(src, 0, 0);
      A.globalCompositeOperation = 'destination-in'; // clip to flat shapes
      A.drawImage(flat.canvas, 0, 0);
      A.globalCompositeOperation = 'source-over';
      P.globalCompositeOperation = set.shadeBlend;
      P.globalAlpha = shade.opacity;
      P.drawImage(this.scratchA, 0, 0);
    }
    P.globalCompositeOperation = 'source-over';
    P.globalAlpha = 1;
    set.paintDirty = false;
  }

  composeSet(set, live) {
    const W = this.width, H = this.height;
    if (set.paintDirty) this.composePaint(set, live);
    const d = set.depth;
    const target = d > 0 ? this.scratchB : set.comp;
    const T = target.getContext('2d');
    T.globalCompositeOperation = 'copy';
    T.globalAlpha = 1;
    T.drawImage(set.paintComp, 0, 0);
    T.globalCompositeOperation = 'source-over';
    const ink = set.layers.ink;
    if (ink.visible) {
      T.globalCompositeOperation = 'multiply';
      T.globalAlpha = ink.opacity;
      T.drawImage(this.layerSource(set, 'ink', live), 0, 0);
      T.globalCompositeOperation = 'source-over';
      T.globalAlpha = 1;
    }
    if (d > 0) {
      // Atmospheric depth: lower saturation + contrast, then veil with the mist color.
      const C = set.comp.getContext('2d');
      C.clearRect(0, 0, W, H);
      C.filter = `saturate(${1 - 0.55 * d}) contrast(${1 - 0.45 * d}) brightness(${1 + 0.06 * d})`;
      C.drawImage(this.scratchB, 0, 0);
      C.filter = 'none';
      C.globalCompositeOperation = 'source-atop';
      C.globalAlpha = 0.55 * d;
      C.fillStyle = this.mist;
      C.fillRect(0, 0, W, H);
      C.globalCompositeOperation = 'source-over';
      C.globalAlpha = 1;
    }
    set.dirty = false;
  }

  // Composite everything into `target` (defaults to the scene canvas).
  composeScene(live, { target = this.scene, sky = this.sky.enabled, grain = this.grain } = {}) {
    const W = this.width, H = this.height;
    const S = target.getContext('2d');
    S.globalCompositeOperation = 'source-over';
    S.globalAlpha = 1;
    S.clearRect(0, 0, W, H);
    if (sky) S.drawImage(this.skyCanvas, 0, 0);
    for (const set of this.sets) {
      if (!set.visible) continue;
      if (live && live.set === set) {
        if (live.layer === 'ink') set.dirty = true;
        else { set.paintDirty = true; set.dirty = true; }
      }
      if (set.dirty) this.composeSet(set, live);
      S.globalAlpha = set.opacity;
      S.drawImage(set.comp, Math.round(set.ox), Math.round(set.oy));
    }
    S.globalAlpha = 1;
    if (grain > 0) {
      S.globalCompositeOperation = sky ? 'overlay' : 'source-atop';
      S.globalAlpha = grain * (sky ? 0.6 : 0.15);
      S.fillStyle = S.createPattern(SF.grainCanvas, 'repeat');
      S.fillRect(0, 0, W, H);
      S.globalCompositeOperation = 'source-over';
      S.globalAlpha = 1;
    }
    this.sceneDirty = false;
  }
};
