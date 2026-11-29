// @harvaaja-test-tier: fast
import { describe, expect, it } from "vitest";
import {
  addPane,
  changedPanes,
  emptyLayout,
  focusNeighbour,
  move,
  removePane,
  reset,
  resizeTrack,
  setArea,
  setMode,
  swap,
  type Axis,
  type Direction,
  type LayoutState,
} from "./model";

/** A layout with panes 1..n opened in order. */
function opened(n: number): LayoutState {
  let state = emptyLayout();
  for (let id = 1; id <= n; id++) state = addPane(state, id);
  return state;
}

function sizes(values: number[]) {
  return values.map((v) => expect.closeTo(v, 9));
}

describe("resizeTrack", () => {
  // [name, axis, divider, delta, min, expected sizes of that axis] on a 3×3 grid
  const cases: [string, Axis, number, number, number, number[]][] = [
    ["Divider drag resizes PTYs on release: column divider grows the left column", "col", 0, 0.1, 0.05, [1 / 3 + 0.1, 1 / 3 - 0.1, 1 / 3]],
    ["Divider drag resizes PTYs on release: row divider grows the lower row", "row", 1, -0.1, 0.05, [1 / 3, 1 / 3 - 0.1, 1 / 3 + 0.1]],
    ["Minimum size: dragging right stops at the right neighbour's minimum", "col", 1, 0.5, 0.1, [1 / 3, 1 / 3 + 1 / 3 - 0.1, 0.1]],
    ["Minimum size: dragging left stops at the left neighbour's minimum", "col", 0, -0.5, 0.1, [0.1, 2 / 3 - 0.1, 1 / 3]],
    ["A divider that does not exist changes nothing", "col", 2, 0.1, 0.05, [1 / 3, 1 / 3, 1 / 3]],
  ];
  it.each(cases)("%s", (_name, axis, divider, delta, min, expected) => {
    const next = resizeTrack(opened(9), axis, divider, delta, min);
    expect(axis === "col" ? next.colSizes : next.rowSizes).toEqual(sizes(expected));
    const other = axis === "col" ? next.rowSizes : next.colSizes;
    expect(other).toEqual(sizes([1 / 3, 1 / 3, 1 / 3]));
  });
});

describe("swap and move", () => {
  it("Drag swap: A and B exchange grid positions", () => {
    expect(swap(opened(4), 1, 4).order).toEqual([4, 2, 3, 1]);
  });

  // [name, panes, pane, direction, expected order]
  const cases: [string, number, number, Direction, number[]][] = [
    ["Keyboard move: right swaps with the right-hand neighbour", 4, 1, "right", [2, 1, 3, 4]],
    ["Keyboard move: down swaps with the pane below", 4, 2, "down", [1, 4, 3, 2]],
    ["Keyboard move: up swaps with the pane above", 4, 3, "up", [3, 2, 1, 4]],
    ["Keyboard move: left swaps with the left-hand neighbour", 4, 4, "left", [1, 2, 4, 3]],
    ["Edge of grid: left in the leftmost column does nothing", 4, 3, "left", [1, 2, 3, 4]],
    ["Edge of grid: right in the rightmost column does nothing", 4, 2, "right", [1, 2, 3, 4]],
    ["Edge of grid: up in the top row does nothing", 4, 1, "up", [1, 2, 3, 4]],
    ["Edge of grid: down in the bottom row does nothing", 4, 4, "down", [1, 2, 3, 4]],
    ["Edge of grid: right at the end of a short last row does nothing", 5, 5, "right", [1, 2, 3, 4, 5]],
    ["Short last row: down with no pane straight below swaps with its last pane", 5, 3, "down", [1, 2, 5, 4, 3]],
  ];
  it.each(cases)("%s", (_name, n, id, dir, expected) => {
    expect(move(opened(n), id, dir).order).toEqual(expected);
  });
});

describe("reset", () => {
  it("Reset: all rows and columns return to equal sizes", () => {
    let state = resizeTrack(opened(6), "col", 0, 0.2, 0.05);
    state = resizeTrack(state, "row", 0, -0.1, 0.05);
    const next = reset(state);
    expect(next.colSizes).toEqual(sizes([1 / 3, 1 / 3, 1 / 3]));
    expect(next.rowSizes).toEqual(sizes([0.5, 0.5]));
    expect(next.order).toEqual(state.order);
  });
});

