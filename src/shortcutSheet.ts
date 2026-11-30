import { shortcutsShortcut, type Platform } from "./keymap";
import { ctrlCCopies, ctrlVPastes, type Settings } from "./settings";
import {
  SHORTCUT_GROUPS,
  SHORTCUTS,
  type ChordSpec,
  type Keys,
  type ShortcutAction,
  type ShortcutGroup,
} from "./shortcuts";

/** What decides which keys work right now, besides the platform: the settings that change bindings. */
export interface SheetOptions {
  platform: Platform;
  /** Settings › Keyboard: Alt+1–9 and Alt+arrows focus panes (Windows and Linux; macOS uses ⌘ and ⌥⌘). */
  altFocusesPanes: boolean;
  /** Plain Ctrl+V pastes, as `ctrlVPastes` gives it for the platform. */
  ctrlVPastes: boolean;
  /** Plain Ctrl+C copies a selection, as `ctrlCCopies` gives it for the platform. */
  ctrlCCopies: boolean;
  /** Actions this window cannot carry out, left out (the browser preview has no attention marks). */
  unavailable?: readonly ShortcutAction[];
}

/** The sheet's options for `settings` on `platform`; without `attention` (the browser preview) ⌘J is left out. */
export function sheetOptions(settings: Settings, platform: Platform, attention: boolean): SheetOptions {
  const { behaviour } = settings;
  return {
    platform,
    altFocusesPanes: behaviour.altFocusesPanes,
    ctrlVPastes: ctrlVPastes(behaviour.ctrlVPaste, platform),
    ctrlCCopies: ctrlCCopies(behaviour.ctrlCCopy, platform),
    unavailable: attention ? [] : ["attention:next"],
  };
}

/** One row of the sheet: what it does and its keys, braces marking key caps; null keys come with a note why. */
export interface SheetRow {
  action: ShortcutAction;
  label: string;
  keys: string | null;
  note?: string;
}

export interface SheetGroup {
  group: ShortcutGroup;
  rows: SheetRow[];
}

/** The actions Alt+1–9 and Alt+arrows carry out on Windows and Linux, which the Alt keys setting turns off. */
const ALT_FOCUS: readonly ShortcutAction[] = ["pane:focus", "focus:direction"];

/** A row's keys and note on the sheet's platform, with the settings applied; undefined when it has none there. */
function rowKeys(action: ShortcutAction, keys: Keys | null, options: SheetOptions): Omit<SheetRow, "action" | "label"> | undefined {
  if (!keys) return undefined;
  if (options.platform === "macos") return { keys: keys.keys };
  if (ALT_FOCUS.includes(action) && !options.altFocusesPanes) {
    return { keys: null, note: "Off in Settings › Keyboard" };
  }
  if (action === "clipboard:paste" && options.ctrlVPastes) return { keys: `${keys.keys} or {Ctrl+V}` };
  if (action === "clipboard:copy" && options.ctrlCCopies) {
    return { keys: `${keys.keys} or {Ctrl+C}`, note: "Ctrl+C copies only while text is selected" };
  }
  return { keys: keys.keys };
}

/**
 * The Keyboard Shortcuts sheet's rows for `options`: every shortcut with keys on the platform, in the groups' order,
 * showing the keys that work with the current settings. Groups with no rows are left out.
 */
export function sheetGroups(options: SheetOptions): SheetGroup[] {
  const unavailable = options.unavailable ?? [];
  return SHORTCUT_GROUPS.map((group) => ({
    group,
    rows: SHORTCUTS.filter((s) => s.group === group && !unavailable.includes(s.action)).flatMap((s) => {
      const keys = rowKeys(s.action, options.platform === "macos" ? s.mac : s.other, options);
      return keys ? [{ action: s.action, label: s.label, ...keys }] : [];
    }),
  })).filter((g) => g.rows.length > 0);
}

/** Words for the macOS modifier symbols, so typing "shift" or "cmd" finds ⇧ and ⌘. */
const SYMBOL_WORDS: Readonly<Record<string, string>> = {
  "⌘": "cmd command",
  "⇧": "shift",
  "⌥": "option alt opt",
  "⌃": "control ctrl",
};

