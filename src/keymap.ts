import type { Direction } from "./layout/model";

export type Platform = "macos" | "windows" | "linux";
export type ClipboardAction = "copy" | "paste" | "selectAll";
/** A layout shortcut: move the focused pane one place, or reset the grid to even sizes. */
export type LayoutAction = { move: Direction } | "reset";
/**
 * A pane shortcut: open a new pane, close the focused one, focus pane `index` (0-based), open a new window, or move
 * the focused pane to a new window. `heynote` opens (or focuses) the Heynote pane and has no shortcut of its own.
 */
export type PaneAction =
  | { type: "new" }
  | { type: "heynote" }
  | { type: "close" }
  | { type: "focus"; index: number }
  | { type: "newWindow" }
  | { type: "moveToNewWindow" };
/** A zoom shortcut: the focused pane's text one step larger, smaller, or back to the Settings size. */
export type ZoomAction = "in" | "out" | "reset";
/**
 * A tab shortcut: open a new tab beside the shown one, show the next or previous tab (wrapping), or move the focused
 * pane to the next or previous tab.
 */
export type TabAction = "new" | "next" | "previous" | "moveNext" | "movePrevious";
/** A find shortcut: open the focused pane's find bar, or go to the next or previous match. */
export type FindAction = "find" | "next" | "previous";
/**
 * A focus shortcut: focus the pane next to the focused one `towards` a side of it, or the next or previous pane in grid
 * order, wrapping.
 */
export type FocusAction = { towards: Direction } | "next" | "previous";
/** A minimize shortcut: minimize the focused pane, or restore the pane minimized last. */
export type MinimizeAction = "minimize" | "restore";

/** The Edit menu items' payloads on the clipboard event, as find actions; the other payloads are clipboard actions. */
export const FIND_MENU_ITEMS: Readonly<Record<string, FindAction>> = {
  find: "find",
  findNext: "next",
  findPrevious: "previous",
};

/** The parts of a keyboard event the shortcut mappings read. */
export interface KeyChord {
  key: string;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  metaKey: boolean;
  /** The physical key, e.g. "Digit0"; read where Shift or Alt can change `key`. */
  code?: string;
}

/**
 * Which clipboard action a key press asks for, or null when the key belongs to the shell.
 * macOS: ⌘C, ⌘V, ⌘A. Windows and Linux: Ctrl+Shift+C, Ctrl+Shift+V and Ctrl+Shift+A; plain Ctrl+C stays an interrupt. With
 * `ctrlVPastes` (the Ctrl+V pastes setting), plain Ctrl+V pastes too on Windows and Linux instead of reaching the shell.
 * With `ctrlCCopies` (the Ctrl+C copies setting, and the pane has a selection), plain Ctrl+C copies instead.
 */
export function clipboardAction(
  event: KeyChord,
  platform: Platform,
  ctrlVPastes = false,
  ctrlCCopies = false,
): ClipboardAction | null {
  if (event.altKey) return null;
  const key = event.key.toLowerCase();
  if (platform === "macos") {
    if (!event.metaKey || event.ctrlKey || event.shiftKey) return null;
    if (key === "c") return "copy";
    if (key === "v") return "paste";
    if (key === "a") return "selectAll";
    return null;
  }
  if (!event.ctrlKey || event.metaKey) return null;
  if (!event.shiftKey) {
    if (ctrlVPastes && key === "v") return "paste";
    if (ctrlCCopies && key === "c") return "copy";
    return null;
  }
  if (key === "c") return "copy";
  if (key === "v") return "paste";
  if (key === "a") return "selectAll";
  return null;
}

/** The pane number (0-based) a digit key stands for, by its physical key, so layouts that type digits with Shift work. */
function digitIndex(event: KeyChord): number | null {
  const match = event.code === undefined ? /^([1-9])$/.exec(event.key) : /^(?:Digit|Numpad)([1-9])$/.exec(event.code);
  return match ? Number(match[1]) - 1 : null;
}

