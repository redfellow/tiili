import { describe, expect, it } from "vitest";
import { paneText, type TextBuffer } from "./paneText";

/** A buffer of `rows`, each `[text, wrapped]`, whose screen starts at `baseY`. */
function buffer(rows: [string, boolean?][], baseY: number): TextBuffer {
  return {
    length: rows.length,
    baseY,
    getLine: (y) => {
      const row = rows[y];
      if (!row) return undefined;
      const [text, wrapped = false] = row;
      return { isWrapped: wrapped, translateToString: (trim) => (trim ? text.trimEnd() : text) };
    },
  };
}

describe("paneText", () => {
  const rows: [string, boolean?][] = [
    ["old 1"],
    ["old 2"],
    ["$ echo hi   "],
    ["hi"],
    ["$ "],
    [""],
  ];

  it("reads the screen without the scrollback above it or empty rows below", () => {
    expect(paneText(buffer(rows, 2), 4)).toBe("$ echo hi\nhi\n$\n");
  });

  it("reads the last lines of scrollback and screen", () => {
    expect(paneText(buffer(rows, 2), 4, 4)).toBe("old 2\n$ echo hi\nhi\n$\n");
    expect(paneText(buffer(rows, 2), 4, 100)).toBe("old 1\nold 2\n$ echo hi\nhi\n$\n");
  });

  it("joins rows the terminal wrapped back into one line", () => {
    const wrapped: [string, boolean?][] = [["abc  "], ["def", true], ["next"]];
    expect(paneText(buffer(wrapped, 0), 3)).toBe("abc  def\nnext\n");
  });

  it("is empty for an empty screen", () => {
    expect(paneText(buffer([[""], [""]], 0), 2)).toBe("");
  });
});
