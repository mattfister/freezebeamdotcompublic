// Project save/load, autosave (IndexedDB), and PNG / ZIP export.
'use strict';

SF.IO = {};

const layerDataURL = (L) => {
  if (L.version === 0) return null;
  if (L._cacheVersion !== L.version) {
    L._cacheURL = SF.copyCanvas(L.canvas).toDataURL('image/png');
    L._cacheVersion = L.version;
  }
  return L._cacheURL;
};
const round2 = (v) => Math.round(v * 100) / 100;

SF.IO.serialize = (doc) => ({
  app: 'spore-flow',
  version: 1,
  width: doc.width,
  height: doc.height,
  sky: { ...doc.sky },
  mist: doc.mist,
  grain: doc.grain,
  sets: doc.sets.map((s) => ({
    id: s.id, name: s.name, visible: s.visible, opacity: s.opacity, ox: s.ox, oy: s.oy,
    depth: s.depth, mottle: s.mottle, shadeBlend: s.shadeBlend,
    layers: Object.fromEntries(SF.LAYER_KEYS.map((k) => [k, { visible: s.layers[k].visible, opacity: s.layers[k].opacity }])),
    inkOps: s.inkOps.map((op) => ({
      type: op.type, preset: op.preset, color: op.color, size: op.size, density: op.density, seed: op.seed,
      pts: op.pts.map(round2),
    })),
    flat: layerDataURL(s.layers.flat),
    shade: layerDataURL(s.layers.shade),
  })),
});

const loadImage = (src) => new Promise((res, rej) => {
  const img = new Image();
  img.onload = () => res(img);
  img.onerror = rej;
  img.src = src;
});

SF.IO.deserialize = async (data) => {
  if (!data || data.app !== 'spore-flow') throw new Error('Not a Spore Flow project');
  const doc = new SF.Document(data.width, data.height);
  Object.assign(doc.sky, data.sky);
  doc.mist = data.mist;
  doc.grain = data.grain;
  doc.renderSky();
  for (const sd of data.sets) {
    const s = doc.addSet(sd.name);
    if (sd.id) s.id = sd.id;
    for (const k of ['visible', 'opacity', 'ox', 'oy', 'depth', 'mottle', 'shadeBlend']) if (k in sd) s[k] = sd[k];
    for (const k of SF.LAYER_KEYS) Object.assign(s.layers[k], sd.layers[k]);
    s.inkOps = sd.inkOps;
    s.renderInk();
    for (const k of ['flat', 'shade']) {
      if (!sd[k]) continue;
      s.ctx(k).drawImage(await loadImage(sd[k]), 0, 0);
      SF.stripFaintAlpha(s.layers[k].canvas);
      s.touch(k);
    }
  }
  return doc;
};

// Project JSON = document + timelapse log {base, events}. Private `_` keys
// (caches) are dropped and stroke coordinates rounded to keep files small.
SF.IO.toJSON = (doc, timelapse) => JSON.stringify({ ...SF.IO.serialize(doc), timelapse }, (k, v) => {
  if (k[0] === '_') return undefined;
  if ((k === 'pts' || k === 'stamps') && Array.isArray(v)) return v.map(round2);
  return v;
});
const parseProject = async (json) => {
  const data = JSON.parse(json);
  return { doc: await SF.IO.deserialize(data), timelapse: data.timelapse || null };
};

SF.IO.saveFile = (doc, timelapse, name = 'scene') => {
  const blob = new Blob([SF.IO.toJSON(doc, timelapse)], { type: 'application/json' });
  SF.download(blob, SF.safeName(name) + '.sporeflow.json');
};

SF.IO.openFile = (file) => file.text().then(parseProject);

