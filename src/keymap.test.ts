// @harvaaja-test-tier: fast
import { describe, expect, it } from "vitest";
import {
  attentionShortcut,
  clipboardAction,
  findAction,
  focusAction,
  indexHintKey,
  layoutAction,
  lineEditInput,
  minimizeAction,
  paneAction,
  settingsShortcut,
  shortcutsShortcut,
  tabAction,
  type ClipboardAction,
  type FindAction,
  type FocusAction,
  type KeyChord,
  type LayoutAction,
  type MinimizeAction,
  type PaneAction,
  type Platform,
  type TabAction,
  type ZoomAction,
  zenAction,
  wheelZoom,
  WHEEL_ZOOM_PIXELS,
  zoomAction,
} from "./keymap";

function chord(key: string, mods: Partial<Omit<KeyChord, "key">> = {}): KeyChord {
  return { key, ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, ...mods };
}

const cases: [string, Platform, KeyChord, ClipboardAction | null][] = [
  ["macOS Edit menu: ⌘C copies", "macos", chord("c", { metaKey: true }), "copy"],
  ["macOS Edit menu: ⌘V pastes", "macos", chord("v", { metaKey: true }), "paste"],
  ["macOS Edit menu: ⌘A selects all", "macos", chord("a", { metaKey: true }), "selectAll"],
  ["macOS: Ctrl+Shift+C is not a clipboard key", "macos", chord("C", { ctrlKey: true, shiftKey: true }), null],
  ["Windows and Linux shortcuts: Ctrl+Shift+C copies on Windows", "windows", chord("C", { ctrlKey: true, shiftKey: true }), "copy"],
  ["Windows and Linux shortcuts: Ctrl+Shift+V pastes on Windows", "windows", chord("V", { ctrlKey: true, shiftKey: true }), "paste"],
  ["Windows and Linux shortcuts: Ctrl+Shift+C copies on Linux", "linux", chord("C", { ctrlKey: true, shiftKey: true }), "copy"],
  ["Windows and Linux shortcuts: Ctrl+Shift+V pastes on Linux", "linux", chord("V", { ctrlKey: true, shiftKey: true }), "paste"],
  ["Interrupt: Ctrl+C reaches the shell on macOS", "macos", chord("c", { ctrlKey: true }), null],
  ["Interrupt: Ctrl+C reaches the shell on Windows", "windows", chord("c", { ctrlKey: true }), null],
  ["Interrupt: Ctrl+C reaches the shell on Linux", "linux", chord("c", { ctrlKey: true }), null],
  ["Linux: Ctrl+V without Shift reaches the shell", "linux", chord("v", { ctrlKey: true }), null],
  ["Select All: Ctrl+Shift+A selects all on Windows", "windows", chord("A", { ctrlKey: true, shiftKey: true }), "selectAll"],
  ["Select All: Ctrl+Shift+A selects all on Linux", "linux", chord("A", { ctrlKey: true, shiftKey: true }), "selectAll"],
  ["Linux: plain Ctrl+A (start of line) reaches the shell", "linux", chord("a", { ctrlKey: true }), null],
  ["macOS: Ctrl+Shift+A is not a clipboard key", "macos", chord("A", { ctrlKey: true, shiftKey: true }), null],
  ["Plain letters reach the shell", "linux", chord("c"), null],
];

describe("clipboardAction", () => {
  it.each(cases)("%s", (_name, platform, event, expected) => {
    expect(clipboardAction(event, platform)).toBe(expected);
  });
});

const ctrlVCases: [string, Platform, KeyChord, ClipboardAction | null][] = [
  ["Ctrl+V pastes: plain Ctrl+V pastes on Linux", "linux", chord("v", { ctrlKey: true }), "paste"],
  ["Ctrl+V pastes: plain Ctrl+V pastes on Windows", "windows", chord("v", { ctrlKey: true }), "paste"],
  ["Ctrl+V pastes: Ctrl+Shift+V still pastes", "linux", chord("V", { ctrlKey: true, shiftKey: true }), "paste"],
  ["Ctrl+V pastes: plain Ctrl+C still interrupts", "linux", chord("c", { ctrlKey: true }), null],
  ["Ctrl+V pastes: Ctrl+Alt+V (AltGr on Windows) is not a clipboard key", "windows", chord("v", { ctrlKey: true, altKey: true }), null],
  ["Ctrl+V pastes: macOS leaves Ctrl+V to the shell", "macos", chord("v", { ctrlKey: true }), null],
];

describe("clipboardAction with Ctrl+C copies on and a selection", () => {
  it.each([
    ["Linux: plain Ctrl+C copies", "linux", chord("c", { ctrlKey: true }), "copy"],
    ["Windows: plain Ctrl+C copies", "windows", chord("c", { ctrlKey: true }), "copy"],
    ["Ctrl+Shift+C still copies", "linux", chord("C", { ctrlKey: true, shiftKey: true }), "copy"],
    ["Plain Ctrl+V still reaches the shell", "linux", chord("v", { ctrlKey: true }), null],
    ["Ctrl+Alt+C is not a clipboard key", "linux", chord("c", { ctrlKey: true, altKey: true }), null],
    ["macOS leaves Ctrl+C to the shell", "macos", chord("c", { ctrlKey: true }), null],
  ] as [string, Platform, KeyChord, ClipboardAction | null][])("%s", (_name, platform, event, expected) => {
    expect(clipboardAction(event, platform, false, true)).toBe(expected);
  });
});

describe("clipboardAction with Ctrl+V pastes on", () => {
  it.each(ctrlVCases)("%s", (_name, platform, event, expected) => {
    expect(clipboardAction(event, platform, true)).toBe(expected);
  });
});

const NEW: PaneAction = { type: "new" };
const CLOSE: PaneAction = { type: "close" };
const focus = (index: number): PaneAction => ({ type: "focus", index });
const NEW_WINDOW: PaneAction = { type: "newWindow" };
const MOVE_TO_NEW_WINDOW: PaneAction = { type: "moveToNewWindow" };