/** Other words people search for an action by, which its label does not use. */
const SEARCH_WORDS: Partial<Readonly<Record<ShortcutAction, string>>> = {
  "zoom:in": "zoom font bigger",
  "zoom:out": "zoom font",
  "zoom:reset": "zoom font",
  "layout:reset": "grid even sizes",
  "layout:move": "swap grid",
  "pane:new": "terminal split open",
  "pane:close": "terminal",
  "zen": "alone centre center",
  "find:find": "search",
  "find:next": "search find",
  "find:previous": "search find",
  "attention:next": "attention notification",
  "shortcuts": "help keys",
};

/** Everything a row is found by: its group, label, keys (caps and symbols spelled out), note and search words. */
function haystack(group: ShortcutGroup, row: SheetRow): string {
  const keys = (row.keys ?? "").replace(/[{}]/g, "");
  const words = [...keys].map((c) => SYMBOL_WORDS[c] ?? "").join(" ");
  return `${group} ${row.label} ${keys} ${words} ${row.note ?? ""} ${SEARCH_WORDS[row.action] ?? ""}`.toLowerCase();
}

/**
 * The rows of `groups` that match `query`: each of its words must appear in the row's group, label, keys, note or
 * other words it is known by (zoom for the text size), ignoring case. An empty query keeps everything; groups left with no rows are dropped.
 */
export function filterSheet(groups: SheetGroup[], query: string): SheetGroup[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return groups;
  return groups
    .map(({ group, rows }) => ({
      group,
      rows: rows.filter((row) => {
        const text = haystack(group, row);
        return words.every((word) => text.includes(word));
      }),
    }))
    .filter((g) => g.rows.length > 0);
}

/** A keys text split into key caps (between braces) and the plain text between them. */
export function keyParts(keys: string): { cap: boolean; text: string }[] {
  return keys
    .split(/(\{[^}]*\})/)
    .filter(Boolean)
    .map((part) => (part.startsWith("{") ? { cap: true, text: part.slice(1, -1) } : { cap: false, text: part }));
}

/** The chord a menu item shows for `action` on `platform`: the first one listed, or undefined when it has none. */
export function menuChord(action: ShortcutAction, platform: Platform): ChordSpec | undefined {
  const shortcut = SHORTCUTS.find((s) => s.action === action);
  return (platform === "macos" ? shortcut?.mac : shortcut?.other)?.chords[0];
}

const MAC_SYMBOLS: Readonly<Record<string, string>> = { ctrl: "⌃", alt: "⌥", shift: "⇧", meta: "⌘" };
const OTHER_NAMES: Readonly<Record<string, string>> = { ctrl: "Ctrl", alt: "Alt", shift: "Shift", meta: "Win" };
/** Modifiers in the order each platform writes them: ⌃⌥⇧⌘ on macOS, Ctrl+Alt+Shift elsewhere. */
const MODIFIER_ORDER = ["ctrl", "alt", "shift", "meta"] as const;
const KEY_TEXT: Readonly<Record<string, string>> = {
  BracketLeft: "[",
  BracketRight: "]",
  Slash: "/",
  Comma: ",",
  Equal: "=",
  Minus: "−",
  ArrowLeft: "←",
  ArrowRight: "→",
  ArrowUp: "↑",
  ArrowDown: "↓",
};

/** A chord as a menu shows it: `⇧⌘T` on macOS, `Ctrl+Shift+T` on Windows and Linux. */
export function chordText(chord: ChordSpec, platform: Platform): string {
  const key = /^(?:Key|Digit)(.)$/.exec(chord.code)?.[1] ?? KEY_TEXT[chord.code] ?? chord.code;
  const mods = MODIFIER_ORDER.filter((m) => chord.mods.includes(m));
  if (platform === "macos") return mods.map((m) => MAC_SYMBOLS[m]).join("") + (key === "Enter" ? "↩" : key);
  return [...mods.map((m) => OTHER_NAMES[m]), key].join("+");
}

/** A chord as a Tauri menu accelerator, such as `Shift+Cmd+T` or `Ctrl+Shift+BracketRight`. */
export function chordAccelerator(chord: ChordSpec): string {
  const names: Readonly<Record<string, string>> = { ctrl: "Ctrl", alt: "Alt", shift: "Shift", meta: "Cmd" };
  return [...MODIFIER_ORDER.filter((m) => chord.mods.includes(m)).map((m) => names[m]), chord.code].join("+");
}

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children);
  return el;
}

/** A row's keys as `<kbd>` caps with the text between them, or its note when it has no keys. */
function keysCell(row: SheetRow): HTMLElement {
  const cell = element("dd", { className: "shortcut-sheet-keys" });
  if (row.keys) {
    for (const part of keyParts(row.keys)) cell.append(part.cap ? element("kbd", {}, part.text) : part.text);
  }
  if (row.note) cell.append(element("span", { className: "shortcut-sheet-note" }, row.note));
  return cell;
}

