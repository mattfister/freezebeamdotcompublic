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
SF.rasterPatch = (set, key, rect) => {
  const ctx = set.ctx(key);
  const before = ctx.getImageData(rect.x, rect.y, rect.w, rect.h);
  return {
    finish() {
      const after = ctx.getImageData(rect.x, rect.y, rect.w, rect.h);
      return {
        undo() { ctx.putImageData(before, rect.x, rect.y); set.touch(key); },
        redo() { ctx.putImageData(after, rect.x, rect.y); set.touch(key); },
      };
    },
  };
};

SF.inkOpsEntry = (set, before, after) => ({
  undo() { set.inkOps = before.slice(); set.renderInk(); },
  redo() { set.inkOps = after.slice(); set.renderInk(); },
});