const paneCases: [string, Platform, KeyChord, PaneAction | null][] = [
  ["Open and close: ⌘T opens a pane on macOS", "macos", chord("t", { metaKey: true }), NEW],
  ["Open and close: ⌘W closes the pane on macOS", "macos", chord("w", { metaKey: true }), CLOSE],
  ["Focus by number: ⌘1 focuses pane 1 on macOS", "macos", chord("1", { metaKey: true }), focus(0)],
  ["Focus by number: ⌘2 focuses pane 2 on macOS", "macos", chord("2", { metaKey: true }), focus(1)],
  ["Focus by number: ⌘9 focuses pane 9 on macOS", "macos", chord("9", { metaKey: true }), focus(8)],
  ["Open and close: Ctrl+Shift+T opens a pane on Windows", "windows", chord("T", { ctrlKey: true, shiftKey: true }), NEW],
  ["Open and close: Ctrl+Shift+W closes the pane on Windows", "windows", chord("W", { ctrlKey: true, shiftKey: true }), CLOSE],
  ["Open and close: Ctrl+Shift+T opens a pane on Linux", "linux", chord("T", { ctrlKey: true, shiftKey: true }), NEW],
  ["Open and close: Ctrl+Shift+W closes the pane on Linux", "linux", chord("W", { ctrlKey: true, shiftKey: true }), CLOSE],
  ["Focus by number: Alt+2 focuses pane 2 on Windows", "windows", chord("2", { altKey: true }), focus(1)],
  ["Focus by number: Alt+1 focuses pane 1 on Linux", "linux", chord("1", { altKey: true }), focus(0)],
  ["Focus by number: Alt+9 focuses pane 9 on Linux", "linux", chord("9", { altKey: true }), focus(8)],
  ["Ctrl+T reaches the shell on Linux", "linux", chord("t", { ctrlKey: true }), null],
  ["Ctrl+W reaches the shell on Windows", "windows", chord("w", { ctrlKey: true }), null],
  ["Ctrl+1 reaches the shell on Linux", "linux", chord("1", { ctrlKey: true }), null],
  ["Ctrl+T reaches the shell on macOS", "macos", chord("t", { ctrlKey: true }), null],
  ["Alt+0 is not a pane key", "linux", chord("0", { altKey: true }), null],
  ["⌘0 is not a pane key", "macos", chord("0", { metaKey: true }), null],
  ["macOS: Ctrl+Shift+T is not a pane key", "macos", chord("T", { ctrlKey: true, shiftKey: true }), null],
  ["macOS: Alt+1 is not a pane key", "macos", chord("1", { altKey: true }), null],
  ["macOS: ⌘⇧T is not a pane key", "macos", chord("T", { metaKey: true, shiftKey: true }), null],
  ["Windows: Meta+T is not a pane key", "windows", chord("t", { metaKey: true }), null],
  ["Linux: Meta+1 is not a pane key", "linux", chord("1", { metaKey: true }), null],
  ["Linux: Ctrl+Alt+1 is not a pane key", "linux", chord("1", { ctrlKey: true, altKey: true }), null],
  ["Windows and Linux shortcuts: Ctrl+Shift+C stays a clipboard key", "linux", chord("C", { ctrlKey: true, shiftKey: true }), null],
  ["Plain letters reach the shell", "macos", chord("t"), null],
  ["Open a second window: ⌘N is kept from the shell on macOS", "macos", chord("n", { metaKey: true }), NEW_WINDOW],
  ["Open a second window: Ctrl+Shift+N on Windows", "windows", chord("N", { ctrlKey: true, shiftKey: true }), NEW_WINDOW],
  ["Open a second window: Ctrl+Shift+N on Linux", "linux", chord("N", { ctrlKey: true, shiftKey: true }), NEW_WINDOW],
  ["Ctrl+N reaches the shell on Linux", "linux", chord("n", { ctrlKey: true }), null],
  ["macOS: ⌘⇧N is not a pane key", "macos", chord("N", { metaKey: true, shiftKey: true }), null],
  ["Move to a new window: ⌃⌘N on macOS", "macos", chord("n", { ctrlKey: true, metaKey: true }), MOVE_TO_NEW_WINDOW],
  ["Move to a new window: Ctrl+Alt+Shift+N on Windows", "windows", chord("N", { ctrlKey: true, altKey: true, shiftKey: true }), MOVE_TO_NEW_WINDOW],
  ["Move to a new window: Ctrl+Alt+Shift+N on Linux", "linux", chord("N", { ctrlKey: true, altKey: true, shiftKey: true }), MOVE_TO_NEW_WINDOW],
  ["macOS: ⌃⌘⇧N is not a pane key", "macos", chord("N", { ctrlKey: true, metaKey: true, shiftKey: true }), null],
  ["macOS: Ctrl+Alt+Shift+N is not a pane key", "macos", chord("N", { ctrlKey: true, altKey: true, shiftKey: true }), null],
  ["Linux: Ctrl+Alt+N reaches the shell", "linux", chord("n", { ctrlKey: true, altKey: true }), null],
  ["Windows: Ctrl+Meta+N is not a pane key", "windows", chord("n", { ctrlKey: true, metaKey: true }), null],
];

describe("paneAction", () => {
  it.each(paneCases)("%s", (_name, platform, event, expected) => {
    expect(paneAction(event, platform)).toEqual(expected);
  });
});

/** A digit key as a keyboard event gives it: `key` is what the layout types, `code` the physical key. */
const digitKey = (key: string, code: string, mods: Partial<Omit<KeyChord, "key">>): KeyChord => ({ ...chord(key, mods), code });

const digitCases: [string, Platform, KeyChord, PaneAction | null][] = [
  ["Focus by number on AZERTY: ⌘& (the 1 key) focuses pane 1 on macOS", "macos", digitKey("&", "Digit1", { metaKey: true }), focus(0)],
  ["Focus by number on AZERTY: ⌘é (the 2 key) focuses pane 2 on macOS", "macos", digitKey("é", "Digit2", { metaKey: true }), focus(1)],
  ["Focus by number on AZERTY: Alt+& focuses pane 1 on Linux", "linux", digitKey("&", "Digit1", { altKey: true }), focus(0)],
  ["Focus by number on AZERTY: Alt+ç (the 9 key) focuses pane 9 on Windows", "windows", digitKey("ç", "Digit9", { altKey: true }), focus(8)],
  ["Focus by number: the numpad's 3 focuses pane 3", "macos", digitKey("3", "Numpad3", { metaKey: true }), focus(2)],
  ["Focus by number: a 1 typed on another key is not a pane key", "macos", digitKey("1", "KeyQ", { metaKey: true }), null],
  ["Focus by number on AZERTY: ⌘à (the 0 key) is not a pane key", "macos", digitKey("à", "Digit0", { metaKey: true }), null],
  ["Focus by number on AZERTY: ⇧⌘1 is not a pane key", "macos", digitKey("1", "Digit1", { metaKey: true, shiftKey: true }), null],
];

describe("paneAction reads digits by their physical key", () => {
  it.each(digitCases)("%s", (_name, platform, event, expected) => {
    expect(paneAction(event, platform)).toEqual(expected);
  });
});

describe("paneAction with the Alt keys focus panes setting off", () => {
  it.each([
    ["Linux: Alt+1 reaches the shell", "linux", digitKey("1", "Digit1", { altKey: true }), null],
    ["Windows: Alt+9 reaches the shell", "windows", digitKey("9", "Digit9", { altKey: true }), null],
    ["macOS: ⌘1 still focuses pane 1", "macos", digitKey("1", "Digit1", { metaKey: true }), focus(0)],
    ["Linux: Ctrl+Shift+T still opens a pane", "linux", chord("T", { ctrlKey: true, shiftKey: true }), NEW],
  ] as [string, Platform, KeyChord, PaneAction | null][])("%s", (_name, platform, event, expected) => {
    expect(paneAction(event, platform, false)).toEqual(expected);
  });
});

const bracket = (code: "BracketRight" | "BracketLeft", mods: Partial<Omit<KeyChord, "key">>): KeyChord => {
  const [plain, shifted] = code === "BracketRight" ? ["]", "}"] : ["[", "{"];
  return { ...chord(mods.shiftKey ? shifted : plain, mods), code };
};