// ---- autosave ----
const idb = () => new Promise((res, rej) => {
  const r = indexedDB.open('spore-flow', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
});
SF.IO.autosave = async (doc, timelapse) => {
  const db = await idb();
  const json = SF.IO.toJSON(doc, timelapse);
  await new Promise((res, rej) => {
    const tx = db.transaction('kv', 'readwrite');
    tx.objectStore('kv').put(json, 'autosave');
    tx.oncomplete = res;
    tx.onerror = () => rej(tx.error);
  });
};
SF.IO.loadAutosave = async () => {
  const db = await idb();
  const json = await new Promise((res, rej) => {
    const r = db.transaction('kv').objectStore('kv').get('autosave');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return json ? parseProject(json) : null;
};
SF.IO.clearAutosave = async () => {
  const db = await idb();
  db.transaction('kv', 'readwrite').objectStore('kv').delete('autosave');
};

// ---- export ----
SF.IO.flatten = (doc, opts) => {
  const c = SF.makeCanvas(doc.width, doc.height);
  doc.composeScene(null, { target: c, ...opts });
  doc.sceneDirty = true;
  return c;
};

SF.IO.exportPNG = async (doc, name) => {
  SF.download(await SF.canvasToBlob(SF.IO.flatten(doc)), SF.safeName(name) + '.png');
};

// Copy a canvas to the clipboard as PNG. Needs a secure context
// (localhost / https) — Chrome blocks it for pages opened as file://.
SF.IO.copyCanvas = async (canvas) => {
  if (!navigator.clipboard || typeof ClipboardItem === 'undefined') {
    throw new Error('Clipboard unavailable here (open via http://localhost, not file://)');
  }
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': SF.canvasToBlob(canvas) })]);
};
SF.IO.copyScene = (doc) => SF.IO.copyCanvas(SF.IO.flatten(doc));
SF.IO.copySet = async (doc, set) => {
  const { canvas } = setComposite(doc, set);
  if (!canvas) return false;
  await SF.IO.copyCanvas(canvas);
  return true;
};

// Composited set (transparent), trimmed to its content.
const setComposite = (doc, set) => {
  if (set.dirty || set.paintDirty) doc.composeSet(set, null);
  const bounds = SF.alphaBounds(set.comp);
  return { bounds, canvas: bounds ? SF.cropCanvas(set.comp, bounds) : null };
};

SF.IO.exportSetPNG = async (doc, set) => {
  const { canvas } = setComposite(doc, set);
  if (!canvas) return false;
  SF.download(await SF.canvasToBlob(canvas), SF.safeName(set.name) + '.png');
  return true;
};

// ZIP: flattened scene, sky, and per set: composite + raw ink/flat/shade
// (all cropped to the same rect) plus a manifest with scene positions.
SF.IO.exportZip = async (doc, name) => {
  const files = [];
  files.push({ name: 'scene.png', data: await SF.canvasToBytes(SF.IO.flatten(doc)) });
  files.push({ name: 'sky.png', data: await SF.canvasToBytes(doc.skyCanvas) });
  const manifest = { width: doc.width, height: doc.height, sets: [] };
  for (let i = 0; i < doc.sets.length; i++) {
    const set = doc.sets[i];
    const { bounds, canvas } = setComposite(doc, set);
    if (!bounds) continue;
    const dir = `${String(i).padStart(2, '0')}_${SF.safeName(set.name)}/`;
    files.push({ name: dir + 'composite.png', data: await SF.canvasToBytes(canvas) });
    for (const k of SF.LAYER_KEYS) {
      files.push({ name: `${dir}${k}.png`, data: await SF.canvasToBytes(SF.cropCanvas(set.layers[k].canvas, bounds)) });
    }
    manifest.sets.push({
      name: set.name, order: i, dir,
      x: Math.round(set.ox) + bounds.x, y: Math.round(set.oy) + bounds.y, w: bounds.w, h: bounds.h,
      opacity: set.opacity, depth: set.depth,
      blend: { ink: 'multiply', shade: set.shadeBlend + ' (clipped to flat)', flat: 'normal' },
    });
  }
  files.push({ name: 'manifest.json', data: JSON.stringify(manifest, null, 2) });
  SF.download(SF.makeZip(files), SF.safeName(name) + '_layers.zip');
};
