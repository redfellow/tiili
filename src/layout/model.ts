import { gridFor, type TilingMode } from "../layout";

export type PaneId = number;
export type Axis = "col" | "row";
export type Direction = "left" | "right" | "up" | "down";

/**
 * The tiled layout: panes in grid order (left to right, top to bottom) and the size of each grid column and
 * row as fractions that sum to 1. The panes of a short last row share its full width equally.
 */
export interface LayoutState {
  /** How the panes are tiled; the automatic grid when absent. */
  mode?: TilingMode;
  order: PaneId[];
  cols: number;
  rows: number;
  colSizes: number[];
  rowSizes: number[];
  /** The pane area's size in character cells, which Grid mode fits its columns to; ceil(sqrt(n)) columns without it. */
  area?: { cols: number; rows: number };
}

/** Where a pane sits, as fractions of the whole grid. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const EPSILON = 1e-9;

function equal(count: number): number[] {
  return Array.from({ length: count }, () => 1 / count);
}

/** An empty layout. */
export function emptyLayout(mode: TilingMode = "grid"): LayoutState {
  return { mode, order: [], cols: 0, rows: 0, colSizes: [], rowSizes: [] };
}

/** The same panes tiled in `mode`; tracks whose count stays the same keep their sizes. */
export function setMode(state: LayoutState, mode: TilingMode): LayoutState {
  return reflow({ ...state, mode }, state.order, (state.mode ?? "grid") === mode);
}

/**
 * The same panes fitted to pane area `area` (in cells): Grid mode chooses its columns again, keeping its current
 * ones unless another count is clearly better; the other modes do not change. Tracks keep their sizes when their
 * count stays the same.
 */
export function setArea(state: LayoutState, area: { cols: number; rows: number }): LayoutState {
  return reflow({ ...state, area }, state.order, true);
}

/**
 * `order` laid out on the automatic grid, keeping `prev`'s sizes for each axis whose track count is unchanged. With
 * `steady` and the same panes, Grid mode keeps `prev`'s column count unless another is clearly better (hysteresis);
 * a pane opening or closing, or another mode, chooses afresh.
 */
function reflow(prev: LayoutState, order: PaneId[], steady = false): LayoutState {
  const keep = steady && order.length === prev.order.length && prev.cols > 0 ? prev.cols : undefined;
  const area = prev.area ? { ...prev.area, prev: keep } : undefined;
  const { cols, rows } = gridFor(order.length, prev.mode, area);
  return {
    mode: prev.mode,
    order,
    cols,
    rows,
    colSizes: cols === prev.cols ? prev.colSizes : equal(cols),
    rowSizes: rows === prev.rows ? prev.rowSizes : equal(rows),
    ...(prev.area ? { area: prev.area } : {}),
  };
}

/** Adds pane `id` after the others. */
export function addPane(state: LayoutState, id: PaneId): LayoutState {
  return reflow(state, [...state.order, id]);
}

/** Removes pane `id`; the panes after it move up one place. */
export function removePane(state: LayoutState, id: PaneId): LayoutState {
  return reflow(
    state,
    state.order.filter((p) => p !== id),
  );
}

/** Every row and column back to equal sizes. */
export function reset(state: LayoutState): LayoutState {
  return { ...state, colSizes: equal(state.cols), rowSizes: equal(state.rows) };
}

/**
 * Moves the divider after track `dividerIndex` of `axis` by `delta` (a fraction of the whole), growing one
 * neighbour and shrinking the other; neither neighbour goes below `min`.
 */
export function resizeTrack(
  state: LayoutState,
  axis: Axis,
  dividerIndex: number,
  delta: number,
  min: number,
): LayoutState {
  const sizes = axis === "col" ? state.colSizes : state.rowSizes;
  if (dividerIndex < 0 || dividerIndex + 1 >= sizes.length) return state;
  const before = sizes[dividerIndex];
  const after = sizes[dividerIndex + 1];
  const lo = Math.min(0, min - before);
  const hi = Math.max(0, after - min);
  const d = Math.min(hi, Math.max(lo, delta));
  const next = [...sizes];
  next[dividerIndex] = before + d;
  next[dividerIndex + 1] = after - d;
  return axis === "col" ? { ...state, colSizes: next } : { ...state, rowSizes: next };
}

/** Panes `a` and `b` exchange places. */
export function swap(state: LayoutState, a: PaneId, b: PaneId): LayoutState {
  const i = state.order.indexOf(a);
  const j = state.order.indexOf(b);
  if (i < 0 || j < 0 || i === j) return state;
  const order = [...state.order];
  order[i] = b;
  order[j] = a;
  return { ...state, order };
}