describe("re-flow", () => {
  const resized = (n: number) => resizeTrack(resizeTrack(opened(n), "col", 0, 0.2, 0.05), "row", 0, 0.1, 0.05);

  // [name, panes before, change, expected cols, rows, column sizes, row sizes]
  const cases: [string, number, (s: LayoutState) => LayoutState, number, number, number[], number[]][] = [
    ["Same shape: a 2×2 grid gaining a pane keeps both axes", 3, (s) => addPane(s, 9), 2, 2, [0.7, 0.3], [0.6, 0.4]],
    ["Same shape: a 2×2 grid losing a pane keeps both axes", 4, (s) => removePane(s, 2), 2, 2, [0.7, 0.3], [0.6, 0.4]],
    ["Shape changes: 2×1 to 2×2 keeps the columns and evens the rows", 2, (s) => addPane(s, 9), 2, 2, [0.7, 0.3], [0.5, 0.5]],
    ["Shape changes: 2×2 to 3×2 evens the columns and keeps the rows", 4, (s) => addPane(s, 9), 3, 2, [1 / 3, 1 / 3, 1 / 3], [0.6, 0.4]],
    ["Shape changes: closing 2×2 to 2×1 keeps the columns and leaves one row", 3, (s) => removePane(s, 1), 2, 1, [0.7, 0.3], [1]],
  ];
  it.each(cases)("%s", (_name, n, change, cols, rows, colSizes, rowSizes) => {
    const next = change(resized(n));
    expect([next.cols, next.rows]).toEqual([cols, rows]);
    expect(next.colSizes).toEqual(sizes(colSizes));
    expect(next.rowSizes).toEqual(sizes(rowSizes));
  });

  // [name, panes, mode, expected cols, rows, column sizes, row sizes] after resizing in Grid mode
  const modeCases: [string, number, Parameters<typeof setMode>[1], number, number, number[], number[]][] = [
    ["Tiling mode change re-flows: 5 panes go from 3×2 in Grid mode to 1×5 stacked", 5, "rows", 1, 5, [1], [0.2, 0.2, 0.2, 0.2, 0.2]],
    ["Tiling mode sizes: 5 panes side by side are 5×1", 5, "columns", 5, 1, [0.2, 0.2, 0.2, 0.2, 0.2], [1]],
    ["Tiling mode sizes: 5 panes in a tall grid are 2×3", 5, "tall", 2, 3, [0.5, 0.5], [1 / 3, 1 / 3, 1 / 3]],
    ["Tiling mode sizes: 5 panes in a wide grid keep the 3×2 sizes", 5, "wide", 3, 2, [1 / 3 + 0.2, 1 / 3 - 0.2, 1 / 3], [0.6, 0.4]],
  ];
  it.each(modeCases)("%s", (_name, n, mode, cols, rows, colSizes, rowSizes) => {
    const before = resized(n);
    expect([before.cols, before.rows]).toEqual([3, 2]);
    const next = setMode(before, mode);
    expect(next.mode).toBe(mode);
    expect(next.order).toEqual(before.order);
    expect([next.cols, next.rows]).toEqual([cols, rows]);
    expect(next.colSizes).toEqual(sizes(colSizes));
    expect(next.rowSizes).toEqual(sizes(rowSizes));
  });

  it("A mode set on an empty layout tiles the panes added later", () => {
    let state = emptyLayout("rows");
    for (let id = 1; id <= 3; id++) state = addPane(state, id);
    expect([state.cols, state.rows]).toEqual([1, 3]);
  });

  // Pane areas in cells: a portrait window about 790 px wide, a landscape one, and areas near the 2-pane threshold.
  const portrait = { cols: 98, rows: 70 };
  const landscape = { cols: 200, rows: 58 };
  const nearWide = { cols: 175, rows: 50 };
  const nearTall = { cols: 160, rows: 50 };
  /** Panes 1..n opened in `area`, then the first column and row dividers dragged where they exist. */
  const fitted = (n: number, area: { cols: number; rows: number }, mode: Parameters<typeof setMode>[1] = "grid") => {
    let state = setArea(emptyLayout(mode), area);
    for (let id = 1; id <= n; id++) state = addPane(state, id);
    return resizeTrack(resizeTrack(state, "col", 0, 0.2, 0.05), "row", 0, 0.1, 0.05);
  };

  // [name, start, change, expected cols, rows, column sizes, row sizes]
  const areaCases: [string, () => LayoutState, (s: LayoutState) => LayoutState, number, number, number[], number[]][] = [
    ["Portrait windows get rows: 2 panes open one above the other", () => fitted(1, portrait), (s) => addPane(s, 9), 1, 2, [1], [0.5, 0.5]],
    ["Portrait windows get rows: 3 panes open one above the other", () => fitted(2, portrait), (s) => addPane(s, 9), 1, 3, [1], [1 / 3, 1 / 3, 1 / 3]],
    ["Grid sizes: 3 panes in a landscape window are 2×2", () => fitted(2, landscape), (s) => addPane(s, 9), 2, 2, [0.7, 0.3], [0.5, 0.5]],
    ["Settled resize re-flows: side by side panes stack in a portrait window", () => fitted(2, landscape), (s) => setArea(s, portrait), 1, 2, [1], [0.5, 0.5]],
    ["Settled resize re-flows: a resize that keeps the grid keeps both axes' sizes", () => fitted(4, landscape), (s) => setArea(s, { cols: 180, rows: 60 }), 2, 2, [0.7, 0.3], [0.6, 0.4]],
    ["Hysteresis: stacked panes stay stacked just past the threshold", () => fitted(2, portrait), (s) => setArea(s, nearWide), 1, 2, [1], [0.6, 0.4]],
    ["Hysteresis: a pane opening chooses afresh", () => fitted(4, landscape), (s) => addPane(s, 9), 3, 2, [1 / 3, 1 / 3, 1 / 3], [0.6, 0.4]],
    ["Hysteresis: a change to Grid mode chooses afresh", () => fitted(2, nearTall, "columns"), (s) => setMode(s, "grid"), 1, 2, [1], [0.5, 0.5]],
    ["Tiling mode sizes: Side by side ignores a portrait window", () => fitted(2, landscape, "columns"), (s) => setArea(s, portrait), 2, 1, [0.7, 0.3], [1]],
  ];
  it.each(areaCases)("%s", (_name, start, change, cols, rows, colSizes, rowSizes) => {
    const next = change(start());
    expect([next.cols, next.rows]).toEqual([cols, rows]);
    expect(next.colSizes).toEqual(sizes(colSizes));
    expect(next.rowSizes).toEqual(sizes(rowSizes));
  });

  it("Close keeps the order of the remaining panes", () => {
    expect(removePane(opened(4), 2).order).toEqual([1, 3, 4]);
  });
});