const focusCases: [string, Platform, KeyChord, FocusAction | null][] = [
  ["Focus by direction: ⌥⌘← focuses the pane on the left on macOS", "macos", chord("ArrowLeft", { metaKey: true, altKey: true }), { towards: "left" }],
  ["Focus by direction: ⌥⌘→ focuses the pane on the right on macOS", "macos", chord("ArrowRight", { metaKey: true, altKey: true }), { towards: "right" }],
  ["Focus by direction: ⌥⌘↑ focuses the pane above on macOS", "macos", chord("ArrowUp", { metaKey: true, altKey: true }), { towards: "up" }],
  ["Focus by direction: ⌥⌘↓ focuses the pane below on macOS", "macos", chord("ArrowDown", { metaKey: true, altKey: true }), { towards: "down" }],
  ["Focus by direction: Alt+← focuses the pane on the left on Windows", "windows", chord("ArrowLeft", { altKey: true }), { towards: "left" }],
  ["Focus by direction: Alt+→ focuses the pane on the right on Linux", "linux", chord("ArrowRight", { altKey: true }), { towards: "right" }],
  ["Focus by direction: Alt+↑ focuses the pane above on Linux", "linux", chord("ArrowUp", { altKey: true }), { towards: "up" }],
  ["Focus by direction: Alt+↓ focuses the pane below on Windows", "windows", chord("ArrowDown", { altKey: true }), { towards: "down" }],
  ["Next and previous pane: ⌘] focuses the next pane on macOS", "macos", bracket("BracketRight", { metaKey: true }), "next"],
  ["Next and previous pane: ⌘[ focuses the previous pane on macOS", "macos", bracket("BracketLeft", { metaKey: true }), "previous"],
  ["Next and previous pane: Ctrl+Shift+] focuses the next pane on Linux", "linux", bracket("BracketRight", { ctrlKey: true, shiftKey: true }), "next"],
  ["Next and previous pane: Ctrl+Shift+[ focuses the previous pane on Windows", "windows", bracket("BracketLeft", { ctrlKey: true, shiftKey: true }), "previous"],
  ["Linux: Ctrl+Alt+arrow is left to the desktop's workspace keys", "linux", chord("ArrowLeft", { ctrlKey: true, altKey: true }), null],
  ["Linux: Ctrl+] (telnet's escape) reaches the shell", "linux", bracket("BracketRight", { ctrlKey: true }), null],
  ["Windows: Ctrl+[ (Escape) reaches the shell", "windows", bracket("BracketLeft", { ctrlKey: true }), null],
  ["Linux: Alt+Shift+arrow reaches the shell", "linux", chord("ArrowLeft", { altKey: true, shiftKey: true }), null],
  ["Windows: Win+arrow is left to Snap", "windows", chord("ArrowLeft", { metaKey: true }), null],
  ["macOS: ⌥← stays a line-editing key", "macos", chord("ArrowLeft", { altKey: true }), null],
  ["macOS: ⌘← stays a line-editing key", "macos", chord("ArrowLeft", { metaKey: true }), null],
  ["macOS: ⌃⌘← stays the move key", "macos", chord("ArrowLeft", { ctrlKey: true, metaKey: true }), null],
  ["macOS: ⇧⌘] stays the next tab key", "macos", bracket("BracketRight", { metaKey: true, shiftKey: true }), null],
  ["macOS: Alt+arrow without ⌘ is not a focus key", "macos", chord("ArrowUp", { altKey: true }), null],
  ["Linux: Alt+letter reaches the shell", "linux", chord("b", { altKey: true }), null],
];

describe("focusAction", () => {
  it.each(focusCases)("%s", (_name, platform, event, expected) => {
    expect(focusAction(event, platform)).toEqual(expected);
  });

  it("Focus keys are not layout, pane, tab, minimize, zoom, find or clipboard keys", () => {
    for (const [, platform, event, expected] of focusCases) {
      if (expected === null) continue;
      expect(layoutAction(event, platform)).toBeNull();
      expect(paneAction(event, platform)).toBeNull();
      expect(tabAction(event, platform)).toBeNull();
      expect(minimizeAction(event, platform)).toBeNull();
      expect(zoomAction(event, platform)).toBeNull();
      expect(findAction(event, platform)).toBeNull();
      expect(clipboardAction(event, platform)).toBeNull();
    }
  });

  it("With the Alt keys focus panes setting off, Alt+arrows reach the shell and the other focus keys stay", () => {
    expect(focusAction(chord("ArrowLeft", { altKey: true }), "linux", false)).toBeNull();
    expect(focusAction(chord("ArrowDown", { altKey: true }), "windows", false)).toBeNull();
    expect(focusAction(bracket("BracketRight", { ctrlKey: true, shiftKey: true }), "linux", false)).toBe("next");
    expect(focusAction(chord("ArrowLeft", { metaKey: true, altKey: true }), "macos", false)).toEqual({ towards: "left" });
  });
});

/**
 * Every kind of shortcut that claims an event, by name, in the order the page's key handler asks them, where the
 * first one wins.
 */
function claims(event: KeyChord, platform: Platform): string[] {
  const all: [string, unknown][] = [
    ["layout", layoutAction(event, platform)],
    ["focus", focusAction(event, platform)],
    ["tab", tabAction(event, platform)],
    ["attention", attentionShortcut(event, platform)],
    ["settings", settingsShortcut(event, platform)],
    ["shortcuts", shortcutsShortcut(event, platform)],
    ["minimize", minimizeAction(event, platform)],
    ["zen", zenAction(event, platform)],
    ["pane", paneAction(event, platform)],
    ["zoom", zoomAction(event, platform)],
    ["find", findAction(event, platform)],
    ["clipboard", clipboardAction(event, platform)],
  ];
  return all.filter(([, action]) => action !== null).map(([name]) => name);
}

// A Finnish Mac types ] with ⌥9, [ with ⌥8, } with ⇧⌥9, { with ⇧⌥8 and / with ⇧7; with ⌘ held, WebKit's `key` is the
// character typed and `code` the physical key. Its US ] and [ keys type ¨ and å.
const finnishMac: [string, KeyChord, string, unknown][] = [
  ["⌥⌘9 (⌘]) focuses the next pane", chord("]", { metaKey: true, altKey: true, code: "Digit9" }), "focus", "next"],
  ["⌥⌘8 (⌘[) focuses the previous pane", chord("[", { metaKey: true, altKey: true, code: "Digit8" }), "focus", "previous"],
  ["⌘¨, the US ] key, still focuses the next pane", chord("¨", { metaKey: true, code: "BracketRight" }), "focus", "next"],
  ["⌘å, the US [ key, still focuses the previous pane", chord("å", { metaKey: true, code: "BracketLeft" }), "focus", "previous"],
  ["⇧⌥⌘9 (⇧⌘]) shows the next tab", chord("}", { metaKey: true, altKey: true, shiftKey: true, code: "Digit9" }), "tab", "next"],
  ["⇧⌥⌘8 (⇧⌘[) shows the previous tab", chord("{", { metaKey: true, altKey: true, shiftKey: true, code: "Digit8" }), "tab", "previous"],
  ["⌃⇧⌥⌘9 (⌃⇧⌘]) moves the pane to the next tab",
    chord("}", { ctrlKey: true, metaKey: true, altKey: true, shiftKey: true, code: "Digit9" }), "tab", "moveNext"],
  ["⌃⇧⌥⌘8 (⌃⇧⌘[) moves the pane to the previous tab",
    chord("{", { ctrlKey: true, metaKey: true, altKey: true, shiftKey: true, code: "Digit8" }), "tab", "movePrevious"],
  ["⇧⌘7 (⌘/) opens the Keyboard Shortcuts sheet", chord("/", { metaKey: true, shiftKey: true, code: "Digit7" }), "shortcuts", "shortcuts"],
];

