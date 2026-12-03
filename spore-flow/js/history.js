// Undo/redo. Entries are {undo(), redo()} closures.
'use strict';

SF.History = class {
  constructor(limit = 80) {
    this.limit = limit;
    this.stack = [];
    this.index = 0;
    this.onChange = () => {};
  }
  clear() { this.stack = []; this.index = 0; this.onChange(); }
  push(entry) {
    this.stack.length = this.index;
    this.stack.push(entry);
    if (this.stack.length > this.limit) this.stack.shift();
    this.index = this.stack.length;
    this.onChange();
  }
  undo() {
    if (!this.index) return;
    this.stack[--this.index].undo();
    this.onChange();
  }
  redo() {
    if (this.index >= this.stack.length) return;
    this.stack[this.index++].redo();
    this.onChange();
  }
  get canUndo() { return this.index > 0; }
  get canRedo() { return this.index < this.stack.length; }
};

// Snapshot a rect of a raster layer; call `.finish()` after modifying it.
// Copies via drawImage rather than getImageData (see SF.copyCanvas).
SF.rasterPatch = (set, key, rect) => {
  const ctx = set.ctx(key);
  const grab = () => {
    const c = SF.makeCanvas(rect.w, rect.h);
    c.getContext('2d').drawImage(ctx.canvas, rect.x, rect.y, rect.w, rect.h, 0, 0, rect.w, rect.h);
    return c;
  };
  const restore = (c) => {
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.clearRect(rect.x, rect.y, rect.w, rect.h);
    ctx.drawImage(c, rect.x, rect.y);
    ctx.restore();
    set.touch(key);
  };
  const before = grab();
  return {
    finish() {
      const after = grab();
      return { undo() { restore(before); }, redo() { restore(after); } };
    },
  };
};

SF.inkOpsEntry = (set, before, after) => ({
  undo() { set.inkOps = before.slice(); set.renderInk(); },
  redo() { set.inkOps = after.slice(); set.renderInk(); },
});