describe("focusNeighbour", () => {
  // [name, layout, from, direction, pane that takes the focus]
  const uneven: LayoutState = { ...opened(5), colSizes: [0.2, 0.2, 0.6] };
  const cases: [string, LayoutState, number, Direction, number | undefined][] = [
    ["2×2: right of pane 1 is pane 2", opened(4), 1, "right", 2],
    ["2×2: below pane 1 is pane 3", opened(4), 1, "down", 3],
    ["2×2: above pane 4 is pane 2", opened(4), 4, "up", 2],
    ["2×2: left of pane 4 is pane 3", opened(4), 4, "left", 3],
    ["Edge: nothing left of pane 1", opened(4), 1, "left", undefined],
    ["Edge: nothing above pane 2", opened(4), 2, "up", undefined],
    ["Edge: nothing right of a row's last pane", opened(3), 3, "right", undefined],
    ["Columns: right of pane 1 is the touching pane 2, not pane 3", opened(3), 1, "right", 2],
    // 5 panes: 1 2 3 over a short last row of 4 and 5, each half the width.
    ["Short last row: below pane 1 is pane 4", opened(5), 1, "down", 4],
    ["Short last row: below pane 3 is pane 5", opened(5), 3, "down", 5],
    ["Short last row: below the middle pane, which both halves share equally, is the first, pane 4", opened(5), 2, "down", 4],
    ["Short last row: above pane 5 is pane 3, whose centre is nearest", opened(5), 5, "up", 3],
    ["Short last row: above pane 4 is pane 1", opened(5), 4, "up", 1],
    ["Short last row: right of pane 4 is pane 5 in its own row, not pane 3 above", opened(5), 4, "right", 5],
    ["Short last row: nothing below the last row", opened(5), 5, "down", undefined],
    // Resized columns 0.2, 0.2, 0.6 over the halves 0–0.5 and 0.5–1.
    ["Resized: above pane 4 (0–0.5) is pane 2, the nearest of the three it shares columns with", uneven, 4, "up", 2],
    ["Resized: above pane 5 (0.5–1) is pane 3, the only one sharing its columns", uneven, 5, "up", 3],
    ["Resized: below pane 2 (0.2–0.4) is pane 4, which shares its columns", uneven, 2, "down", 4],
    ["Resized: below pane 3 (0.4–1) is pane 5, nearer than pane 4", uneven, 3, "down", 5],
    ["Rows: below pane 1 is pane 2", setMode(opened(3), "rows"), 1, "down", 2],
    ["Rows: nothing right of a stacked pane", setMode(opened(3), "rows"), 2, "right", undefined],
    ["One pane: nowhere to go", opened(1), 1, "right", undefined],
    ["A pane not in the layout goes nowhere", opened(4), 9, "right", undefined],
  ];
  it.each(cases)("%s", (_name, state, from, dir, expected) => {
    expect(focusNeighbour(state, from, dir)).toBe(expected);
  });
});

describe("changedPanes", () => {
  const widened = (s: LayoutState) => resizeTrack(s, "col", 0, 0.1, 0.05);

  // [name, before, after, panes whose size changed]
  const cases: [string, LayoutState, LayoutState, number[]][] = [
    ["Divider drag resizes PTYs on release: a column divider changes only the panes in those columns", opened(9), widened(opened(9)), [1, 2, 4, 5, 7, 8]],
    ["A row divider changes only the panes in those rows", opened(9), resizeTrack(opened(9), "row", 1, 0.1, 0.05), [4, 5, 6, 7, 8, 9]],
    ["A column divider leaves a short last row alone", opened(5), widened(opened(5)), [1, 2]],
    ["Swapping panes of the same size changes no size", opened(4), swap(opened(4), 1, 4), []],
    ["Swapping into a wider column changes both sizes", widened(opened(4)), swap(widened(opened(4)), 1, 2), [2, 1]],
    ["A drag that ends where it started changes nothing", opened(4), resizeTrack(opened(4), "col", 0, 0, 0.05), []],
  ];
  it.each(cases)("%s", (_name, before, after, expected) => {
    expect(changedPanes(before, after)).toEqual(expected);
  });
});