describe("Bracket typed with Option", () => {
  it.each(finnishMac)("Finnish Mac: %s, and nothing else claims it", (_name, event, kind, expected) => {
    const actual = kind === "focus" ? focusAction(event, "macos") : kind === "tab" ? tabAction(event, "macos") : shortcutsShortcut(event, "macos");
    expect(actual).toEqual(expected);
    expect(claims(event, "macos")).toEqual([kind]);
  });

  it.each([
    ["⌥⌘ with the US ] key, which types ‘, is not a focus key", chord("‘", { metaKey: true, altKey: true, code: "BracketRight" })],
    ["⌥⌘9 typing ª on a US Mac is not a focus key", chord("ª", { metaKey: true, altKey: true, code: "Digit9" })],
    ["⌥9 without ⌘ types ] into the shell", chord("]", { altKey: true, code: "Digit9" })],
    ["⇧⌥⌘T is not the new tab key", chord("ˇ", { metaKey: true, altKey: true, shiftKey: true, code: "KeyT" })],
  ])("macOS: %s", (_name, event) => {
    expect(focusAction(event, "macos")).toBeNull();
    expect(tabAction(event, "macos")).toBeNull();
  });

  it.each([
    ["Dvorak ⌘= on the US ] key zooms in", chord("=", { metaKey: true, code: "BracketRight" }), "zoom"],
    ["Dvorak ⌘/ on the US [ key opens the sheet", chord("/", { metaKey: true, code: "BracketLeft" }), "shortcuts"],
    ["German ⌘+ on the US ] key zooms in", chord("+", { metaKey: true, code: "BracketRight" }), "zoom"],
  ])("macOS: the character wins over the place: %s", (_name, event, kind) => {
    expect(claims(event, "macos")).toEqual([kind]);
  });

  it("Dvorak ⌘] on the US = key focuses the next pane, ahead of the zoom key read by place", () => {
    expect(claims(chord("]", { metaKey: true, code: "Equal" }), "macos")[0]).toBe("focus");
    expect(focusAction(chord("]", { metaKey: true, code: "Equal" }), "macos")).toBe("next");
  });

  it.each([
    ["AltGr+9 (Ctrl+Alt) types ] into the shell on Windows", "windows", chord("]", { ctrlKey: true, altKey: true, code: "Digit9" })],
    ["AltGr+8 (Ctrl+Alt) types [ into the shell on Windows", "windows", chord("[", { ctrlKey: true, altKey: true, code: "Digit8" })],
    ["AltGr+Shift+9 is no shortcut on Windows", "windows", chord("]", { ctrlKey: true, altKey: true, shiftKey: true, code: "Digit9" })],
    ["AltGr+9 types ] into the shell on Linux", "linux", chord("]", { code: "Digit9" })],
    ["AltGr+Shift+7 types \\ into the shell on Windows", "windows", chord("\\", { ctrlKey: true, altKey: true, code: "Digit7" })],
    ["a dead ~ (AltGr+¨) reaches the shell on Linux", "linux", chord("Dead", { code: "BracketRight" })],
  ] as [string, Platform, KeyChord][])("%s", (_name, platform, event) => {
    expect(claims(event, platform)).toEqual([]);
  });

  it.each([
    ["Ctrl+Shift+¨, the US ] key, focuses the next pane on a Finnish Linux keyboard", "linux", chord("^", { ctrlKey: true, shiftKey: true, code: "BracketRight" }), "next"],
    ["Ctrl+Shift+å, the US [ key, focuses the previous pane on Windows", "windows", chord("Å", { ctrlKey: true, shiftKey: true, code: "BracketLeft" }), "previous"],
    ["Dvorak Ctrl+Shift+] on the US = key focuses the next pane on Linux", "linux", chord("}", { ctrlKey: true, shiftKey: true, code: "Equal" }), "next"],
  ] as [string, Platform, KeyChord, FocusAction][])("%s", (_name, platform, event, expected) => {
    expect(focusAction(event, platform)).toBe(expected);
    expect(claims(event, platform)[0]).toBe("focus");
  });

  it("Dvorak Ctrl+Shift+/ on the US [ key opens the sheet on Linux", () => {
    expect(claims(chord("?", { ctrlKey: true, shiftKey: true, code: "BracketLeft" }), "linux")).toEqual(["shortcuts"]);
  });

  it("Ctrl+Shift+7, which types / on a Finnish keyboard, opens the sheet on Windows and nothing else claims it", () => {
    expect(claims(chord("/", { ctrlKey: true, shiftKey: true, code: "Digit7" }), "windows")).toEqual(["shortcuts"]);
  });
});

describe("indexHintKey", () => {
  const key = (type: string, k: string, mods: Partial<Omit<KeyChord, "key">> = {}) => ({ ...chord(k, mods), type });

  it.each([
    ["Pane numbers: ⌘ going down alone holds on macOS", "macos", key("keydown", "Meta", { metaKey: true }), "hold"],
    ["Pane numbers: ⌘ coming up releases on macOS", "macos", key("keyup", "Meta"), "release"],
    ["Pane numbers: Alt going down alone holds on Linux", "linux", key("keydown", "Alt", { altKey: true }), "hold"],
    ["Pane numbers: Alt coming up releases on Windows", "windows", key("keyup", "Alt"), "release"],
    ["Pane numbers: ⌘1 cancels a hold", "macos", key("keydown", "1", { metaKey: true, code: "Digit1" }), "other"],
    ["Pane numbers: ⌘ going down with Shift held does not hold", "macos", key("keydown", "Meta", { metaKey: true, shiftKey: true }), "other"],
    ["Pane numbers: AltGr (Ctrl+Alt) on Windows does not hold", "windows", key("keydown", "Alt", { altKey: true, ctrlKey: true }), "other"],
    ["Pane numbers: Alt on macOS does not hold", "macos", key("keydown", "Alt", { altKey: true }), "other"],
    ["Pane numbers: ⌘ on Linux does not hold", "linux", key("keydown", "Meta", { metaKey: true }), "other"],
    ["Pane numbers: another key coming up does nothing", "macos", key("keyup", "1", { metaKey: true }), null],
  ] as [string, Platform, KeyChord & { type: string }, string | null][])("%s", (_name, platform, event, expected) => {
    expect(indexHintKey(event, platform)).toBe(expected);
  });

  it("With the Alt keys focus panes setting off, Alt never shows the numbers on Windows and Linux", () => {
    expect(indexHintKey(key("keydown", "Alt", { altKey: true }), "linux", false)).toBeNull();
    expect(indexHintKey(key("keyup", "Alt"), "windows", false)).toBeNull();
    expect(indexHintKey(key("keydown", "Meta", { metaKey: true }), "macos", false)).toBe("hold");
  });
});

