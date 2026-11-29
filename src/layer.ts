import * as core from './core';

type Paint = (ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) => void;
interface Chunk { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; ready: boolean; painted: boolean }

/* A world-sized image split into square chunks. No canvas exceeds mobile size limits, and decal
   chunks only exist where something was painted. A layer with a painter renders chunks on demand. */
export class ChunkLayer {
  readonly cols: number;
  readonly rows: number;
  private chunks: (Chunk | undefined)[] = [];
  private next = 0;

  /* pad overlaps neighbouring chunks so opaque layers show no seams at fractional zoom */
  constructor(readonly width: number, readonly height: number, readonly size: number, readonly scale: number,
    private readonly painter?: Paint, private readonly pad = 0) {
    this.cols = Math.ceil(width / size);
    this.rows = Math.ceil(height / size);
  }

  private chunk(i: number, create: boolean): Chunk | undefined {
    let chunk = this.chunks[i];
    if (!chunk && create) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = Math.ceil((this.size + this.pad * 2) * this.scale);
      chunk = { canvas, ctx: core.canvasContext(canvas), ready: false, painted: false };
      this.chunks[i] = chunk;
    }
    return chunk;
  }

  private place(chunk: Chunk, i: number) {
    const x = (i % this.cols) * this.size - this.pad, y = Math.floor(i / this.cols) * this.size - this.pad;
    chunk.ctx.setTransform(this.scale, 0, 0, this.scale, -x * this.scale, -y * this.scale);
    return { x, y };
  }

  private render(i: number) {
    const chunk = this.chunk(i, true);
    if (!chunk || !this.painter) return;
    chunk.ctx.setTransform(1, 0, 0, 1, 0, 0);
    chunk.ctx.clearRect(0, 0, chunk.canvas.width, chunk.canvas.height);
    const { x, y } = this.place(chunk, i);
    const span = this.size + this.pad * 2;
    this.painter(chunk.ctx, x, y, x + span, y + span);
    chunk.ready = chunk.painted = true;
  }

  private range(x0: number, y0: number, x1: number, y1: number) {
    const s = this.size, p = this.pad;
    return {
      c0: core.clamp(Math.floor((x0 - p) / s), 0, this.cols - 1), c1: core.clamp(Math.floor((x1 + p) / s), 0, this.cols - 1),
      r0: core.clamp(Math.floor((y0 - p) / s), 0, this.rows - 1), r1: core.clamp(Math.floor((y1 + p) / s), 0, this.rows - 1),
    };
  }

  /* Runs a world-space drawing callback in every chunk the box touches */
  paint(x0: number, y0: number, x1: number, y1: number, draw: (ctx: CanvasRenderingContext2D) => void) {
    const { c0, c1, r0, r1 } = this.range(x0, y0, x1, y1);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const i = r * this.cols + c;
      const chunk = this.chunk(i, true);
      if (!chunk) continue;
      chunk.ctx.save();
      this.place(chunk, i);
      draw(chunk.ctx);
      chunk.ctx.restore();
    }
  }

  /* Blits the chunks covering a world rectangle into a context that already has the world transform */
  draw(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) {
    const { c0, c1, r0, r1 } = this.range(x0, y0, x1, y1);
    const span = this.size + this.pad * 2;
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const i = r * this.cols + c;
      // Only blank chunks paint here. Stale ones stay on screen until warm() repaints them, which spreads the cost.
      if (this.painter && !this.chunks[i]?.painted) this.render(i);
      const chunk = this.chunks[i];
      if (chunk) ctx.drawImage(chunk.canvas, c * this.size - this.pad, r * this.size - this.pad, span, span);
    }
  }

  /* Renders pending chunks within a time budget so later camera moves never wait on them */
  warm(ms: number) {
    if (!this.painter) return;
    const end = performance.now() + ms, total = this.cols * this.rows;
    while (this.next < total && performance.now() < end) {
      if (!this.chunks[this.next]?.ready) this.render(this.next);
      this.next++;
    }
  }

  invalidate(x0 = 0, y0 = 0, x1 = this.width, y1 = this.height) {
    const { c0, c1, r0, r1 } = this.range(x0, y0, x1, y1);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const chunk = this.chunks[r * this.cols + c];
      if (chunk) chunk.ready = false;
    }
    this.next = 0;
  }

  clear() {
    this.chunks = [];
    this.next = 0;
  }
}
