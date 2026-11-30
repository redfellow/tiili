// @harvaaja-test-tier: fast
import { describe, expect, it } from "vitest";
import type { MenuItem } from "./backend";
import { nativeItems } from "./backend-tauri";
import { menuKeyIndex, menuRows } from "./context-menu";

const noop = () => undefined;
const shown = (items: MenuItem[], platform: "macos" | "linux" = "macos") =>
  menuRows(items, platform).map((row) =>
    row.kind === "separator" ? "---" : row.kind === "heading" ? `# ${row.label}` : `${row.sub ? "  " : ""}${row.label}${row.hint ? ` [${row.hint}]` : ""}`,
  );

describe("menuKeyIndex", () => {
  it.each<[string, string, number, number]>([
    ["Down from none goes to the first", "ArrowDown", -1, 0],
    ["Down steps", "ArrowDown", 0, 1],
    ["Down wraps from the last", "ArrowDown", 2, 0],
    ["Up from none goes to the last", "ArrowUp", -1, 2],
    ["Up wraps from the first", "ArrowUp", 0, 2],
    ["Home goes to the first", "Home", 2, 0],
    ["End goes to the last", "End", 0, 2],
  ])("%s", (_name, key, current, expected) => {
    expect(menuKeyIndex(key, current, 3)).toBe(expected);
  });

  it("ignores other keys and empty menus", () => {
    expect(menuKeyIndex("a", 0, 3)).toBeNull();
    expect(menuKeyIndex("Enter", 0, 3)).toBeNull();
    expect(menuKeyIndex("ArrowDown", -1, 0)).toBeNull();
  });
});

describe("menuRows", () => {
  it("shows a submenu as its label heading its indented items, set off by separators", () => {
    const items: MenuItem[] = [
      { label: "Restore", action: noop },
      { label: "Move to Tab", items: [{ label: "1 zsh", action: noop }, { separator: true }, { label: "New Tab", action: noop }] },
      { separator: true },
      { label: "Close", action: noop },
    ];
    expect(shown(items)).toEqual(["Restore", "---", "# Move to Tab", "  1 zsh", "---", "  New Tab", "---", "Close"]);
  });

  it("names a nested submenu after its parent", () => {
    const items: MenuItem[] = [{ label: "A", items: [{ label: "B", items: [{ label: "C", action: noop }] }] }];
    expect(shown(items)).toEqual(["# A", "# A ▸ B", "  C"]);
  });

  it("drops separators at the ends and repeated ones", () => {
    const items: MenuItem[] = [{ separator: true }, { label: "A", action: noop }, { separator: true }, { separator: true }, { label: "B", action: noop }, { separator: true }];
    expect(shown(items)).toEqual(["A", "---", "B"]);
  });

  it("shows each item's shortcut as the platform writes it", () => {
    const items: MenuItem[] = [{ label: "New Pane", action: noop, accelerator: { code: "KeyT", mods: ["ctrl", "shift"] } }];
    expect(shown(items, "linux")).toEqual(["New Pane [Ctrl+Shift+T]"]);
    expect(shown([{ label: "Find…", action: noop, accelerator: { code: "KeyF", mods: ["meta"] } }])).toEqual(["Find… [⌘F]"]);
  });
});

describe("nativeItems", () => {
  const items: MenuItem[] = [{ label: "Close Pane", action: noop, accelerator: { code: "KeyW", mods: ["shift", "ctrl"] } }];

  it("gives macOS and Windows menus the accelerator", () => {
    expect(nativeItems(items, "windows")[0]).toMatchObject({ text: "Close Pane", accelerator: "Ctrl+Shift+KeyW" });
    expect(nativeItems([{ ...items[0]!, accelerator: { code: "KeyW", mods: ["meta"] } } as MenuItem], "macos")[0])
      .toMatchObject({ text: "Close Pane", accelerator: "Cmd+KeyW" });
  });

  it("puts the shortcut in the text on Linux, whose popped-up menus show no accelerators", () => {
    const [item] = nativeItems(items, "linux");
    expect(item).toMatchObject({ text: "Close Pane (Ctrl+Shift+W)" });
    expect(item).not.toHaveProperty("accelerator");
  });
});