const settingsCases: [string, Platform, KeyChord, "settings" | null][] = [
  ["Open by shortcut: ⌘, on macOS", "macos", chord(",", { metaKey: true }), "settings"],
  ["Open by shortcut: Ctrl+, on Windows", "windows", chord(",", { ctrlKey: true }), "settings"],
  ["Open by shortcut: Ctrl+, on Linux", "linux", chord(",", { ctrlKey: true }), "settings"],
  ["macOS: Ctrl+, reaches the shell", "macos", chord(",", { ctrlKey: true }), null],
  ["Windows: ⌘, (Win key) reaches the shell", "windows", chord(",", { metaKey: true }), null],
  ["Linux: Ctrl+Alt+, reaches the shell", "linux", chord(",", { ctrlKey: true, altKey: true }), null],
  ["A plain comma reaches the shell", "macos", chord(","), null],
  ["⌘C is not the settings shortcut", "macos", chord("c", { metaKey: true }), null],
];

describe("settingsShortcut", () => {
  it.each(settingsCases)("%s", (_name, platform, event, expected) => {
    expect(settingsShortcut(event, platform)).toBe(expected);
  });
});

const sheetCases: [string, Platform, KeyChord, "shortcuts" | null][] = [
  ["Keyboard Shortcuts: ⌘/ on macOS", "macos", chord("/", { metaKey: true, code: "Slash" }), "shortcuts"],
  ["Keyboard Shortcuts: ⇧⌘7, which types / on a Finnish Mac", "macos",
    chord("/", { metaKey: true, shiftKey: true, code: "Digit7" }), "shortcuts"],
  ["Keyboard Shortcuts: Ctrl+Shift+/ (Ctrl+?) on Windows", "windows",
    chord("?", { ctrlKey: true, shiftKey: true, code: "Slash" }), "shortcuts"],
  ["Keyboard Shortcuts: Ctrl+Shift+7, which types / on a Finnish keyboard, on Linux", "linux",
    chord("/", { ctrlKey: true, shiftKey: true, code: "Digit7" }), "shortcuts"],
  ["Linux: plain Ctrl+/ (the shell's undo) reaches the shell", "linux", chord("/", { ctrlKey: true, code: "Slash" }), null],
  ["macOS: ⇧⌘/ (⌘?, the Help menu's search) is not the shortcut", "macos",
    chord("?", { metaKey: true, shiftKey: true, code: "Slash" }), null],
  ["macOS: ⌘ with the numpad's / is not the shortcut", "macos", chord("/", { metaKey: true, code: "NumpadDivide" }), null],
  ["Windows: Ctrl+Alt+Shift+/ is not the shortcut", "windows",
    chord("?", { ctrlKey: true, altKey: true, shiftKey: true, code: "Slash" }), null],
];

describe("shortcutsShortcut", () => {
  it.each(sheetCases)("%s", (_name, platform, event, expected) => {
    expect(shortcutsShortcut(event, platform)).toBe(expected);
  });
});

const attentionCases: [string, Platform, KeyChord, "next" | null][] = [
  ["Next pane in another window: ⌘J on macOS", "macos", chord("j", { metaKey: true }), "next"],
  ["Next pane in another window: Ctrl+Shift+J on Windows", "windows", chord("J", { ctrlKey: true, shiftKey: true }), "next"],
  ["Next pane in another window: Ctrl+Shift+J on Linux", "linux", chord("J", { ctrlKey: true, shiftKey: true }), "next"],
  ["macOS: Ctrl+J (newline) reaches the shell", "macos", chord("j", { ctrlKey: true }), null],
  ["Linux: Ctrl+J (newline) reaches the shell", "linux", chord("j", { ctrlKey: true }), null],
  ["Windows: Win+J is not the shortcut", "windows", chord("j", { metaKey: true }), null],
  ["macOS: ⌘⇧J is not the shortcut", "macos", chord("J", { metaKey: true, shiftKey: true }), null],
  ["A plain j reaches the shell", "linux", chord("j"), null],
];

describe("attentionShortcut", () => {
  it.each(attentionCases)("%s", (_name, platform, event, expected) => {
    expect(attentionShortcut(event, platform)).toBe(expected);
  });

  it("Next pane: the shortcut is not a pane, layout, settings or clipboard key", () => {
    for (const [, platform, event, expected] of attentionCases) {
      if (expected === null) continue;
      expect(paneAction(event, platform)).toBeNull();
      expect(layoutAction(event, platform)).toBeNull();
      expect(settingsShortcut(event, platform)).toBeNull();
      expect(clipboardAction(event, platform)).toBeNull();
    }
  });
});

const mac = { ctrlKey: true, metaKey: true };
const pc = { ctrlKey: true, altKey: true, shiftKey: true };

const layoutCases: [string, Platform, KeyChord, LayoutAction | null][] = [
  ["Keyboard move: ⌃⌘→ moves right on macOS", "macos", chord("ArrowRight", mac), { move: "right" }],
  ["Keyboard move: ⌃⌘← moves left on macOS", "macos", chord("ArrowLeft", mac), { move: "left" }],
  ["Keyboard move: ⌃⌘↑ moves up on macOS", "macos", chord("ArrowUp", mac), { move: "up" }],
  ["Keyboard move: ⌃⌘↓ moves down on macOS", "macos", chord("ArrowDown", mac), { move: "down" }],
  ["Reset: ⌃⌘0 on macOS", "macos", chord("0", mac), "reset"],
  ["Keyboard move: Ctrl+Alt+Shift+→ moves right on Windows", "windows", chord("ArrowRight", pc), { move: "right" }],
  ["Keyboard move: Ctrl+Alt+Shift+↓ moves down on Linux", "linux", chord("ArrowDown", pc), { move: "down" }],
  ["Reset: Ctrl+Alt+Shift+0 on Windows", "windows", chord("0", pc), "reset"],
  ["Reset: Ctrl+Alt+Shift+0 on Linux, where Shift turns 0 into )", "linux", { ...chord(")", pc), code: "Digit0" }, "reset"],
  ["Ctrl+arrow reaches the shell on Linux", "linux", chord("ArrowLeft", { ctrlKey: true }), null],
  ["Ctrl+Shift+arrow reaches the shell on Windows", "windows", chord("ArrowRight", { ctrlKey: true, shiftKey: true }), null],
  ["Ctrl+Alt+arrow is not a layout key on Linux", "linux", chord("ArrowRight", { ctrlKey: true, altKey: true }), null],
  ["Win+Shift+arrow is not a layout key on Windows", "windows", chord("ArrowLeft", { metaKey: true, shiftKey: true }), null],
  ["macOS: Ctrl+Alt+Shift+arrow is not a layout key", "macos", chord("ArrowRight", pc), null],
  ["macOS: ⌘→ reaches the shell", "macos", chord("ArrowRight", { metaKey: true }), null],
  ["macOS: ⌃⌘⇧→ is not a layout key", "macos", chord("ArrowRight", { ...mac, shiftKey: true }), null],
  ["Windows: ⌃⌘-style Ctrl+Meta+0 is not a layout key", "windows", chord("0", mac), null],
  ["Clipboard keys are not layout keys: ⌘C", "macos", chord("c", { metaKey: true }), null],
  ["Clipboard keys are not layout keys: Ctrl+Shift+V", "linux", chord("V", { ctrlKey: true, shiftKey: true }), null],
  ["Other letters with the chord reach the shell", "linux", chord("T", pc), null],
];

