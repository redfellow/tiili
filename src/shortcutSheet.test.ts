// @harvaaja-test-tier: fast
import { describe, expect, it } from "vitest";
import type { Platform } from "./keymap";
import { DEFAULT_SETTINGS } from "./settings";
import {
  chordAccelerator,
  chordText,
  filterSheet,
  keyParts,
  menuChord,
  sheetGroups,
  sheetOptions,
  type SheetOptions,
  type SheetRow,
} from "./shortcutSheet";
import { SHORTCUT_GROUPS } from "./shortcuts";

const base: SheetOptions = { platform: "macos", altFocusesPanes: true, ctrlVPastes: false, ctrlCCopies: false };

function row(options: SheetOptions, action: string): SheetRow | undefined {
  return sheetGroups(options)
    .flatMap((g) => g.rows)
    .find((r) => r.action === action);
}

describe("sheetGroups", () => {
  it("groups the rows in the groups' order, with nothing for Heynote, which has no keys", () => {
    const groups = sheetGroups(base);
    expect(groups.map((g) => g.group)).toEqual(SHORTCUT_GROUPS);
    expect(row(base, "pane:heynote")).toBeUndefined();
    expect(groups[0]?.rows[0]).toEqual({ action: "pane:new", label: "New pane", keys: "{⌘T}" });
  });

  it.each<[Platform, string]>([
    ["macos", "{⌘/}"],
    ["windows", "{Ctrl+Shift+/}"],
    ["linux", "{Ctrl+Shift+/}"],
  ])("shows the platform's keys: the sheet's own shortcut on %s is %s", (platform, keys) => {
    expect(row({ ...base, platform }, "shortcuts")?.keys).toBe(keys);
  });

  it("Alt keys off: Alt+1–9 and Alt+arrows show as off on Windows and Linux", () => {
    const off = { ...base, platform: "linux" as const, altFocusesPanes: false };
    expect(row(off, "pane:focus")).toMatchObject({ keys: null, note: "Off in Settings › Keyboard" });
    expect(row(off, "focus:direction")?.keys).toBeNull();
    expect(row(off, "focus:next")?.keys).toBe("{Ctrl+Shift+]}");
    // macOS uses ⌘ and ⌥⌘, which the setting leaves alone.
    expect(row({ ...base, altFocusesPanes: false }, "pane:focus")?.keys).toBe("{⌘1}–{⌘9}");
  });

  it("Ctrl+V pastes and Ctrl+C copies: the plain keys join the Shift ones", () => {
    const on = { ...base, platform: "windows" as const, ctrlVPastes: true, ctrlCCopies: true };
    expect(row(on, "clipboard:paste")?.keys).toBe("{Ctrl+Shift+V} or {Ctrl+V}");
    expect(row(on, "clipboard:copy")).toMatchObject({
      keys: "{Ctrl+Shift+C} or {Ctrl+C}",
      note: "Ctrl+C copies only while text is selected",
    });
    expect(row({ ...on, ctrlVPastes: false, ctrlCCopies: false }, "clipboard:paste")?.keys).toBe("{Ctrl+Shift+V}");
  });

  it("leaves out what the window cannot do", () => {
    expect(row({ ...base, unavailable: ["attention:next"] }, "attention:next")).toBeUndefined();
  });
});

describe("sheetOptions", () => {
  it("reads the settings as the keymap does: Ctrl+V and Ctrl+C on by default on Windows, off on Linux", () => {
    expect(sheetOptions(DEFAULT_SETTINGS, "windows", true)).toMatchObject({ ctrlVPastes: true, unavailable: [] });
    expect(sheetOptions(DEFAULT_SETTINGS, "linux", true)).toMatchObject({ ctrlVPastes: false, ctrlCCopies: false });
    expect(sheetOptions(DEFAULT_SETTINGS, "macos", false).unavailable).toEqual(["attention:next"]);
  });
});

describe("filterSheet", () => {
  const groups = sheetGroups(base);
  const labels = (query: string) => filterSheet(groups, query).flatMap((g) => g.rows.map((r) => r.label));

  it("keeps everything for an empty query", () => {
    expect(filterSheet(groups, "  ")).toBe(groups);
  });

  it("matches every word against the label, ignoring case", () => {
    expect(labels("MINIMIZE")).toEqual(["Minimize pane", "Restore the pane minimized last"]);
    expect(labels("next tab")).toEqual(["Next tab", "Move pane to the next tab"]);
  });

  it("matches the group and the keys, with the macOS symbols spelled out", () => {
    expect(labels("layout")).toEqual(["Move pane", "Reset layout"]);
    expect(labels("⌘J")).toEqual(["Focus the pane that needs you"]);
    expect(labels("option shift")).toEqual(["Restore the pane minimized last"]);
  });

  it("knows the text size items as zoom", () => {
    expect(labels("zoom")).toEqual(["Larger text", "Smaller text", "Reset text size"]);
  });

  it("drops groups left empty, and finds nothing for a word nowhere", () => {
    expect(filterSheet(groups, "zen").map((g) => g.group)).toEqual(["View"]);
    expect(filterSheet(groups, "zzz")).toEqual([]);
  });
});

describe("keyParts", () => {
  it("splits key caps from the words between them", () => {
    expect(keyParts("{⇧⌘]} or {⌃Tab}")).toEqual([
      { cap: true, text: "⇧⌘]" },
      { cap: false, text: " or " },
      { cap: true, text: "⌃Tab" },
    ]);
    expect(keyParts("{⌥⌘} + arrow")).toEqual([{ cap: true, text: "⌥⌘" }, { cap: false, text: " + arrow" }]);
  });
});

describe("menu chords", () => {
  it.each<[string, Platform, string, string]>([
    ["tab:new", "macos", "⇧⌘T", "Shift+Cmd+KeyT"],
    ["tab:new", "windows", "Ctrl+Alt+Shift+T", "Ctrl+Alt+Shift+KeyT"],
    ["zen", "macos", "⇧⌘↩", "Shift+Cmd+Enter"],
    ["zen", "linux", "Ctrl+Shift+Enter", "Ctrl+Shift+Enter"],
    ["shortcuts", "macos", "⌘/", "Cmd+Slash"],
    ["find:next", "windows", "F3", "F3"],
    ["focus:next", "linux", "Ctrl+Shift+]", "Ctrl+Shift+BracketRight"],
  ])("%s on %s shows %s, accelerator %s", (action, platform, text, accelerator) => {
    const chord = menuChord(action as never, platform);
    expect(chord).toBeDefined();
    expect(chordText(chord!, platform)).toBe(text);
    expect(chordAccelerator(chord!)).toBe(accelerator);
  });

  it("has none for Heynote", () => {
    expect(menuChord("pane:heynote", "macos")).toBeUndefined();
  });
});