/**
 * Which pane action a key press asks for, or null when the key belongs to the shell.
 * macOS: ⌘T new, ⌘W close, ⌘1–⌘9 focus, ⌘N new window, ⌃⌘N move to new window. Windows and Linux: Ctrl+Shift+T
 * new, Ctrl+Shift+W close, Alt+1–Alt+9 focus, Ctrl+Shift+N new window, Ctrl+Alt+Shift+N move to new window; plain
 * Ctrl+T, Ctrl+W, Ctrl+N and Ctrl+1 stay with the shell. The digits are read by `code` (Digit1–Digit9 and the numpad's
 * 1–9), so AZERTY's ⌘& is ⌘1. Without `altFocuses` (the Alt keys focus panes setting) Alt+1–Alt+9 reach the shell.
 */
export function paneAction(event: KeyChord, platform: Platform, altFocuses = true): PaneAction | null {
  const key = event.key.toLowerCase();
  const digit = digitIndex(event);
  if (platform === "macos") {
    if (event.metaKey && event.ctrlKey && !event.shiftKey && !event.altKey && key === "n") {
      return { type: "moveToNewWindow" };
    }
    if (!event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null;
    if (key === "t") return { type: "new" };
    if (key === "w") return { type: "close" };
    if (key === "n") return { type: "newWindow" };
    return digit === null ? null : { type: "focus", index: digit };
  }
  if (event.metaKey) return null;
  if (event.ctrlKey && event.shiftKey && event.altKey && key === "n") return { type: "moveToNewWindow" };
  if (event.ctrlKey && event.shiftKey && !event.altKey) {
    if (key === "t") return { type: "new" };
    if (key === "w") return { type: "close" };
    if (key === "n") return { type: "newWindow" };
    return null;
  }
  if (altFocuses && event.altKey && !event.ctrlKey && !event.shiftKey && digit !== null) {
    return { type: "focus", index: digit };
  }
  return null;
}

const ARROWS: Record<string, Direction> = {
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowUp: "up",
  ArrowDown: "down",
};

/**
 * Which layout action a key press asks for, or null when the key belongs to the shell.
 * macOS: ⌃⌘+arrow moves the focused pane, ⌃⌘0 resets the grid. Windows and Linux: Ctrl+Alt+Shift+arrow and
 * Ctrl+Alt+Shift+0, clear of readline's Ctrl+arrows, Ctrl+Shift+arrow selection, Snap and workspace keys.
 */
export function layoutAction(event: KeyChord, platform: Platform): LayoutAction | null {
  const chord =
    platform === "macos"
      ? event.ctrlKey && event.metaKey && !event.altKey && !event.shiftKey
      : event.ctrlKey && event.altKey && event.shiftKey && !event.metaKey;
  if (!chord) return null;
  const dir = ARROWS[event.key];
  if (dir) return { move: dir };
  // With Shift held, the 0 key reads as ")" or "=" depending on the keyboard layout.
  if (event.key === "0" || event.code === "Digit0") return "reset";
  return null;
}

/** Characters other shortcuts are read by, which some layouts type on the US bracket keys (Dvorak's / and =, German's +). */
const NOT_BRACKETS: ReadonlySet<string> = new Set(["/", "?", "=", "+", "-"]);

/**
 * Which bracket a key press stands for: 1 for ] (or }), -1 for [ (or {), else 0. The character typed counts first, so
 * layouts that type the brackets with Option or AltGr (⌥⌘9 types ] on a Finnish Mac) work. Without Option or AltGr,
 * the US bracket keys count too, wherever the layout puts them (Finnish ¨ and å), unless they type another shortcut's
 * character.
 */
function bracketOf(event: KeyChord): 1 | -1 | 0 {
  if (event.key === "]" || event.key === "}") return 1;
  if (event.key === "[" || event.key === "{") return -1;
  if (event.altKey || NOT_BRACKETS.has(event.key)) return 0;
  return event.code === "BracketRight" ? 1 : event.code === "BracketLeft" ? -1 : 0;
}

/**
 * Which focus action a key press asks for, or null when the key belongs to the shell.
 * macOS: ⌥⌘+arrow focuses the pane on that side, ⌘] and ⌘[ the next and previous pane; ⌘ with Option typing the
 * bracket counts too. Windows and Linux: Alt+arrow and Ctrl+Shift+] / Ctrl+Shift+[. Alt+arrow, not Ctrl+Alt+arrow,
 * which GNOME, Cinnamon and Xfce keep for switching workspaces; without `altFocuses` (the Alt keys focus panes
 * setting) it reaches the shell. Ctrl+Alt is AltGr on Windows, which types the brackets on many layouts, so there the
 * bracket keys take Ctrl+Shift without Alt, on the US bracket keys' places (Finnish ¨ and å), and AltGr typing reaches
 * the shell.
 */
export function focusAction(event: KeyChord, platform: Platform, altFocuses = true): FocusAction | null {
  const bracket = bracketOf(event);
  const step = bracket > 0 ? "next" : bracket < 0 ? "previous" : null;
  const dir = ARROWS[event.key];
  if (platform === "macos") {
    if (!event.metaKey || event.ctrlKey || event.shiftKey) return null;
    if (event.altKey && dir) return { towards: dir };
    return step;
  }
  if (event.metaKey) return null;
  if (event.altKey && !event.ctrlKey && !event.shiftKey) return altFocuses && dir ? { towards: dir } : null;
  if (event.ctrlKey && event.shiftKey && !event.altKey) return step;
  return null;
}

/**
 * Whether a key event shows or hides the pane numbers in the panes' chips: `hold` when the focus-by-number modifier (⌘ on
 * macOS, Alt on Windows and Linux) goes down alone, `release` when it comes up, `other` for any other key going down,
 * which cancels a hold still waiting to show them. Null for other key releases, and for every key on Windows and Linux
 * without `altFocuses`, where Alt+1–Alt+9 reach the shell.
 */
export function indexHintKey(
  event: KeyChord & { type: string },
  platform: Platform,
  altFocuses = true,
): "hold" | "release" | "other" | null {
  if (platform !== "macos" && !altFocuses) return null;
  const modifier = platform === "macos" ? "Meta" : "Alt";
  if (event.type === "keyup") return event.key === modifier ? "release" : null;
  if (event.type !== "keydown") return null;
  const alone =
    platform === "macos"
      ? event.metaKey && !event.altKey && !event.ctrlKey && !event.shiftKey
      : event.altKey && !event.metaKey && !event.ctrlKey && !event.shiftKey;
  return event.key === modifier && alone ? "hold" : "other";
}

/**
 * Which zoom action a key press asks for, or null when the key belongs to the shell.
 * macOS: ⌘= or ⌘+ in, ⌘− out, ⌘0 reset. Windows and Linux: Ctrl+= or Ctrl++ in, Ctrl+− out, Ctrl+0 reset, numpad
 * keys too. Shift is allowed where it is needed to type `+`; Alt and ⌃⌘ belong to other shortcuts.
 */
export function zoomAction(event: KeyChord, platform: Platform): ZoomAction | null {
  if (event.altKey) return null;
  if (platform === "macos") {
    if (!event.metaKey || event.ctrlKey) return null;
  } else if (!event.ctrlKey || event.metaKey) {
    return null;
  }
  const { key, code } = event;
  if (key === "=" || key === "+" || code === "Equal" || code === "NumpadAdd") return "in";
  if (platform === "macos" && event.shiftKey) return null;
  if (key === "-" || code === "Minus" || code === "NumpadSubtract") return "out";
  if (key === "0" || code === "Digit0" || code === "Numpad0") return "reset";
  return null;
}

/** The parts of a wheel event the wheel zoom reads. */
export interface WheelChord {
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  metaKey: boolean;
  deltaY: number;
  /** 0 pixels, 1 lines, 2 pages, as in WheelEvent. */
  deltaMode: number;
}

/** Wheel pixels that make one zoom step when a touchpad scrolls in small amounts. */
export const WHEEL_ZOOM_PIXELS = 50;

/**
 * The zoom a wheel event asks for, or null when the wheel belongs to the terminal: Ctrl with the wheel on Windows
 * and Linux, ⌘ with it on macOS, the same modifier as the zoom keys. Wheel up zooms in and down zooms out. A mouse
 * notch (a line or a page, or at least WHEEL_ZOOM_PIXELS pixels) is one step; a touchpad's small pixel amounts are
 * added up in `carried`, the pixels left over from earlier events, until they make a step. Returns the step, 0 when
 * none is due yet, and the pixels to carry to the next event.
 */
export function wheelZoom(
  event: WheelChord,
  platform: Platform,
  carried: number,
): { zoom: Exclude<ZoomAction, "reset"> | null; carried: number } | null {
  if (event.altKey || event.shiftKey) return null;
  if (platform === "macos") {
    if (!event.metaKey || event.ctrlKey) return null;
  } else if (!event.ctrlKey || event.metaKey) {
    return null;
  }
  const { deltaY } = event;
  if (deltaY === 0) return { zoom: null, carried };
  const zoom = deltaY < 0 ? "in" : "out";
  if (event.deltaMode !== 0 || Math.abs(deltaY) >= WHEEL_ZOOM_PIXELS) return { zoom, carried: 0 };
  // Turning back starts the count again.
  const total = Math.sign(carried) === Math.sign(deltaY) ? carried + deltaY : deltaY;
  if (Math.abs(total) < WHEEL_ZOOM_PIXELS) return { zoom: null, carried: total };
  return { zoom, carried: total - Math.sign(total) * WHEEL_ZOOM_PIXELS };
}

/** Whether a key press opens the settings: ⌘, on macOS, Ctrl+, on Windows and Linux. Null when it belongs to the shell. */
export function settingsShortcut(event: KeyChord, platform: Platform): "settings" | null {
  if (event.key !== "," || event.altKey || event.shiftKey) return null;
  if (platform === "macos") return event.metaKey && !event.ctrlKey ? "settings" : null;
  return event.ctrlKey && !event.metaKey ? "settings" : null;
}

/**
 * Whether a key press opens or closes the Keyboard Shortcuts sheet: ⌘/ on macOS, Ctrl+Shift+/ (Ctrl+? on a US
 * keyboard) on Windows and Linux, where plain Ctrl+/ stays the shell's undo. The key is read by the character it
 * types, so a layout that types `/` with Shift (⇧⌘7 on a Finnish Mac) works too; the numpad's `/` is left alone.
 * Null when it belongs to the shell.
 */
export function shortcutsShortcut(event: KeyChord, platform: Platform): "shortcuts" | null {
  if (event.altKey || event.code?.startsWith("Numpad")) return null;
  if (platform === "macos") return event.metaKey && !event.ctrlKey && event.key === "/" ? "shortcuts" : null;
  const slash = event.key === "/" || event.key === "?";
  return slash && event.ctrlKey && event.shiftKey && !event.metaKey ? "shortcuts" : null;
}

/**
 * Whether a key press focuses the oldest pane that needs you: ⌘J on macOS, Ctrl+Shift+J on Windows and Linux.
 * Null when it belongs to the shell.
 */
export function attentionShortcut(event: KeyChord, platform: Platform): "next" | null {
  const isJ = event.key.toLowerCase() === "j" || event.code === "KeyJ";
  if (!isJ || event.altKey) return null;
  if (platform === "macos") return event.metaKey && !event.ctrlKey && !event.shiftKey ? "next" : null;
  return event.ctrlKey && event.shiftKey && !event.metaKey ? "next" : null;
}

/**
 * Whether a key press toggles Zen mode: ⇧⌘Enter on macOS, Ctrl+Shift+Enter on Windows and Linux. Null when it
 * belongs to the shell.
 */
export function zenAction(event: KeyChord, platform: Platform): "zen" | null {
  if (event.key !== "Enter" || !event.shiftKey || event.altKey) return null;
  if (platform === "macos") return event.metaKey && !event.ctrlKey ? "zen" : null;
  return event.ctrlKey && !event.metaKey ? "zen" : null;
}

/**
 * Whether a key press minimizes the focused pane (⇧⌘M on macOS, Ctrl+Shift+M on Windows and Linux) or restores the
 * pane minimized last (⌥⇧⌘M, Ctrl+Alt+Shift+M). Null when it belongs to the shell. ⌘M without Shift stays macOS's
 * window minimize, and plain Ctrl+M stays the shell's Enter. M is read by `code` too, since ⌥ changes the key.
 */
export function minimizeAction(event: KeyChord, platform: Platform): MinimizeAction | null {
  const isM = event.key.toLowerCase() === "m" || event.code === "KeyM";
  if (!isM || !event.shiftKey) return null;
  const chord = platform === "macos" ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
  if (!chord) return null;
  return event.altKey ? "restore" : "minimize";
}

/**
 * Which find action a key press asks for, or null when the key belongs to the shell.
 * macOS: ⌘F find, ⌘G next, ⇧⌘G previous. Windows and Linux: Ctrl+Shift+F find, F3 next, Shift+F3 previous; plain
 * Ctrl+F stays with the shell.
 */
export function findAction(event: KeyChord, platform: Platform): FindAction | null {
  if (event.altKey) return null;
  const key = event.key.toLowerCase();
  if (platform === "macos") {
    if (!event.metaKey || event.ctrlKey) return null;
    if (key === "f" && !event.shiftKey) return "find";
    if (key === "g") return event.shiftKey ? "previous" : "next";
    return null;
  }
  if (event.metaKey) return null;
  if (event.ctrlKey) return event.shiftKey && (key === "f" || event.code === "KeyF") ? "find" : null;
  if (event.key === "F3") return event.shiftKey ? "previous" : "next";
  return null;
}

/**
 * Which tab action a key press asks for, or null when the key belongs to the shell.
 * macOS: ⇧⌘T new, ⇧⌘] / ⇧⌘[ and Ctrl+Tab / Ctrl+Shift+Tab next and previous, ⌃⇧⌘] / ⌃⇧⌘[ move the pane; ⌥ held
 * to type the bracket (⇧⌥⌘9 on a Finnish Mac) counts too. Windows and Linux: Ctrl+Alt+Shift+T new, Ctrl+Tab /
 * Ctrl+Shift+Tab and Ctrl+PageDown / Ctrl+PageUp next and previous, Ctrl+Shift+PageDown / Ctrl+Shift+PageUp move the
 * pane.
 */
export function tabAction(event: KeyChord, platform: Platform): TabAction | null {
  const key = event.key.toLowerCase();
  if (platform === "macos") {
    if (event.metaKey && event.shiftKey) {
      if (!event.ctrlKey && !event.altKey && (key === "t" || event.code === "KeyT")) return "new";
      const bracket = bracketOf(event);
      if (bracket === 0) return null;
      if (event.ctrlKey) return bracket > 0 ? "moveNext" : "movePrevious";
      return bracket > 0 ? "next" : "previous";
    }
    if (event.ctrlKey && !event.metaKey && !event.altKey && event.key === "Tab") {
      return event.shiftKey ? "previous" : "next";
    }
    return null;
  }
  if (event.metaKey || !event.ctrlKey) return null;
  if (event.altKey) return event.shiftKey && (key === "t" || event.code === "KeyT") ? "new" : null;
  if (event.key === "Tab") return event.shiftKey ? "previous" : "next";
  const page = event.key === "PageDown" ? 1 : event.key === "PageUp" ? -1 : 0;
  if (page === 0) return null;
  if (event.shiftKey) return page > 0 ? "moveNext" : "movePrevious";
  return page > 0 ? "next" : "previous";
}

const LINE_EDIT_META: Readonly<Record<string, string>> = { ArrowLeft: "\x01", ArrowRight: "\x05", Backspace: "\x15" };
const LINE_EDIT_ALT: Readonly<Record<string, string>> = { ArrowLeft: "\x1bb", ArrowRight: "\x1bf", Backspace: "\x17" };

/**
 * The bytes a line-editing key sends to the shell instead of xterm's own sequence, or null when the key passes
 * through. macOS only: ⌘← `^A`, ⌘→ `^E`, ⌘⌫ `^U`, ⌥← `ESC b`, ⌥→ `ESC f`, ⌥⌫ `^W`. Exactly one of ⌘ or ⌥ is
 * held, with no Ctrl or Shift, so ⌃⌘arrows (the layout keys) and Shift selection are untouched.
 */
export function lineEditInput(event: KeyChord, platform: Platform): string | null {
  if (platform !== "macos" || event.ctrlKey || event.shiftKey || event.metaKey === event.altKey) return null;
  return (event.metaKey ? LINE_EDIT_META : LINE_EDIT_ALT)[event.key] ?? null;
}

/** The platform the webview runs on. */
export function currentPlatform(userAgent: string = navigator.userAgent): Platform {
  if (/Mac/.test(userAgent)) return "macos";
  if (/Windows/.test(userAgent)) return "windows";
  return "linux";
}