describe("layoutAction", () => {
  it.each(layoutCases)("%s", (_name, platform, event, expected) => {
    expect(layoutAction(event, platform)).toEqual(expected);
  });

  it("Keyboard move: layout keys are neither pane nor clipboard keys", () => {
    for (const [, platform, event, expected] of layoutCases) {
      if (expected === null) continue;
      expect(paneAction(event, platform)).toBeNull();
      expect(clipboardAction(event, platform)).toBeNull();
    }
  });
});

const zoomCases: [string, Platform, KeyChord, ZoomAction | null][] = [
  ["Zoom in one pane: ⌘= zooms in on macOS", "macos", { ...chord("=", { metaKey: true }), code: "Equal" }, "in"],
  ["Zoom in one pane: ⌘+ zooms in on macOS", "macos", { ...chord("+", { metaKey: true, shiftKey: true }), code: "Equal" }, "in"],
  ["Zoom in one pane: ⌘− zooms out on macOS", "macos", { ...chord("-", { metaKey: true }), code: "Minus" }, "out"],
  ["Reset zoom: ⌘0 on macOS", "macos", { ...chord("0", { metaKey: true }), code: "Digit0" }, "reset"],
  ["Zoom in one pane: Ctrl+= zooms in on Windows", "windows", { ...chord("=", { ctrlKey: true }), code: "Equal" }, "in"],
  ["Zoom in one pane: Ctrl++ zooms in on Windows", "windows", { ...chord("+", { ctrlKey: true, shiftKey: true }), code: "Equal" }, "in"],
  ["Zoom in one pane: Ctrl+− zooms out on Windows", "windows", { ...chord("-", { ctrlKey: true }), code: "Minus" }, "out"],
  ["Reset zoom: Ctrl+0 on Windows", "windows", { ...chord("0", { ctrlKey: true }), code: "Digit0" }, "reset"],
  ["Zoom in one pane: Ctrl+numpad + zooms in on Linux", "linux", { ...chord("+", { ctrlKey: true }), code: "NumpadAdd" }, "in"],
  ["Zoom in one pane: Ctrl+numpad − zooms out on Linux", "linux", { ...chord("-", { ctrlKey: true }), code: "NumpadSubtract" }, "out"],
  ["Reset zoom: Ctrl+numpad 0 on Linux", "linux", { ...chord("0", { ctrlKey: true }), code: "Numpad0" }, "reset"],
  ["Layout reset ⌃⌘0 is not a zoom key", "macos", { ...chord("0", mac), code: "Digit0" }, null],
  ["Layout reset Ctrl+Alt+Shift+0 is not a zoom key", "windows", { ...chord(")", pc), code: "Digit0" }, null],
  ["Alt+− is not a zoom key", "linux", { ...chord("-", { altKey: true }), code: "Minus" }, null],
  ["Windows: ⌘− is not a zoom key", "windows", { ...chord("-", { metaKey: true }), code: "Minus" }, null],
  ["macOS: Ctrl+− reaches the shell", "macos", { ...chord("-", { ctrlKey: true }), code: "Minus" }, null],
  ["Plain − reaches the shell", "linux", { ...chord("-"), code: "Minus" }, null],
];

describe("zoomAction", () => {
  it.each(zoomCases)("%s", (_name, platform, event, expected) => {
    expect(zoomAction(event, platform)).toBe(expected);
  });

  it("Zoom in one pane: zoom keys are not layout, pane, settings or clipboard keys", () => {
    for (const [, platform, event, expected] of zoomCases) {
      if (expected === null) continue;
      expect(layoutAction(event, platform)).toBeNull();
      expect(paneAction(event, platform)).toBeNull();
      expect(settingsShortcut(event, platform)).toBeNull();
      expect(clipboardAction(event, platform)).toBeNull();
    }
  });
});

describe("wheelZoom", () => {
  const wheel = (deltaY: number, mods: Partial<KeyChord> = {}, deltaMode = 0) => ({
    ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, deltaY, deltaMode, ...mods,
  });
  const ctrl = { ctrlKey: true };

  it("Ctrl+wheel up zooms in and down zooms out on Linux and Windows", () => {
    expect(wheelZoom(wheel(-100, ctrl), "linux", 0)).toEqual({ zoom: "in", carried: 0 });
    expect(wheelZoom(wheel(100, ctrl), "windows", 0)).toEqual({ zoom: "out", carried: 0 });
  });

  it("A line-mode notch is one step, however small", () => {
    expect(wheelZoom(wheel(-3, ctrl, 1), "linux", 0)).toEqual({ zoom: "in", carried: 0 });
  });

  it("macOS zooms with ⌘, and Ctrl+wheel there is not a zoom", () => {
    expect(wheelZoom(wheel(-100, { metaKey: true }), "macos", 0)).toEqual({ zoom: "in", carried: 0 });
    expect(wheelZoom(wheel(-100, ctrl), "macos", 0)).toBeNull();
  });

  it("A plain, Alt or Shift wheel belongs to the terminal", () => {
    expect(wheelZoom(wheel(-100), "linux", 0)).toBeNull();
    expect(wheelZoom(wheel(-100, { ctrlKey: true, altKey: true }), "linux", 0)).toBeNull();
    expect(wheelZoom(wheel(-100, { ctrlKey: true, shiftKey: true }), "linux", 0)).toBeNull();
    expect(wheelZoom(wheel(-100, { ctrlKey: true, metaKey: true }), "linux", 0)).toBeNull();
  });

  it("Touchpad amounts add up to a step, and turning back starts again", () => {
    let carried = 0;
    const steps: (string | null)[] = [];
    for (const delta of [-20, -20, -20, -20]) {
      const result = wheelZoom(wheel(delta, ctrl), "linux", carried)!;
      steps.push(result.zoom);
      carried = result.carried;
    }
    expect(steps).toEqual([null, null, "in", null]);
    expect(carried).toBe(-80 + WHEEL_ZOOM_PIXELS);
    expect(wheelZoom(wheel(20, ctrl), "linux", carried)).toEqual({ zoom: null, carried: 20 });
  });
});

const findCases: [string, Platform, KeyChord, FindAction | null][] = [
  ["macOS Edit menu: ⌘F finds", "macos", chord("f", { metaKey: true }), "find"],
  ["macOS Edit menu: ⌘G finds the next match", "macos", chord("g", { metaKey: true }), "next"],
  ["macOS Edit menu: ⇧⌘G finds the previous match", "macos", chord("G", { metaKey: true, shiftKey: true }), "previous"],
  ["macOS: Ctrl+F reaches the shell", "macos", chord("f", { ctrlKey: true }), null],
  ["Open with a selection: Ctrl+Shift+F finds on Windows", "windows", chord("F", { ctrlKey: true, shiftKey: true }), "find"],
  ["Open with a selection: Ctrl+Shift+F finds on Linux", "linux", chord("F", { ctrlKey: true, shiftKey: true }), "find"],
  ["Navigate and close: F3 finds the next match on Linux", "linux", chord("F3"), "next"],
  ["Navigate and close: Shift+F3 finds the previous match on Windows", "windows", chord("F3", { shiftKey: true }), "previous"],
  ["Ctrl+F on Linux: the shell receives it", "linux", chord("f", { ctrlKey: true }), null],
  ["Ctrl+F on Windows: the shell receives it", "windows", chord("f", { ctrlKey: true }), null],
  ["Linux: plain F reaches the shell", "linux", chord("f"), null],
  ["macOS: F3 is not a find key", "macos", chord("F3"), null],
];