/** The elements that take Tab inside `root`, in order. */
function tabbable(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>("input, button, [tabindex]")].filter(
    (el) => el.tabIndex >= 0 && !el.hidden && !(el as HTMLButtonElement).disabled,
  );
}

export interface ShortcutSheet {
  /** Opens the sheet, or closes it when it is open. */
  toggle(): void;
}

/**
 * The Keyboard Shortcuts sheet: every shortcut of the platform, grouped, as `options()` says they work now. Typing
 * filters it, the list scrolls, Tab stays inside it, and Escape, Close or the sheet's own shortcut close it; then
 * `onClose` runs, which gives the keyboard back to the focused pane.
 */
export function createShortcutSheet(options: () => SheetOptions, onClose: () => void): ShortcutSheet {
  let dialog: HTMLDialogElement | undefined;

  const open = () => {
    const { platform } = options();
    const groups = sheetGroups(options());
    const title = element("h2", { id: "shortcut-sheet-title" }, "Keyboard shortcuts");
    const filter = element("input", {
      type: "search",
      className: "shortcut-sheet-filter",
      placeholder: "Type to filter",
      autocomplete: "off",
      spellcheck: false,
    });
    filter.setAttribute("aria-label", "Filter shortcuts");
    const list = element("div", { className: "shortcut-sheet-list", id: "shortcut-sheet-list", tabIndex: 0 });
    list.setAttribute("aria-label", "Shortcuts");
    filter.setAttribute("aria-controls", list.id);
    const empty = element("p", { className: "shortcut-sheet-empty", hidden: true });
    empty.setAttribute("role", "status");
    const close = element("button", { type: "button", className: "settings-save" }, "Close");
    const hint = element(
      "span",
      { className: "settings-version" },
      platform === "macos" ? "macOS" : platform === "windows" ? "Windows" : "Linux",
    );
    const sheet = element(
      "dialog",
      { className: "settings shortcut-sheet" },
      element("header", { className: "settings-header" }, title),
      filter,
      list,
      empty,
      element("footer", { className: "settings-footer" }, hint, element("div", { className: "settings-actions" }, close)),
    );
    sheet.setAttribute("aria-labelledby", title.id);

    const render = () => {
      const shown = filterSheet(groups, filter.value);
      list.replaceChildren(
        ...shown.map(({ group, rows }) => {
          const heading = element("h3", {}, group);
          return element(
            "section",
            { className: "shortcut-sheet-group" },
            heading,
            element("dl", {}, ...rows.map((row) => element("div", { className: "shortcut-sheet-row" },
              element("dt", {}, row.label), keysCell(row)))),
          );
        }),
      );
      list.hidden = shown.length === 0;
      empty.hidden = shown.length > 0;
      empty.textContent = shown.length > 0 ? "" : `No shortcut matches "${filter.value.trim()}".`;
    };
    filter.addEventListener("input", render);
    render();

    sheet.addEventListener("keydown", (event) => {
      // The sheet's keys are its own: no pane shortcut acts on them.
      event.stopPropagation();
      if (event.key === "Escape" || shortcutsShortcut(event, platform)) {
        // Cancelling the sheet's own shortcut keeps the macOS Help menu from opening it again.
        event.preventDefault();
        sheet.close();
      } else if (event.key === "Tab") {
        // Tab and Shift+Tab go round the filter, the list and Close.
        const stops = tabbable(sheet);
        const at = stops.indexOf(document.activeElement as HTMLElement);
        const next = stops[(at + (event.shiftKey ? -1 : 1) + stops.length) % stops.length];
        if (next) {
          event.preventDefault();
          next.focus();
        }
      } else if (event.target !== filter && event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
        // Typing anywhere in the sheet filters it.
        filter.focus();
      }
    });
    sheet.addEventListener("cancel", (event) => {
      event.preventDefault();
      sheet.close();
    });
    sheet.addEventListener("close", () => {
      sheet.remove();
      if (dialog === sheet) dialog = undefined;
      onClose();
    });
    close.addEventListener("click", () => sheet.close());

    dialog = sheet;
    document.body.append(sheet);
    sheet.showModal();
    filter.focus();
  };

  return {
    toggle: () => {
      if (dialog) dialog.close();
      else open();
    },
  };
}