/** The pane next to `id` in direction `dir`, or undefined at the edge of the grid. */
export function neighbour(state: LayoutState, id: PaneId, dir: Direction): PaneId | undefined {
  const i = state.order.indexOf(id);
  if (i < 0) return undefined;
  const n = state.order.length;
  const row = Math.floor(i / state.cols);
  const col = i % state.cols;
  let j: number | undefined;
  if (dir === "left" && col > 0) j = i - 1;
  else if (dir === "right" && col < state.cols - 1 && i + 1 < n) j = i + 1;
  else if (dir === "up" && row > 0) j = i - state.cols;
  // A short last row may have no pane straight below; its last pane is the one below then.
  else if (dir === "down" && row < state.rows - 1) j = Math.min(i + state.cols, n - 1);
  return j === undefined ? undefined : state.order[j];
}

/** Swaps pane `id` with its neighbour in direction `dir`; at the edge of the grid nothing changes. */
export function move(state: LayoutState, id: PaneId, dir: Direction): LayoutState {
  const other = neighbour(state, id, dir);
  return other === undefined ? state : swap(state, id, other);
}

function offset(sizes: number[], index: number): number {
  return sizes.slice(0, index).reduce((sum, s) => sum + s, 0);
}

/** Each pane's box, keyed by pane. */
export function boxes(state: LayoutState): Map<PaneId, Box> {
  const result = new Map<PaneId, Box>();
  const n = state.order.length;
  state.order.forEach((id, i) => {
    const row = Math.floor(i / state.cols);
    const col = i % state.cols;
    const y = offset(state.rowSizes, row);
    const h = state.rowSizes[row];
    const inRow = Math.min(state.cols, n - row * state.cols);
    if (inRow < state.cols) {
      result.set(id, { x: col / inRow, y, w: 1 / inRow, h });
    } else {
      result.set(id, { x: offset(state.colSizes, col), y, w: state.colSizes[col], h });
    }
  });
  return result;
}

/** How far `box` lies past `from`'s `dir` side, negative when it does not lie wholly beyond it. */
function gapBeyond(from: Box, box: Box, dir: Direction): number {
  if (dir === "left") return from.x - (box.x + box.w);
  if (dir === "right") return box.x - (from.x + from.w);
  if (dir === "up") return from.y - (box.y + box.h);
  return box.y - (from.y + from.h);
}

/** How much `a` and `b` share across `dir`: their rows' overlap for left and right, their columns' for up and down. */
function overlapAcross(a: Box, b: Box, dir: Direction): number {
  return dir === "left" || dir === "right"
    ? Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)
    : Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
}

/**
 * The pane the focus goes to from `id` towards `dir`, by where the panes sit on screen: of the panes wholly on that
 * side, the ones sharing rows (or columns) with it come first, then the closest on that side, then the nearest by
 * centre, then the first in grid order. Undefined at the edge of the grid. Unlike {@link neighbour}, which picks the
 * place a pane moves to, this follows the boxes, so a short last row's wider panes are reached from the one above them.
 */
export function focusNeighbour(state: LayoutState, id: PaneId, dir: Direction): PaneId | undefined {
  const all = boxes(state);
  const from = all.get(id);
  if (!from) return undefined;
  const centre = (b: Box) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
  const here = centre(from);
  let best: { id: PaneId; score: number[] } | undefined;
  for (const [other, box] of all) {
    if (other === id) continue;
    const gap = gapBeyond(from, box, dir);
    if (gap < -EPSILON) continue;
    const there = centre(box);
    const score = [
      overlapAcross(from, box, dir) > EPSILON ? 0 : 1,
      Math.max(0, gap),
      Math.hypot(there.x - here.x, there.y - here.y),
    ];
    if (!best || better(score, best.score)) best = { id: other, score };
  }
  return best?.id;
}

/** Whether `a` comes before `b`, comparing entry by entry; near-equal entries count as equal. */
function better(a: number[], b: number[]): boolean {
  for (let i = 0; i < a.length; i++) {
    if (Math.abs(a[i] - b[i]) > EPSILON) return a[i] < b[i];
  }
  return false;
}

/** The panes whose size differs between `before` and `after`: the ones whose terminal needs a new size. */
export function changedPanes(before: LayoutState, after: LayoutState): PaneId[] {
  const was = boxes(before);
  const now = boxes(after);
  return after.order.filter((id) => {
    const a = was.get(id);
    const b = now.get(id);
    return !a || !b || Math.abs(a.w - b.w) > EPSILON || Math.abs(a.h - b.h) > EPSILON;
  });
}