describe("findAction", () => {
  it.each(findCases)("%s", (_name, platform, event, expected) => {
    expect(findAction(event, platform)).toBe(expected);
  });

  it("Find keys are not pane, layout, settings, zoom or clipboard keys", () => {
    for (const [, platform, event, expected] of findCases) {
      if (expected === null) continue;
      expect(clipboardAction(event, platform)).toBeNull();
      expect(paneAction(event, platform)).toBeNull();
      expect(layoutAction(event, platform)).toBeNull();
      expect(settingsShortcut(event, platform)).toBeNull();
      expect(zoomAction(event, platform)).toBeNull();
      expect(attentionShortcut(event, platform)).toBeNull();
    }
  });
});

const macBracket = (code: "BracketRight" | "BracketLeft", mods: Partial<Omit<KeyChord, "key">>): KeyChord => ({
  ...chord(code === "BracketRight" ? "}" : "{", { metaKey: true, shiftKey: true, ...mods }),
  code,
});

const tabCases: [string, Platform, KeyChord, TabAction | null][] = [
  ["Tab shortcuts: ⇧⌘T opens a new tab on macOS", "macos", { ...chord("T", { metaKey: true, shiftKey: true }), code: "KeyT" }, "new"],
  ["Tab shortcuts: Ctrl+Alt+Shift+T opens a new tab on Windows", "windows", { ...chord("T", pc), code: "KeyT" }, "new"],
  ["Tab shortcuts: Ctrl+Alt+Shift+T opens a new tab on Linux", "linux", { ...chord("T", pc), code: "KeyT" }, "new"],
  ["Next tab: ⇧⌘] shows the next tab on macOS", "macos", macBracket("BracketRight", {}), "next"],
  ["Next tab: ⇧⌘[ shows the previous tab on macOS", "macos", macBracket("BracketLeft", {}), "previous"],
  ["Next tab: Ctrl+Tab shows the next tab on macOS", "macos", chord("Tab", { ctrlKey: true }), "next"],
  ["Next tab: Ctrl+Shift+Tab shows the previous tab on macOS", "macos", chord("Tab", { ctrlKey: true, shiftKey: true }), "previous"],
  ["Next tab: Ctrl+PageDown shows the next tab on Linux", "linux", chord("PageDown", { ctrlKey: true }), "next"],
  ["Next tab: Ctrl+PageUp shows the previous tab on Windows", "windows", chord("PageUp", { ctrlKey: true }), "previous"],
  ["Move pane to next tab: ⌃⇧⌘] on macOS", "macos", macBracket("BracketRight", { ctrlKey: true }), "moveNext"],
  ["Move pane to next tab: ⌃⇧⌘[ moves to the previous tab on macOS", "macos", macBracket("BracketLeft", { ctrlKey: true }), "movePrevious"],
  ["Move pane to next tab: Ctrl+Shift+PageDown on Linux", "linux", chord("PageDown", { ctrlKey: true, shiftKey: true }), "moveNext"],
  ["Move pane to next tab: Ctrl+Shift+PageUp moves to the previous tab on Windows", "windows", chord("PageUp", { ctrlKey: true, shiftKey: true }), "movePrevious"],
  ["Linux: Ctrl+Shift+T stays the new pane key", "linux", chord("T", { ctrlKey: true, shiftKey: true }), null],
  ["macOS: ⌘T stays the new pane key", "macos", { ...chord("t", { metaKey: true }), code: "KeyT" }, null],
  ["macOS: ⌘] without Shift is not a tab key", "macos", { ...chord("]", { metaKey: true }), code: "BracketRight" }, null],
  ["Next tab: Ctrl+Tab shows the next tab on Linux", "linux", chord("Tab", { ctrlKey: true }), "next"],
  ["Next tab: Ctrl+Tab shows the next tab on Windows", "windows", chord("Tab", { ctrlKey: true }), "next"],
  ["Next tab: Ctrl+Shift+Tab shows the previous tab on Linux", "linux", chord("Tab", { ctrlKey: true, shiftKey: true }), "previous"],
  ["Next tab: Ctrl+Shift+Tab shows the previous tab on Windows", "windows", chord("Tab", { ctrlKey: true, shiftKey: true }), "previous"],
  ["Linux: Ctrl+Alt+Tab is not a tab key", "linux", chord("Tab", { ctrlKey: true, altKey: true }), null],
  ["Linux: plain Tab reaches the shell", "linux", chord("Tab"), null],
  ["macOS: Ctrl+PageDown is not a tab key", "macos", chord("PageDown", { ctrlKey: true }), null],
  ["Linux: plain PageDown reaches the shell", "linux", chord("PageDown"), null],
  ["Linux: Ctrl+Alt+PageDown is not a tab key", "linux", chord("PageDown", { ctrlKey: true, altKey: true }), null],
  ["Windows: Win+Shift+T is not a tab key", "windows", chord("T", { metaKey: true, shiftKey: true }), null],
];

describe("tabAction", () => {
  it.each(tabCases)("%s", (_name, platform, event, expected) => {
    expect(tabAction(event, platform)).toBe(expected);
  });

  it("Tab shortcuts: tab keys are not pane, layout, settings, zoom, find, attention or clipboard keys", () => {
    for (const [, platform, event, expected] of tabCases) {
      if (expected === null) continue;
      expect(paneAction(event, platform)).toBeNull();
      expect(layoutAction(event, platform)).toBeNull();
      expect(settingsShortcut(event, platform)).toBeNull();
      expect(zoomAction(event, platform)).toBeNull();
      expect(findAction(event, platform)).toBeNull();
      expect(attentionShortcut(event, platform)).toBeNull();
      expect(clipboardAction(event, platform)).toBeNull();
    }
  });

  it("Tab shortcuts: pane and layout keys are not tab keys", () => {
    for (const [, platform, event, expected] of [...paneCases, ...layoutCases]) {
      if (expected === null) continue;
      expect(tabAction(event, platform)).toBeNull();
    }
  });
});

const zenCases: [string, Platform, KeyChord, "zen" | null][] = [
  ["Zen toggle: ⇧⌘Enter on macOS", "macos", chord("Enter", { metaKey: true, shiftKey: true }), "zen"],
  ["Shortcut toggles: Ctrl+Shift+Enter on Linux", "linux", chord("Enter", { ctrlKey: true, shiftKey: true }), "zen"],
  ["Zen toggle: Ctrl+Shift+Enter on Windows", "windows", chord("Enter", { ctrlKey: true, shiftKey: true }), "zen"],
  ["macOS: Ctrl+Shift+Enter reaches the shell", "macos", chord("Enter", { ctrlKey: true, shiftKey: true }), null],
  ["macOS: ⌘Enter reaches the shell", "macos", chord("Enter", { metaKey: true }), null],
  ["Linux: Ctrl+Enter reaches the shell", "linux", chord("Enter", { ctrlKey: true }), null],
  ["Linux: Shift+Enter reaches the shell", "linux", chord("Enter", { shiftKey: true }), null],
  ["Windows: Win+Shift+Enter is not the shortcut", "windows", chord("Enter", { metaKey: true, shiftKey: true }), null],
  ["Linux: Ctrl+Alt+Shift+Enter is not the shortcut", "linux", chord("Enter", { ctrlKey: true, altKey: true, shiftKey: true }), null],
  ["A plain Enter reaches the shell", "macos", chord("Enter"), null],
];

describe("zenAction", () => {
  it.each(zenCases)("%s", (_name, platform, event, expected) => {
    expect(zenAction(event, platform)).toBe(expected);
  });

  it("Zen keys are not pane, layout, zoom, find or clipboard keys", () => {
    for (const [, platform, event, expected] of zenCases) {
      if (expected === null) continue;
      expect(clipboardAction(event, platform)).toBeNull();
      expect(paneAction(event, platform)).toBeNull();
      expect(layoutAction(event, platform)).toBeNull();
      expect(zoomAction(event, platform)).toBeNull();
      expect(findAction(event, platform)).toBeNull();
    }
  });
});

const minimizeCases: [string, Platform, KeyChord, MinimizeAction | null][] = [
  ["Shortcut minimizes: ⇧⌘M on macOS", "macos", chord("M", { metaKey: true, shiftKey: true, code: "KeyM" }), "minimize"],
  ["Shortcut minimizes: Ctrl+Shift+M on Linux", "linux", chord("M", { ctrlKey: true, shiftKey: true, code: "KeyM" }), "minimize"],
  ["Shortcut minimizes: Ctrl+Shift+M on Windows", "windows", chord("M", { ctrlKey: true, shiftKey: true, code: "KeyM" }), "minimize"],
  ["macOS: ⌘M stays the window minimize", "macos", chord("m", { metaKey: true, code: "KeyM" }), null],
  ["macOS: Ctrl+Shift+M reaches the shell", "macos", chord("M", { ctrlKey: true, shiftKey: true, code: "KeyM" }), null],
  ["macOS: ⌃⇧⌘M is not the shortcut", "macos", chord("M", { ctrlKey: true, metaKey: true, shiftKey: true, code: "KeyM" }), null],
  ["Linux: plain Ctrl+M reaches the shell", "linux", chord("m", { ctrlKey: true, code: "KeyM" }), null],
  ["Windows: plain Ctrl+M reaches the shell", "windows", chord("m", { ctrlKey: true, code: "KeyM" }), null],
  ["Restore shortcut: Ctrl+Alt+Shift+M restores on Linux", "linux", chord("M", { ctrlKey: true, altKey: true, shiftKey: true, code: "KeyM" }), "restore"],
  ["Restore shortcut: Ctrl+Alt+Shift+M restores on Windows", "windows", chord("M", { ctrlKey: true, altKey: true, shiftKey: true, code: "KeyM" }), "restore"],
  ["Restore shortcut: ⌥⇧⌘M restores on macOS, where ⌥ changes the key", "macos", chord("Â", { metaKey: true, altKey: true, shiftKey: true, code: "KeyM" }), "restore"],
  ["macOS: ⌥⌘M without Shift is not the shortcut", "macos", chord("µ", { metaKey: true, altKey: true, code: "KeyM" }), null],
  ["Linux: Ctrl+Alt+M without Shift reaches the shell", "linux", chord("m", { ctrlKey: true, altKey: true, code: "KeyM" }), null],
  ["Windows: Win+Shift+M is not the shortcut", "windows", chord("M", { metaKey: true, shiftKey: true, code: "KeyM" }), null],
  ["Linux: Ctrl+Shift+Meta+M is not the shortcut", "linux", chord("M", { ctrlKey: true, metaKey: true, shiftKey: true, code: "KeyM" }), null],
];

describe("minimizeAction", () => {
  it.each(minimizeCases)("%s", (_name, platform, event, expected) => {
    expect(minimizeAction(event, platform)).toBe(expected);
  });

  it("Minimize keys are not pane, layout, zoom, find, tab, zen or clipboard keys", () => {
    for (const [, platform, event, expected] of minimizeCases) {
      if (expected === null) continue;
      expect(clipboardAction(event, platform)).toBeNull();
      expect(paneAction(event, platform)).toBeNull();
      expect(layoutAction(event, platform)).toBeNull();
      expect(zoomAction(event, platform)).toBeNull();
      expect(findAction(event, platform)).toBeNull();
      expect(tabAction(event, platform)).toBeNull();
      expect(zenAction(event, platform)).toBeNull();
    }
  });
});

const lineEditCases: [string, Platform, KeyChord, string | null][] = [
  ["Command and Option arrows edit the line: ⌘← sends ^A", "macos", chord("ArrowLeft", { metaKey: true }), "\x01"],
  ["Command and Option arrows edit the line: ⌘→ sends ^E", "macos", chord("ArrowRight", { metaKey: true }), "\x05"],
  ["Command and Option arrows edit the line: ⌥← sends ESC b", "macos", chord("ArrowLeft", { altKey: true }), "\x1bb"],
  ["Command and Option arrows edit the line: ⌥→ sends ESC f", "macos", chord("ArrowRight", { altKey: true }), "\x1bf"],
  ["Command and Option arrows edit the line: ⌘⌫ sends ^U", "macos", chord("Backspace", { metaKey: true }), "\x15"],
  ["Command and Option arrows edit the line: ⌥⌫ sends ^W", "macos", chord("Backspace", { altKey: true }), "\x17"],
  ["Layout keys and other platforms untouched: ⌃⌘← passes through", "macos", chord("ArrowLeft", { ctrlKey: true, metaKey: true }), null],
  ["Layout keys and other platforms untouched: ⇧⌘← passes through", "macos", chord("ArrowLeft", { shiftKey: true, metaKey: true }), null],
  ["Layout keys and other platforms untouched: ⇧⌥← passes through", "macos", chord("ArrowLeft", { shiftKey: true, altKey: true }), null],
  ["Layout keys and other platforms untouched: ⌘⌥← passes through", "macos", chord("ArrowLeft", { metaKey: true, altKey: true }), null],
  ["Layout keys and other platforms untouched: plain ← passes through", "macos", chord("ArrowLeft"), null],
  ["Layout keys and other platforms untouched: ⌘↑ passes through", "macos", chord("ArrowUp", { metaKey: true }), null],
  ["Layout keys and other platforms untouched: Ctrl+← on Windows", "windows", chord("ArrowLeft", { ctrlKey: true }), null],
  ["Layout keys and other platforms untouched: Alt+← on Windows", "windows", chord("ArrowLeft", { altKey: true }), null],
  ["Layout keys and other platforms untouched: Ctrl+← on Linux", "linux", chord("ArrowLeft", { ctrlKey: true }), null],
  ["Layout keys and other platforms untouched: Alt+← on Linux", "linux", chord("ArrowLeft", { altKey: true }), null],
];

describe("lineEditInput", () => {
  it.each(lineEditCases)("%s", (_name, platform, event, expected) => {
    expect(lineEditInput(event, platform)).toBe(expected);
  });
});
