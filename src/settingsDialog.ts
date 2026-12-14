import { playAttentionSound } from "./attentionSound";
import type { InstalledShells, ShellProblem, UnsavedChoice } from "./backend";
import type { Platform } from "./keymap";
import {
  integrationChanges, type IntegrationOutcome, integrationRowView, type Integrations, type IntegrationStatus,
  withChanges,
} from "./integrations";
import { TILING_MODES, type TilingMode } from "./layout";
import { MIN_RESPONSIVE_LINE_HEIGHT, MIN_RESPONSIVE_SIZE, RESPONSIVE_STRENGTH } from "./responsive";
import {
  APP_ICONS, type AppIcon, BACKGROUND_BRIGHTNESS, BOUNCE_MODES, type BounceMode, CONFIRM_CLOSE, type ConfirmClose, CURSOR_STYLES, ctrlCCopies, ctrlCCopyFor, ctrlVPasteFor, ctrlVPastes, type CursorStyle,
  DEFAULT_FONT_FAMILY, DEFAULT_SETTINGS, FONT_RANGES, fontFamilyList, INACTIVE_OPACITY, normalize, NOTIFY_MODES,
  type NotifyMode,
  type PromptId, SCROLLBACK_RANGE, type Settings, ZEN_WIDTH_RANGE,
} from "./settings";
import { PROMPT_STYLES, type PromptSegment } from "./promptStyles";
import { REMOTE_SNIPPETS, type RemoteShell } from "./remoteSnippets";
import { createSettingsSession, dirty, same, turnsOffRestore, whileTyping } from "./settingsSession";
import { resetOnRightClick } from "./sliderReset";
import { THEMES, type Theme } from "./themes";
import { clipboardFailureMessage, showError } from "./toast";
import { fallbackCell, pictureWindowSize, type PictureWindow, tilingPicture } from "./tilingPicture";
import { APP_PR, APP_VERSION, settingsVersionLabel, VERSION_LABEL } from "./version";

/** Fonts shipped with the app, listed under "Bundled". */
const BUNDLED_FONTS = [
  DEFAULT_FONT_FAMILY, "Victor Mono", "Commit Mono", "Recursive Mono", "Cascadia Code",
];
/**
 * Fonts to look for when the webview can't list the installed ones (`queryLocalFonts` is Chromium only); only the
 * ones that are actually installed show under "Installed".
 */
const COMMON_MONO_FONTS = [
  "Geist Mono", "JetBrains Mono", "Fira Code", "Cascadia Code", "Iosevka", "Source Code Pro", "Hack",
  "IBM Plex Mono", "SF Mono", "Menlo", "Monaco", "Consolas", "DejaVu Sans Mono", "Ubuntu Mono",
];

/** The Claude Code setting that makes it send its notifications as escape codes tiili hears. */
const CLAUDE_CODE_SETTING = '"preferredNotifChannel": "iterm2"';

/** The text the Ligatures example and the preview draw, rich in the pairs coding fonts join. */
const LIGATURE_SAMPLE = "-> => != === <= >= ::";

/** The preview's terminal is drawn no bigger than this, so a large font still fits the strip. */
const PREVIEW_MAX_SIZE = 18;
/** The Shell menu's Other… entry; no shell path can be this value. */
const OTHER_SHELL = "\u0000other";

/** A shell a user might type the path of on each platform: the shell path field's placeholder and examples. */
export const SHELL_EXAMPLES: Record<Platform, string> = {
  macos: "/opt/homebrew/bin/nu",
  windows: "C:\\Program Files\\PowerShell\\7\\pwsh.exe",
  linux: "/usr/bin/fish",
};

/** The line under the shell path field saying why `problem` keeps that path from starting a pane on `platform`. */
export function shellProblemText(problem: ShellProblem, platform: Platform): string {
  const example = SHELL_EXAMPLES[platform];
  switch (problem) {
    case "notAbsolute":
      return `Enter the shell's full path, such as ${example}.`;
    case "missing":
      return platform === "windows"
        ? `tiili can't find this program. Enter its full path, such as ${example}.`
        : "There is no file at this path.";
    case "folder":
      return "This is a folder. Enter the path of the shell program inside it.";
    case "notExecutable":
      return "This file can't be run. Check that it is a program and that you may run it.";
  }
}

/**
 * Whether Save must stop for the shell path: it names a shell that can't start (`problem`) and is not the path
 * already saved, so a wrong path is never written; one saved earlier that stopped working only shows its problem.
 */
export function shellBlocksSave(savedShell: string, writtenShell: string, problem: ShellProblem | null): boolean {
  return problem !== null && writtenShell !== savedShell;
}

/** The settings tabs in order; Style opens first. */
export const SETTINGS_TABS = [
  "Style", "Typography", "Panes", "Keyboard", "Notifications", "General", "Integrations",
] as const;
type SettingsTab = (typeof SETTINGS_TABS)[number];

export interface SettingsDialogOptions {
  initial: Settings;
  /** Names the app icon's place (Dock, Taskbar or Launcher) and shows the Windows notification hint. */
  platform: Platform;
  /** Shows the Dock icon choice; only macOS lets the user pick it. */
  showAppIcon: boolean;
  /** Applies settings live; called on every change, and with the opening settings again on Cancel. */
  apply: (settings: Settings) => Promise<void> | void;
  /** Saves settings; called when the user presses Save, and the settings close once it resolves. */
  save: (settings: Settings) => Promise<void>;
  /**
   * Asks what to do with unsaved changes when Esc or the OS close control would close the settings: save, discard
   * or keep editing.
   */
  confirmUnsaved: () => Promise<UnsavedChoice>;
  /** Called after the settings close, e.g. to give the terminal its focus back or to close the settings window. */
  onClose: () => void;
  /** Puts text on the clipboard, for the Remote shells snippet's and the Agents line's Copy buttons. */
  copy: (text: string) => Promise<void>;
  /**
   * Checks for a new version now, ignoring the daily limit and a skipped version, and opens the update dialog when
   * there is one; resolves whether there was. Without it (the dev server) there is no Check now button.
   */
  checkForUpdates?: () => Promise<boolean>;
  /**
   * Deletes the saved scrollback and command lines; called once settings that turn "Restore scrollback and
   * commands" off are saved.
   */
  clearRestored?: () => Promise<void>;
  /** Turns agent integrations on and off from the Integrations tab. Without it (the dev server) the tab says so. */
  integrations?: Integrations;
  /**
   * The default shell's name and the installed shells, for the Shell menu; asked each time the settings open. Without
   * it the menu offers System default and Other… only.
   */
  installedShells?: () => Promise<InstalledShells>;
  /**
   * Why a shell path cannot start a pane, or null when it can; asked when the path field is left and on Save. Without
   * it every path is taken as it is.
   */
  checkShell?: (path: string) => Promise<ShellProblem | null>;
}

export interface SettingsDialog {
  open(): void;
  /** Takes settings saved elsewhere as the saved settings, keeping unsaved edits (see {@link SettingsPage.adopt}). */
  adopt(settings: Settings): void;
}

export interface SettingsPage {
  /**
   * Takes settings saved elsewhere (another window, an edge drag's Zen width, the splash's opt-out) as the saved
   * settings, keeping the user's unsaved edits on top of them in the form and the preview.
   */
  adopt(settings: Settings): void;
  /**
   * The OS close control: asks first when something is unsaved; resolves true once back to the opening settings, so
   * the window may close, and false to keep it open (kept editing, or Save, which closes the window itself).
   */
  requestClose(): Promise<boolean>;
}

/** The settings form, ready to mount in a dialogue or a page. */
interface SettingsForm {
  form: HTMLFormElement;
  /** Fills the form with the saved settings on its first tab, focuses the theme grid and lists installed fonts. */
  reset(): void;
  adopt(settings: Settings): void;
  /** Cancel: back to the opening settings, unsaved, then closes. */
  revert(): Promise<void>;
  /** Esc: like Cancel when nothing is unsaved, else asks first whether to save, discard or keep editing. */
  requestClose(): Promise<void>;
  /** The OS close control: {@link SettingsPage.requestClose}. */
  settle(): Promise<boolean>;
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

function numberInput(name: string, range: { min: number; max: number; step: number }): HTMLInputElement {
  return element("input", {
    type: "number", name, min: String(range.min), max: String(range.max), step: String(range.step),
  });
}

/**
 * A slider with a filled track and a live readout; `input` is the range, `control` the pair to put in a row.
 * Right-clicking its thumb puts it back to `fallback`, its default.
 */
function rangeInput(name: string, label: string, range: { min: number; max: number; step: number }, fallback: number) {
  const input = numberInput(name, range);
  input.type = "range";
  input.setAttribute("aria-label", label);
  const out = element("output", {}, "");
  const sync = () => {
    out.textContent = String(Number(input.value));
    input.style.setProperty("--fill", `${((input.valueAsNumber - range.min) / (range.max - range.min)) * 100}%`);
  };
  input.addEventListener("input", sync);
  resetOnRightClick(input, fallback, sync);
  const control = element("div", { className: "settings-range" }, input, out);
  return { input, control, sync };
}

let measureContext: CanvasRenderingContext2D | null | undefined;
function textWidth(font: string, text: string): number {
  measureContext ??= document.createElement("canvas").getContext("2d");
  if (!measureContext) return 0;
  measureContext.font = font;
  return measureContext.measureText(text).width;
}

/** True when `name` is a fixed-width font: its narrow and wide letters take the same width. */
function isMonospace(name: string): boolean {
  const font = `16px "${name}", sans-serif`;
  return Math.abs(textWidth(font, "iiiiiiii") - textWidth(font, "WWWWWWWW")) < 0.01;
}

/** True when `name` is installed: it changes the width of text that would otherwise use a generic font. */
function isInstalled(name: string): boolean {
  return ["monospace", "serif"].some(
    (base) => textWidth(`16px "${name}", ${base}`, "mmmmmmmmmmlli") !== textWidth(`16px ${base}`, "mmmmmmmmmmlli"),
  );
}

type LocalFontsWindow = { queryLocalFonts?: () => Promise<{ family: string }[]> };

/** The fixed-width font families installed on the machine, sorted: all of them where the webview can list fonts. */
async function installedMonospaceFonts(): Promise<string[]> {
  const query = (window as LocalFontsWindow).queryLocalFonts;
  let names: string[];
  try {
    names = query
      ? [...new Set((await query.call(window)).map((f) => f.family))].filter(isMonospace)
      : COMMON_MONO_FONTS.filter((n) => isInstalled(n) && isMonospace(n));
  } catch {
    // Permission to list fonts was refused.
    names = COMMON_MONO_FONTS.filter((n) => isInstalled(n) && isMonospace(n));
  }
  return names.filter((n) => !BUNDLED_FONTS.includes(n)).sort((a, b) => a.localeCompare(b));
}

const TILING_LABELS: Record<TilingMode, string> = {
  grid: "Grid",
  wide: "Wide grid",
  tall: "Tall grid",
  columns: "Side by side",
  rows: "Stacked",
};

/**
 * The terminal window the settings belong to: the inner size its settings window's URL carries, else this window's
 * (the in-window dialogue), with a cell of `font` measured on a canvas, or a fallback cell when that can't be.
 */
function pictureWindow(font: Settings["font"]): PictureWindow {
  const { width, height } = pictureWindowSize(window.location.search, { width: window.innerWidth, height: window.innerHeight });
  const context = document.createElement("canvas").getContext("2d");
  if (context) {
    context.font = `${font.size}px ${fontFamilyList(font.family)}`;
    const metrics = context.measureText("W");
    const line = (metrics.fontBoundingBoxAscent + metrics.fontBoundingBoxDescent) * font.lineHeight;
    if (metrics.width > 0 && line > 0) return { width, height, cell: { width: metrics.width, height: line } };
  }
  return { width, height, cell: fallbackCell(font.size, font.lineHeight) };
}

/**
 * A tiny picture of how seven panes tile in `mode`, drawn as bricks. With `shape`, Grid's picture follows that
 * window's shape (see {@link tilingPicture}).
 */
function tilingIcon(mode: TilingMode, shape?: PictureWindow): HTMLElement {
  const { grid: { cols, rows, cells }, width, height } = tilingPicture(mode, shape);
  const gap = 1;
  const rects = cells.map((cell) => {
    const w = (width - (cols - 1) * gap) / cols;
    const x = cell.col * cell.colSpan * (w + gap);
    const span = w * cell.colSpan + gap * (cell.colSpan - 1);
    const h = (height - (rows - 1) * gap) / rows;
    return `<rect x="${x.toFixed(2)}" y="${(cell.row * (h + gap)).toFixed(2)}" width="${span.toFixed(2)}" ` +
      `height="${h.toFixed(2)}" rx="0.5"/>`;
  });
  const icon = element("span", { className: "settings-layout-icon" });
  icon.setAttribute("aria-hidden", "true");
  icon.innerHTML =
    `<svg viewBox="0 0 ${width.toFixed(2)} ${height.toFixed(2)}" width="${width.toFixed(2)}" height="${height.toFixed(2)}" ` +
    `fill="currentColor">${rects.join("")}</svg>`;
  return icon;
}

const CURSOR_LABELS: Record<CursorStyle, string> = { block: "Block", underline: "Underline", bar: "Bar" };
const APP_ICON_LABELS: Record<AppIcon, string> = { system: "System", light: "Light", dark: "Dark" };
const NOTIFY_LABELS: Record<NotifyMode, string> = {
  messages: "Messages", messagesAndBells: "Messages and bells", off: "Off",
};
const BOUNCE_LABELS: Record<BounceMode, string> = { once: "Once", untilReturn: "Until I return", never: "Never" };
const CONFIRM_CLOSE_LABELS: Record<ConfirmClose, string> = { busy: "When busy", always: "Always", never: "Never" };
/** Where each platform shows the app icon, and what its icon does to ask for attention. */
const APP_ICON_PLACES: Record<Platform, { place: string; asks: string }> = {
  macos: { place: "Dock", asks: "Bounce" },
  windows: { place: "Taskbar", asks: "Flash" },
  linux: { place: "App icon", asks: "Request attention" },
};

/** The "DEFAULT" tag on the default choice's card or row. */
function defaultTag(): HTMLElement {
  return element("span", { className: "settings-tag" }, "DEFAULT");
}

let tooltipCount = 0;

/** An ⓘ button whose tooltip, shown on hover and keyboard focus, holds `hint`; the tooltip also describes the button. */
function infoButton(about: string, hint: string): HTMLElement {
  const tip = element("span", { className: "settings-tooltip", id: `settings-tip-${tooltipCount++}` }, hint);
  tip.setAttribute("role", "tooltip");
  const button = element("button", { type: "button", className: "settings-info" }, "ⓘ");
  button.setAttribute("aria-label", `About ${about}`);
  button.setAttribute("aria-describedby", tip.id);
  return element("span", { className: "settings-info-wrap" }, button, tip);
}

/** A section: its heading, with an ⓘ hint beside it when given, then its contents. */
function section(title: string, hint: string | undefined, ...children: HTMLElement[]): HTMLFieldSetElement {
  const legend = element("legend", {}, element("span", {}, title));
  if (hint) legend.append(infoButton(title, hint));
  return element("fieldset", {}, legend, ...children);
}

/** A label on the left and its controls in a line on the right. */
function row(label: string, ...controls: (HTMLElement | string)[]): HTMLElement {
  return element("div", { className: "settings-row" },
    element("span", { className: "settings-row-label" }, label),
    element("div", { className: "settings-row-controls" }, ...controls));
}

/** `text` with its `backticked` parts as code. */
function withCode(text: string): (HTMLElement | string)[] {
  return text.split("`").map((part, i) => (i % 2 === 1 ? element("code", {}, part) : part));
}

/** A checkbox with its text after it. */
function check(input: HTMLInputElement, text: string): HTMLLabelElement {
  return element("label", { className: "settings-check" }, input, element("span", {}, text));
}

/**
 * A segmented control: a radio group of buttons, one checked. Left/Right (and Up/Down) move the choice round, Home
 * and End go to the ends, and Tab reaches the checked button. `onChange` runs when the user picks another one.
 */
function segmented<T extends string>(
  label: string,
  choices: readonly { value: T; label: string }[],
  onChange: () => void,
) {
  let value = choices[0].value;
  const buttons = choices.map((choice) => {
    const button = element("button", { type: "button", className: "settings-segment" }, choice.label);
    button.setAttribute("role", "radio");
    return button;
  });
  const el = element("div", { className: "settings-segmented" }, ...buttons);
  el.setAttribute("role", "radiogroup");
  el.setAttribute("aria-label", label);

  /** Checks `next`, without telling `onChange`. */
  const set = (next: T) => {
    value = next;
    buttons.forEach((button, i) => {
      const on = choices[i].value === next;
      button.setAttribute("aria-checked", String(on));
      button.tabIndex = on ? 0 : -1;
    });
  };
  const pick = (index: number, focus: boolean) => {
    const i = (index + choices.length) % choices.length;
    if (choices[i].value !== value) {
      set(choices[i].value);
      onChange();
    }
    if (focus) buttons[i].focus();
  };
  buttons.forEach((button, i) => {
    button.addEventListener("click", () => pick(i, false));
    button.addEventListener("keydown", (event) => {
      const moves: Record<string, number> = {
        ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: choices.length - 1,
      };
      const next = moves[event.key];
      if (next === undefined) return;
      event.preventDefault();
      pick(next, true);
    });
  });
  set(value);
  return {
    el,
    value: () => value,
    set,
    setDisabled: (disabled: boolean) => buttons.forEach((button) => (button.disabled = disabled)),
  };
}

interface PickItem { id: string; name: string }
interface PickGroup { label?: string; items: PickItem[] }

/**
 * A focusable single-select list in groups, for font families. Up/Down, Home/End and clicks select at once (the
 * choice applies as focus moves) unless `locked`. `render` decorates each row; groups can be replaced later.
 */
function pickList(
  label: string,
  onSelect: () => void,
  locked: () => boolean,
  render: (row: HTMLElement, item: PickItem) => void = () => {},
) {
  let value = "";
  let items: PickItem[] = [];
  let rows: HTMLElement[] = [];
  const list = element("div", { className: "settings-list", tabIndex: 0 });
  list.setAttribute("role", "listbox");
  list.setAttribute("aria-label", label);

  /** Marks `id` selected and scrolls it into view, without applying it. */
  const show = (id: string) => {
    value = id;
    rows.forEach((row, i) => {
      const selected = items[i].id === id;
      row.setAttribute("aria-selected", String(selected));
      if (selected) {
        list.setAttribute("aria-activedescendant", row.id);
        row.scrollIntoView({ block: "nearest" });
      }
    });
  };
  const setGroups = (groups: PickGroup[]) => {
    items = groups.flatMap((g) => g.items);
    rows = [];
    const children: HTMLElement[] = [];
    for (const group of groups) {
      if (group.label) {
        const heading = element("div", { className: "settings-list-heading" }, group.label);
        heading.setAttribute("role", "presentation");
        children.push(heading);
      }
      for (const item of group.items) {
        const row = element("div", { className: "settings-option", id: `${label.replace(/\s+/g, "-")}-${rows.length}` });
        row.setAttribute("role", "option");
        row.dataset.id = item.id;
        render(row, item);
        rows.push(row);
        children.push(row);
      }
    }
    list.replaceChildren(...children);
    show(value);
  };
  const select = (index: number) => {
    const id = items[Math.max(0, Math.min(items.length - 1, index))]?.id;
    if (id === undefined || id === value || locked()) return;
    show(id);
    onSelect();
  };

  list.addEventListener("keydown", (event) => {
    const index = items.findIndex((i) => i.id === value);
    const moves: Record<string, number> = { ArrowUp: index - 1, ArrowDown: index + 1, Home: 0, End: items.length - 1 };
    const next = moves[event.key];
    if (next === undefined) return;
    event.preventDefault();
    select(next);
  });
  list.addEventListener("click", (event) => {
    const row = (event.target as Element).closest<HTMLElement>("[role=option]");
    if (!row) return;
    list.focus();
    select(items.findIndex((i) => i.id === row.dataset.id));
  });

  return { list, show, setGroups, value: () => value };
}

/**
 * A focusable single-select grid of cards, for themes, prompts and tiling. Left/Right move one card, Up/Down one row
 * (as many cards as the grid has columns), Home/End go to the first and last card, all stopping at the ends; clicks
 * select. Each selection applies at once unless `locked`. `render` fills each card.
 */
function cardGrid(
  label: string,
  className: string,
  items: PickItem[],
  onSelect: () => void,
  locked: () => boolean,
  render: (card: HTMLElement, item: PickItem) => void,
) {
  let value = "";
  const grid = element("div", { className: `settings-cards ${className}`, tabIndex: 0 });
  grid.setAttribute("role", "listbox");
  grid.setAttribute("aria-label", label);
  const cards = items.map((item, i) => {
    const card = element("div", { className: "settings-card", id: `${label.replace(/\s+/g, "-")}-card-${i}` });
    card.setAttribute("role", "option");
    card.dataset.id = item.id;
    render(card, item);
    return card;
  });
  grid.append(...cards);

  /** Marks `id` selected, without applying it. */
  const show = (id: string) => {
    value = id;
    cards.forEach((card, i) => {
      const selected = items[i].id === id;
      card.setAttribute("aria-selected", String(selected));
      if (selected) grid.setAttribute("aria-activedescendant", card.id);
    });
  };
  const select = (index: number) => {
    const id = items[index]?.id;
    if (id === undefined || id === value || locked()) return;
    show(id);
    cards[index].scrollIntoView({ block: "nearest" });
    onSelect();
  };
  /** How many cards a row holds, counted from the grid's laid-out column tracks. */
  const columns = () => {
    const tracks = getComputedStyle(grid).gridTemplateColumns.split(" ").filter((t) => t && t !== "none");
    return Math.max(1, tracks.length);
  };

  grid.addEventListener("keydown", (event) => {
    const index = items.findIndex((i) => i.id === value);
    const last = items.length - 1;
    const cols = columns();
    const rowOf = (i: number) => Math.floor(i / cols);
    // Down from a row above a short last row lands on the last card rather than nowhere.
    const down = index + cols <= last ? index + cols : rowOf(index) < rowOf(last) ? last : index;
    const moves: Record<string, number> = {
      ArrowLeft: Math.max(0, index - 1),
      ArrowRight: Math.min(last, index + 1),
      ArrowUp: index - cols >= 0 ? index - cols : index,
      ArrowDown: down,
      Home: 0,
      End: last,
    };
    const next = moves[event.key];
    if (next === undefined) return;
    event.preventDefault();
    select(next);
  });
  grid.addEventListener("click", (event) => {
    const card = (event.target as Element).closest<HTMLElement>("[role=option]");
    if (!card) return;
    grid.focus();
    select(items.findIndex((i) => i.id === card.dataset.id));
  });

  /** The selected card, scrolled into view. */
  const reveal = () => cards[items.findIndex((i) => i.id === value)]?.scrollIntoView({ block: "nearest" });
  return { grid, show, reveal, value: () => value };
}

/** The theme grid: System first, then the dark themes, then the light ones, each card in its terminal colours. */
function themeGrid(onSelect: () => void, locked: () => boolean) {
  const byId = new Map<string, Theme>(THEMES.map((t) => [t.id, t]));
  const light = byId.get("tiili-light")!.tokens;
  const dark = byId.get("tiili-dark")!.tokens;
  const of = (kind: Theme["kind"]) => THEMES.filter((t) => t.kind === kind).map(({ id, name }) => ({ id, name }));
  const items = [...of("system"), ...of("dark"), ...of("light")];
  return cardGrid("Theme", "settings-theme-cards", items, onSelect, locked, (card, item) => {
    const theme = byId.get(item.id)!;
    // System shows the brand light and dark grounds side by side. Its name sits on the light (left) half, so it takes
    // the light theme's text colour; the stripe uses the dark theme's ANSI colours.
    const tokens = theme.kind === "system" ? dark : theme.tokens;
    card.style.setProperty("--card-bg", theme.kind === "system"
      ? `linear-gradient(115deg, ${light["--term-bg"]} 50%, ${dark["--term-bg"]} 50%)`
      : tokens["--term-bg"]!);
    card.style.setProperty("--card-fg", (theme.kind === "system" ? light : tokens)["--term-fg"]!);
    const stripe = element("span", { className: "settings-theme-stripe" },
      ...[1, 2, 3, 4, 5, 6].map((i) => {
        const dot = element("span");
        dot.style.background = tokens[`--ansi-${i}` as "--ansi-1"]!;
        return dot;
      }));
    stripe.setAttribute("aria-hidden", "true");
    card.append(element("span", { className: "settings-card-name" }, item.name), stripe);
    if (item.id === DEFAULT_SETTINGS.theme) card.append(defaultTag());
  });
}

/** Runs of prompt text in the current theme's terminal colours, so they follow theme changes. */
function promptRuns(line: PromptSegment[]): HTMLElement[] {
  return line.map(({ text, ansi }) => {
    const run = element("span", {}, text);
    run.style.color = ansi === "fg" ? "var(--term-fg)" : `var(--ansi-${ansi})`;
    return run;
  });
}

/** A prompt drawn line by line in the current theme's terminal ground and ANSI colours. */
function promptPreview(lines: PromptSegment[][]): HTMLElement {
  const preview = element("span", { className: "settings-prompt-preview" },
    ...lines.map((line) => element("span", {}, ...promptRuns(line))));
  preview.setAttribute("aria-hidden", "true");
  return preview;
}

/** The prompt grid: one row of cards, Default first, each showing what its prompt looks like. */
function promptGrid(onSelect: () => void, locked: () => boolean) {
  const byId = new Map(PROMPT_STYLES.map((style) => [style.id as string, style]));
  const items = PROMPT_STYLES.map(({ id, label }) => ({ id, name: label }));
  return cardGrid("Prompt", "settings-prompt-cards", items, onSelect, locked, (card, item) => {
    const style = byId.get(item.id)!;
    const preview = style.preview.length > 0
      ? promptPreview(style.preview)
      : element("span", { className: "settings-prompt-preview settings-prompt-own" }, "your shell's own");
    card.append(element("span", { className: "settings-card-name" }, item.name), preview);
    if (item.id === DEFAULT_SETTINGS.prompt) card.append(defaultTag());
  });
}

/** The lines a prompt draws before a command: its preview, or a plain `$` for the shell's own. */
function promptLines(id: PromptId): PromptSegment[][] {
  const style = PROMPT_STYLES.find((s) => s.id === id);
  return style && style.preview.length > 0 ? style.preview : [[{ text: "$", ansi: "fg" }]];
}

type TermColour = number | "fg" | "dim";

/** One terminal line from runs of text, each in an ANSI slot, the terminal text colour or its dim colour. */
function termLine(...runs: [string, TermColour, boolean?][]): HTMLElement {
  return element("div", { className: "settings-preview-line" }, ...runs.map(([text, colour, bold]) => {
    const span = element("span", { className: bold ? "settings-preview-bold" : "" }, text);
    span.style.color = colour === "fg" ? "var(--term-fg)" : colour === "dim" ? "var(--term-dim)" : `var(--ansi-${colour})`;
    return span;
  }));
}

/** The prompt with `command` typed after it, its output, then the prompt again, ending in `cursor` when given. */
function terminalRun(prompt: PromptSegment[][], command: string, output: HTMLElement[], cursor?: HTMLElement) {
  const promptWith = (text: string, end?: HTMLElement) => prompt.map((line, i) => {
    const el = element("div", { className: "settings-preview-line" }, ...promptRuns(line));
    if (i === prompt.length - 1) {
      el.append(element("span", {}, ` ${text}`));
      if (end) el.append(end);
    }
    return el;
  });
  return [...promptWith(command), ...output, ...promptWith("", cursor)];
}

/**
 * Builds the settings form: tabs for Style (Theme, Prompt, Terminal), Typography (Font), Panes (Tiling, Panes),
 * Keyboard (Clipboard, and Pane focus on Windows and Linux), Notifications (Attention), General (Shell, App) and Integrations (Coding agents, Remote shells)
 * at the top, a live preview under them on Style and Typography, the selected tab's body, which alone scrolls, and a
 * footer with Reset to defaults, any error, Cancel and Save. Every
 * change applies at once as a preview; only Save writes it, and Cancel and Esc go back to the opening settings. Either
 * one then calls `close`. Integrations are not previewed: Save installs the ticked ones and uninstalls the unticked
 * ones, and stays open on the Integrations tab when one of them fails.
 */
function createSettingsForm(options: SettingsDialogOptions, close: () => void): SettingsForm {
  const session = createSettingsSession(options.initial);
  const changed = () => change(read());
  const locked = () => saving;

  const theme = themeGrid(changed, locked);
  const prompt = promptGrid(changed, locked);
  let osFonts: string[] = [];
  const family = pickList("Font family", changed, locked, (row, item) => {
    row.style.fontFamily = `"${item.name}", monospace`;
    row.append(element("span", {}, item.name));
    if (item.id === DEFAULT_FONT_FAMILY) row.append(defaultTag());
  });
  /** Fills the family list: a Bundled and an Installed group, with `selected` kept even if it is in neither. */
  const renderFamilies = (selected: string) => {
    const listed = (names: string[]) => names.map((name) => ({ id: name, name }));
    const os = osFonts.includes(selected) || BUNDLED_FONTS.includes(selected) ? osFonts : [...osFonts, selected];
    family.setGroups([{ label: "Bundled", items: listed(BUNDLED_FONTS) }, { label: "Installed", items: listed(os) }]);
    family.show(selected);
  };
  const tilingItems = TILING_MODES.map((id) => ({ id, name: TILING_LABELS[id] }));
  // The Grid picture follows the shape of the window the settings belong to, as it is when they open.
  const gridPicture = pictureWindow(options.initial.font);
  const tiling = cardGrid("Layout", "settings-tiling-cards", tilingItems, changed, locked, (card, item) => {
    card.append(tilingIcon(item.id as TilingMode, gridPicture), element("span", { className: "settings-card-name" }, item.name));
    if (item.id === DEFAULT_SETTINGS.tiling.layout) card.append(defaultTag());
  });
  const responsiveOn = element("input", { type: "checkbox", name: "responsiveEnabled" });
  const defaults = DEFAULT_SETTINGS;
  const brightness = rangeInput("backgroundBrightness", "Background brightness", BACKGROUND_BRIGHTNESS,
    defaults.backgroundBrightness);
  const responsiveStrength = rangeInput("responsiveStrength", "Strength", RESPONSIVE_STRENGTH,
    defaults.responsive.strength);
  const size = rangeInput("size", "Size", FONT_RANGES.size, defaults.font.size);
  const weight = rangeInput("weight", "Weight", FONT_RANGES.weight, defaults.font.weight);
  const weightBold = rangeInput("weightBold", "Bold weight", FONT_RANGES.weightBold, defaults.font.weightBold);
  const ligatures = element("input", { type: "checkbox", name: "ligatures" });
  const ligatureExample = element("span", { className: "settings-ligature-example" }, LIGATURE_SAMPLE);
  ligatureExample.setAttribute("aria-hidden", "true");
  const lineHeight = rangeInput("lineHeight", "Line height", FONT_RANGES.lineHeight, defaults.font.lineHeight);
  const letterSpacing = rangeInput("letterSpacing", "Letter spacing", FONT_RANGES.letterSpacing,
    defaults.font.letterSpacing);
  const cursorStyle = segmented("Cursor style",
    CURSOR_STYLES.map((value) => ({ value, label: CURSOR_LABELS[value] })), changed);
  const cursorBlink = element("input", { type: "checkbox", name: "cursorBlink" });
  const inactiveOpacity = rangeInput("inactiveOpacity", "Opacity", INACTIVE_OPACITY, defaults.inactive.opacity);
  const inactiveDesaturate = element("input", { type: "checkbox", name: "inactiveDesaturate" });
  const hoverHighlight = element("input", { type: "checkbox", name: "hoverHighlight" });
  const startupSplash = element("input", { type: "checkbox", name: "startupSplash" });
  const scrollback = numberInput("scrollback", SCROLLBACK_RANGE);
  const restoreScrollback = element("input", { type: "checkbox", name: "restoreScrollback" });
  const ctrlVPaste = element("input", { type: "checkbox", name: "ctrlVPaste" });
  const ctrlCCopy = element("input", { type: "checkbox", name: "ctrlCCopy" });
  const altFocusesPanes = element("input", { type: "checkbox", name: "altFocusesPanes" });
  const shareWithAgents = element("input", { type: "checkbox", name: "shareWithAgents" });
  scrollback.setAttribute("aria-label", "Scrollback lines");
  const zenWidth = rangeInput("zenWidth", "Zen width in columns", ZEN_WIDTH_RANGE, defaults.zen.width);
  const updatesAuto = element("input", { type: "checkbox", name: "updatesAutoCheck" });
  const appIcon = segmented("Dock icon", APP_ICONS.map((value) => ({ value, label: APP_ICON_LABELS[value] })), changed);
  const { place, asks } = APP_ICON_PLACES[options.platform];
  const notify = segmented("Notify", NOTIFY_MODES.map((value) => ({ value, label: NOTIFY_LABELS[value] })), changed);
  const sound = element("input", { type: "checkbox", name: "attentionSound" });
  const previewSound = element("button", { type: "button", className: "settings-copy" }, "Preview");
  previewSound.setAttribute("aria-label", "Preview attention sound");
  previewSound.addEventListener("click", playAttentionSound);
  const badge = element("input", { type: "checkbox", name: "attentionBadge" });
  const bounce = segmented(asks, BOUNCE_MODES.map((value) => ({ value, label: BOUNCE_LABELS[value] })), changed);
  const confirmClose = segmented("Confirm closing",
    CONFIRM_CLOSE.map((value) => ({ value, label: CONFIRM_CLOSE_LABELS[value] })), changed);
  // Errors show in the footer, beside Cancel and Save, wherever the body is scrolled; the raw error is its tooltip.
  const status = element("p", { className: "settings-status" });
  status.setAttribute("role", "status");

  // The Shell menu: System default (saved as ""), the installed shells' paths, and Other…, which shows a field for
  // any other path. A saved path that is not in the list shows as Other… with that path.
  const shellMenu = element("select", { name: "shell" });
  shellMenu.setAttribute("aria-label", "Shell");
  const shellPath = element("input", { type: "text", name: "shellPath", placeholder: SHELL_EXAMPLES[options.platform] });
  shellPath.spellcheck = false;
  shellPath.setAttribute("aria-label", "Shell path");
  const shellError = element("p", { className: "settings-field-error", id: "settings-shell-error", hidden: true });
  shellPath.setAttribute("aria-describedby", shellError.id);
  let installed: InstalledShells = { default: "", shells: [] };
  // Other… stays chosen once picked or typed into, even while its path is empty or names a listed shell.
  let shellOther = false;
  /** Fills the Shell menu and shows `chosen`, the saved path or "" for System default. */
  const renderShells = (chosen: string) => {
    const option = (value: string, label: string) => element("option", { value }, label);
    shellMenu.replaceChildren(
      option("", installed.default ? `System default (${installed.default})` : "System default"),
      ...installed.shells.map((path) => option(path, path)),
      option(OTHER_SHELL, "Other…"));
    const other = shellOther || (chosen !== "" && !installed.shells.includes(chosen));
    shellMenu.value = other ? OTHER_SHELL : chosen;
    shellPath.hidden = !other;
    shellPath.value = other ? chosen : "";
  };
  /** Shows `problem` under the shell path field, or clears it with null. */
  const showShellProblem = (problem: ShellProblem | null) => {
    shellError.textContent = problem ? shellProblemText(problem, options.platform) : "";
    shellError.hidden = problem === null;
    shellPath.setAttribute("aria-invalid", String(problem !== null));
  };
  let shellChecks = 0;
  /**
   * Checks the shell chosen now and shows what is wrong with it under the field; resolves the problem, or null when
   * the shell can start or a later check overtook this one. System default and the listed shells need no check.
   */
  const checkShell = async (): Promise<ShellProblem | null> => {
    const check = ++shellChecks;
    const path = shellMenu.value === OTHER_SHELL ? shellPath.value.trim() : "";
    if (!path || !options.checkShell) {
      showShellProblem(null);
      return null;
    }
    // A check that fails says nothing; the pane falls back to the default as before.
    const problem = await options.checkShell(path).catch(() => null);
    if (check !== shellChecks) return null;
    showShellProblem(problem);
    return problem;
  };
  shellMenu.addEventListener("change", () => {
    shellOther = shellMenu.value === OTHER_SHELL;
    void checkShell();
    if (!shellOther) return;
    shellPath.hidden = false;
    shellPath.focus();
  });
  shellPath.addEventListener("input", () => {
    shellOther = true;
    shellChecks++;
    showShellProblem(null);
  });
  // Checked once the field is left (or Enter), not on every key, so a path half typed is not called wrong.
  shellPath.addEventListener("change", () => void checkShell());

  const reset = element("button", { type: "button", className: "settings-reset" }, "Reset to defaults");
  const confirmReset = element("button", { type: "button", className: "settings-reset" }, "Reset");
  const keepSettings = element("button", { type: "button", className: "settings-reset" }, "Keep");
  const confirmLabel = element("span", { id: "settings-confirm-label" }, "Reset all settings?");
  const confirm = element("div", { className: "settings-confirm", hidden: true },
    confirmLabel, confirmReset, keepSettings);
  confirm.setAttribute("role", "group");
  confirm.setAttribute("aria-labelledby", confirmLabel.id);
  const cancel = element("button", { type: "button", className: "settings-cancel" }, "Cancel");
  const save = element("button", { type: "button", className: "settings-save" }, "Save");

  // The live preview: an active pane that ran git log and an inactive one running the dev server.
  const preview = element("div", { className: "settings-preview" });
  preview.setAttribute("aria-hidden", "true");
  const renderPreview = (settings: Settings) => {
    const { font, cursor, inactive } = settings;
    preview.style.fontFamily = fontFamilyList(font.family);
    preview.style.fontSize = `${Math.min(font.size, PREVIEW_MAX_SIZE)}px`;
    preview.style.fontWeight = String(font.weight);
    preview.style.setProperty("--preview-bold", String(font.weightBold));
    preview.style.lineHeight = String(font.lineHeight);
    preview.style.letterSpacing = `${font.letterSpacing}px`;
    preview.style.fontVariantLigatures = font.ligatures ? "normal" : "none";
    ligatureExample.style.fontFamily = preview.style.fontFamily;
    ligatureExample.style.fontVariantLigatures = preview.style.fontVariantLigatures;
    const lines = promptLines(settings.prompt);
    const caret = element("span", { className: "settings-preview-cursor" });
    caret.dataset.style = cursor.style;
    caret.classList.toggle("settings-preview-blink", cursor.blink);
    const active = element("div", { className: "settings-preview-pane settings-preview-active" },
      ...terminalRun(lines, "git log --oneline -2", [
        termLine(["3f9c2a1", 3], [" (", "fg"], ["HEAD -> main", 6, true], [") ", "fg"], ["Tile panes as bricks", "fg"]),
        termLine(["a7d04e8", 3], [" Map keys => escape codes", "fg"]),
      ], caret));
    const idle = element("div", { className: "settings-preview-pane" },
      ...terminalRun(lines, "npm run dev", [
        termLine(["> tiili@", "dim"], [APP_VERSION, "dim"], [" dev", "dim"]),
        termLine(["  VITE ", 2, true], ["ready in ", "fg"], ["312 ms", "fg", true]),
        termLine(["  ➜  Local: ", "fg"], ["http://localhost:1420/", 4]),
      ]));
    idle.style.opacity = String(inactive.opacity);
    idle.style.filter = inactive.desaturate ? "grayscale(1)" : "none";
    preview.replaceChildren(active, idle);
  };

  const styleFields = [
    section("Theme", undefined, theme.grid,
      row("Background", element("span", { className: "settings-row-sub" }, "Brightness"), brightness.control,
        infoButton("Background brightness",
          "Darkens or brightens the theme's background in every pane: a dark theme down to pure black, a light " +
          "theme up to pure white. 0 keeps the theme's own. Right-click a slider's handle to put it back to its " +
          "default."))),
    section("Prompt",
      "Applies to open panes and new ones in zsh, bash, fish and PowerShell. Default keeps the prompt your own " +
      "shell config sets up (such as powerlevel10k or starship); the others show in its place.",
      prompt.grid),
    section("Terminal", undefined,
      row("Cursor", cursorStyle.el, check(cursorBlink, "Blink")),
      row("Inactive panes", element("span", { className: "settings-row-sub" }, "Opacity"), inactiveOpacity.control,
        check(inactiveDesaturate, "Desaturate")),
      ...(options.showAppIcon ? [row("Dock icon", appIcon.el)] : [])),
  ];

  const familyColumn = element("div", { className: "settings-font-family" }, family.list);
  const fontFields = section("Font", undefined,
    element("div", { className: "settings-font" },
      familyColumn,
      element("div", { className: "settings-font-rows" },
        row("Size (px)", size.control),
        row("Weight", weight.control),
        row("Bold weight", weightBold.control),
        row("Line height", lineHeight.control),
        row("Letter spacing (px)", letterSpacing.control),
        row("Ligatures", check(ligatures, "Use ligatures"), ligatureExample))));

  const checkNow = element("button", { type: "button", className: "settings-check-updates" }, "Check now");
  const checkResult = element("span", { className: "settings-update-result" });
  checkResult.setAttribute("role", "status");
  checkNow.addEventListener("click", () => {
    const run = options.checkForUpdates;
    if (!run) return;
    checkNow.disabled = true;
    checkResult.textContent = "Checking…";
    run()
      .then((found) => {
        checkResult.textContent = found ? "" : "tiili is up to date.";
      })
      .catch(() => {
        checkResult.textContent = "Couldn't check for updates.";
      })
      .finally(() => {
        checkNow.disabled = false;
      });
  });

  const copyFailed = (error: unknown) => showError(clipboardFailureMessage("copy", error), error);
  // Nothing here is saved: the snippet is only shown and copied.
  const snippet = element("pre", { className: "settings-snippet", tabIndex: 0 });
  const shell = segmented<RemoteShell>("Shell",
    REMOTE_SNIPPETS.map(({ shell: value }) => ({ value, label: value })), () => showSnippet());
  const showSnippet = () => {
    snippet.textContent = REMOTE_SNIPPETS.find((s) => s.shell === shell.value())?.text ?? "";
  };
  const copy = element("button", { type: "button", className: "settings-copy" }, "Copy");
  copy.setAttribute("aria-label", "Copy the snippet");
  copy.addEventListener("click", () => void options.copy(snippet.textContent ?? "").catch(copyFailed));

  const copyAgents = element("button", { type: "button", className: "settings-copy" }, "Copy");
  copyAgents.setAttribute("aria-label", "Copy the Claude Code setting");
  copyAgents.addEventListener("click", () => void options.copy(CLAUDE_CODE_SETTING).catch(copyFailed));

  const paneFields = [
    section("Layout", "How panes are arranged as you open and close them.", tiling.grid),
    section("Panes", undefined,
      row("Responsive text", check(responsiveOn, "Shrink text in small panes"),
        element("span", { className: "settings-row-sub" }, "Strength"), responsiveStrength.control,
        infoButton("Responsive text",
          `Font size, line height and (slightly) letter spacing shrink as a pane gets smaller than the window, down ` +
          `to ${MIN_RESPONSIVE_SIZE} px and a line height of ${MIN_RESPONSIVE_LINE_HEIGHT}. Higher strength shrinks ` +
          "faster.")),
      row("Hover", check(hoverHighlight, "Highlight the pane under the mouse")),
      row("Confirm closing", confirmClose.el,
        infoButton("Confirm closing",
          "Before closing a pane, tab or window, or quitting tiili, ask first: when a program other than the shell " +
          "is running in it (a build, a server or a coding agent) or a tab holds more than one pane, always, or " +
          "never. \"Don't ask again\" in that question sets this to Never.")),
      row("Scrollback lines", scrollback),
      row("Zen width", zenWidth.control, element("span", { className: "settings-row-sub" }, "columns"),
        infoButton("Zen width",
          `Zen mode (${options.platform === "macos" ? "⇧⌘↩" : "Ctrl+Shift+Enter"}) shows the focused pane alone, ` +
          "centred at this width and at most 90% of the window. Dragging its side edges sets it too."))),
  ];

  // macOS copies and pastes with ⌘C and ⌘V, so Ctrl+C and Ctrl+V always reach the program and there is no choice.
  const keyboardFields = [
    section("Clipboard", undefined,
      ...(options.platform === "macos" ? [
        row("Copy and paste", element("span", { className: "settings-row-note" },
          "⌘C copies and ⌘V pastes. Ctrl+C and Ctrl+V always go to the program in the pane.")),
      ] : [
        row("Paste", check(ctrlVPaste, "Ctrl+V pastes"),
          infoButton("Paste",
            "Ctrl+Shift+V always pastes. With this on, plain Ctrl+V pastes too; off, Ctrl+V goes to the program in " +
            "the pane, as quoted-insert in the shell or visual block in Vim. On by default on Windows, off on Linux.")),
        row("Copy", check(ctrlCCopy, "Ctrl+C copies a selection"),
          infoButton("Copy",
            "Ctrl+Shift+C always copies. With this on, plain Ctrl+C copies too while text is selected, and clears the " +
            "selection; with nothing selected it interrupts as usual. Off, Ctrl+C always interrupts. On by default " +
            "on Windows, off on Linux.")),
      ])),
    // macOS focuses panes with ⌘ keys, which programs in the pane never get, so there is no choice.
    ...(options.platform === "macos" ? [] : [
      section("Pane focus", undefined,
        row("Alt keys", check(altFocusesPanes, "Alt+1–9 and Alt+arrows focus panes"),
          infoButton("Alt keys",
            "With this on, Alt+1 to Alt+9 focus pane 1 to 9 and Alt+arrows the pane on that side. Off, they go to " +
            "the program in the pane, as the digit argument in the shell or window switching in irssi and WeeChat. " +
            "Ctrl+Shift+] and Ctrl+Shift+[ focus the next and previous pane either way.")),
      ),
    ]),
  ];

  const notificationFields = [
    section("Attention",
      "A pane whose program rings the bell or sends a notification gets a brick on its title until you look at it. " +
      `${options.platform === "macos" ? "⌘J" : "Ctrl+Shift+J"} goes to the oldest one.`,
      row("Notify", notify.el,
        infoButton("Notify",
          "A desktop notification while no tiili window is in front: for messages only, or for bells too." +
          (options.platform === "windows" ? " Windows shows them only in installed builds of tiili." : ""))),
      row("Sound", check(sound, "Play a sound"), previewSound,
        infoButton("Sound", "Plays once when a pane you aren't looking at sends an attention message. Bells are silent.")),
      row(place, check(badge, "Badge the app icon"), element("span", { className: "settings-row-sub" }, asks),
        bounce.el),
      row("Claude Code", element("span", {}, "Add one line to its settings so tiili hears when it waits"), copyAgents,
        infoButton("Claude Code",
          `Add ${CLAUDE_CODE_SETTING} to Claude Code's global config so it tells tiili when it is waiting for you.`))),
  ];

  const generalFields = [
    section("Shell", "Applies to new panes.", row("Shell", shellMenu, shellPath), shellError),
    section("App", undefined,
      row("Startup", check(startupSplash, "Play the tiili splash when tiili opens"),
        infoButton("Startup", "Any key or click skips it.")),
      row("Updates", check(updatesAuto, "Check automatically"),
        ...(options.checkForUpdates ? [checkNow, checkResult] : []),
        infoButton("Updates",
          "Once a day, when tiili opens, it asks GitHub for the latest version: one anonymous request.")),
      row("Reopen", check(restoreScrollback, "Restore scrollback and commands"),
        infoButton("Reopen",
          "tiili always reopens its windows, panes and folders. With this on, each pane also gets back its " +
          "scrollback and a line naming the command that was running. Agents with a recorded resume command " +
          "also offer it in shell history. Other command reminders are display only. Off, none is kept on disk."))),
  ];

  const remoteFields = section("Remote shells",
    "Add the snippet for your shell to a remote machine's shell startup file, and a pane that connects there " +
    "shows that machine's folder and repository. tmux and screen on the remote machine hide it. A snippet " +
    "added before tiili grouped git worktrees under their repository needs replacing with this one.",
    element("div", { className: "settings-snippet-head" }, shell.el, copy),
    snippet);

  // Nothing is installed or uninstalled until Save; the boxes only record what to change.
  const integrationNote = element("p", { className: "settings-status" });
  integrationNote.setAttribute("role", "status");
  const integrationList = element("div", { className: "settings-integrations" });
  let integrationRows: IntegrationStatus[] = [];
  /** The boxes the user changed since the rows were read, by id. */
  const ticked = new Map<string, boolean>();
  /** The last Save's failures, by id, shown on their rows. */
  let outcomes = new Map<string, IntegrationOutcome>();
  const renderIntegrations = () => {
    integrationList.replaceChildren(...integrationRows.map((row) => {
      const view = integrationRowView(row, ticked.get(row.id), outcomes.get(row.id));
      const box = element("input", { type: "checkbox", checked: view.checked, disabled: view.disabled });
      box.addEventListener("change", () => ticked.set(row.id, box.checked));
      const id = `settings-integration-${row.id}`;
      const lines = [
        element("p", { className: "settings-integration-about", id: `${id}-about` }, row.description),
        element("p", { className: "settings-integration-where" }, "Installs in ", element("code", {}, row.location)),
      ];
      if (view.reason) {
        lines.push(element("p", { className: "settings-integration-reason", id: `${id}-reason` }, view.reason));
      }
      if (view.error) {
        const error = element("p", { className: "settings-integration-error", id: `${id}-error` }, view.error);
        error.setAttribute("role", "alert");
        lines.push(error);
      }
      if (view.fix) {
        lines.push(element("p", { className: "settings-integration-fix", id: `${id}-fix` }, ...withCode(view.fix)));
      }
      box.setAttribute("aria-describedby", lines.map((line) => line.id).filter(Boolean).join(" "));
      return element("div", { className: "settings-integration" }, check(box, row.name), ...lines);
    }));
  };
  let integrationLoads = 0;
  /** Reads the rows from disk and PATH again, dropping the user's ticks, and shows `failures` on their rows. */
  const loadIntegrations = async (failures: Map<string, IntegrationOutcome>) => {
    const load = ++integrationLoads;
    integrationNote.removeAttribute("title");
    ticked.clear();
    outcomes = failures;
    integrationRows = [];
    renderIntegrations();
    if (!options.integrations) {
      integrationNote.textContent = "Integrations can be turned on and off in the tiili app, not on the dev server.";
      return;
    }
    integrationNote.textContent = "Checking what is installed…";
    try {
      const rows = await options.integrations.status();
      if (load !== integrationLoads) return;
      integrationRows = rows;
      integrationNote.textContent = "";
    } catch (error) {
      if (load !== integrationLoads) return;
      console.error(error);
      integrationNote.textContent = "Couldn't check which integrations are installed. Close Settings and open them " +
        "again to retry.";
      integrationNote.title = String(error);
    }
    renderIntegrations();
  };
  const experimental = element("p", { className: "settings-experimental" },
    "Experimental: these hook into each agent's own configuration, so a new version of an agent may change how " +
    "they work. Untick one to remove it.");
  const integrationFields = section("Coding agents",
    "tiili installs one only when you tick it and save, and removes it when you untick it and save. A new version " +
    "of tiili updates the ones that are installed.",
    experimental, integrationNote, integrationList);
  integrationFields.querySelector("legend > span")?.after(
    element("span", { className: "settings-tag settings-tag-inline" }, "EXPERIMENTAL"));

  const sharingFields = section("Sharing", undefined,
    row("Agents", check(shareWithAgents, "Share every pane with agents"),
      infoButton("Agents",
        "With this on, every pane is shared with agents as it opens, including the panes tiili reopens when it " +
        "starts, so tiili read and tiili send from any pane, and agents outside tiili, can read it and type into " +
        "it. Ticking it shares the open panes, unticking it stops sharing them. A pane's menu still shares or " +
        "stops sharing it alone.")));

  const fieldsOf: Record<SettingsTab, HTMLFieldSetElement[]> = {
    Style: styleFields,
    Typography: [fontFields],
    Panes: paneFields,
    Keyboard: keyboardFields,
    Notifications: notificationFields,
    General: generalFields,
    Integrations: [sharingFields, integrationFields, remoteFields],
  };
  const allFields = SETTINGS_TABS.flatMap((name) => fieldsOf[name]);
  const panels = SETTINGS_TABS.map((name) => element("div",
    { className: "settings-panel", id: `settings-panel-${name.toLowerCase()}` }, ...fieldsOf[name]));
  const panelOf = (name: SettingsTab) => panels[SETTINGS_TABS.indexOf(name)];
  /** The tabs that show the live preview: the looks it draws are set there. */
  const previewed = [panelOf("Style"), panelOf("Typography")];
  const tabs = SETTINGS_TABS.map((name, i) => {
    const tab = element("button", { type: "button", className: "settings-tab", id: `settings-tab-${i}` }, name);
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-controls", panels[i].id);
    return tab;
  });
  const tabList = element("div", { className: "settings-tabs" }, ...tabs);
  tabList.setAttribute("role", "tablist");
  panels.forEach((panel, i) => {
    panel.setAttribute("role", "tabpanel");
    panel.setAttribute("aria-labelledby", tabs[i].id);
  });
  const body = element("div", { className: "settings-body" }, ...panels);
  /**
   * Shows tab `index` and its panel, with the preview on Style and Typography only; `focus` moves the keyboard to the
   * tab.
   */
  const showTab = (index: number, focus = false) => {
    tabs.forEach((tab, i) => {
      tab.setAttribute("aria-selected", String(i === index));
      tab.tabIndex = i === index ? 0 : -1;
      panels[i].hidden = i !== index;
    });
    preview.hidden = !previewed.includes(panels[index]);
    body.scrollTop = 0;
    if (focus) tabs[index].focus();
  };
  // Left and Right move between the tabs, wrapping round at either end.
  tabs.forEach((tab, i) => {
    tab.addEventListener("click", () => showTab(i));
    tab.addEventListener("keydown", (event) => {
      const next = event.key === "ArrowRight" ? i + 1 : event.key === "ArrowLeft" ? i - 1 : undefined;
      if (next === undefined) return;
      event.preventDefault();
      showTab((next + tabs.length) % tabs.length, true);
    });
  });
  showTab(0);

  const form = element("form", { method: "dialog", className: "settings-form" },
    tabList,
    preview,
    body,
    element("footer", { className: "settings-footer" },
      element("span", { className: "settings-version" }, `tiili ${settingsVersionLabel(VERSION_LABEL, APP_PR)}`),
      reset, confirm, status, element("div", { className: "settings-actions" }, cancel, save)),
  );
  const show = (settings: Settings) => {
    theme.show(settings.theme);
    brightness.input.value = String(settings.backgroundBrightness);
    brightness.sync();
    prompt.show(settings.prompt);
    renderFamilies(settings.font.family);
    size.input.value = String(settings.font.size);
    size.sync();
    weight.input.value = String(settings.font.weight);
    weightBold.input.value = String(settings.font.weightBold);
    weight.sync();
    weightBold.sync();
    ligatures.checked = settings.font.ligatures;
    lineHeight.input.value = String(settings.font.lineHeight);
    letterSpacing.input.value = String(settings.font.letterSpacing);
    lineHeight.sync();
    letterSpacing.sync();
    cursorStyle.set(settings.cursor.style);
    cursorBlink.checked = settings.cursor.blink;
    inactiveOpacity.input.value = String(settings.inactive.opacity);
    inactiveOpacity.sync();
    inactiveDesaturate.checked = settings.inactive.desaturate;
    hoverHighlight.checked = settings.behaviour.hoverHighlight;
    startupSplash.checked = settings.behaviour.startupSplash;
    scrollback.value = String(settings.behaviour.scrollback);
    restoreScrollback.checked = settings.behaviour.restoreScrollback;
    ctrlVPaste.checked = ctrlVPastes(settings.behaviour.ctrlVPaste, options.platform);
    ctrlCCopy.checked = ctrlCCopies(settings.behaviour.ctrlCCopy, options.platform);
    confirmClose.set(settings.behaviour.confirmClose);
    altFocusesPanes.checked = settings.behaviour.altFocusesPanes;
    shareWithAgents.checked = settings.behaviour.shareWithAgents;
    zenWidth.input.value = String(settings.zen.width);
    zenWidth.sync();
    updatesAuto.checked = settings.updates.autoCheck;
    appIcon.set(settings.appIcon);
    notify.set(settings.attention.notify);
    sound.checked = settings.attention.sound;
    badge.checked = settings.attention.badge;
    bounce.set(settings.attention.bounce);
    tiling.show(settings.tiling.layout);
    responsiveOn.checked = settings.responsive.enabled;
    responsiveStrength.input.value = String(settings.responsive.strength);
    responsiveStrength.input.disabled = !settings.responsive.enabled;
    responsiveStrength.sync();
    renderShells(settings.shell);
    renderPreview(settings);
  };

  const read = (): Settings => normalize({
    theme: theme.value(),
    backgroundBrightness: brightness.input.valueAsNumber,
    font: {
      family: family.value(),
      size: size.input.valueAsNumber,
      weight: weight.input.valueAsNumber,
      weightBold: weightBold.input.valueAsNumber,
      ligatures: ligatures.checked,
      lineHeight: lineHeight.input.valueAsNumber,
      letterSpacing: letterSpacing.input.valueAsNumber,
    },
    cursor: { style: cursorStyle.value(), blink: cursorBlink.checked },
    tiling: { layout: tiling.value() },
    responsive: { enabled: responsiveOn.checked, strength: responsiveStrength.input.valueAsNumber },
    behaviour: {
      hoverHighlight: hoverHighlight.checked,
      startupSplash: startupSplash.checked,
      scrollback: scrollback.valueAsNumber,
      restoreScrollback: restoreScrollback.checked,
      ctrlVPaste: ctrlVPasteFor(ctrlVPaste.checked, options.platform),
      ctrlCCopy: ctrlCCopyFor(ctrlCCopy.checked, options.platform),
      confirmClose: confirmClose.value(),
      // On macOS the checkbox is not shown and keeps the saved value.
      altFocusesPanes: altFocusesPanes.checked,
      shareWithAgents: shareWithAgents.checked,
    },
    zen: { width: zenWidth.input.valueAsNumber },
    inactive: { opacity: inactiveOpacity.input.valueAsNumber, desaturate: inactiveDesaturate.checked },
    appIcon: appIcon.value(),
    prompt: prompt.value(),
    updates: { autoCheck: updatesAuto.checked },
    attention: { notify: notify.value(), sound: sound.checked, badge: badge.checked, bounce: bounce.value() },
    shell: shellMenu.value === OTHER_SHELL ? shellPath.value : shellMenu.value,
  });

  /** Shows `what` went wrong in the footer, in plain words, with the error itself as its tooltip and in the console. */
  const report = (what: string) => (error: unknown) => {
    console.error(error);
    status.textContent = what;
    status.title = String(error);
  };
  const clearStatus = () => {
    status.textContent = "";
    status.removeAttribute("title");
  };

  /** Applies `settings` live and redraws the preview from them. */
  const apply = (settings: Settings) => {
    renderPreview(settings);
    return Promise.resolve(options.apply(settings)).catch(report("Couldn't show these settings in the window."));
  };

  const change = (next: Settings) => {
    if (session.edit(next)) void apply(next);
  };

  /** Reset to defaults first asks in the footer; `focus` gives focus back to the button once answered. */
  const ask = (on: boolean, focus = false) => {
    reset.hidden = on;
    confirm.hidden = !on;
    if (on) keepSettings.focus();
    else if (focus) reset.focus();
  };

  let saving = false;
  /** While saving, nothing can be edited, so what is written is what stays applied. */
  const lock = (on: boolean) => {
    saving = on;
    // A disabled section disables its checkboxes, sliders, segment buttons, Copy and Check now.
    for (const fields of allFields) fields.disabled = on;
    for (const control of [cursorStyle, appIcon, notify, bounce, shell]) control.setDisabled(on);
    if (on) ask(false);
    reset.disabled = save.disabled = cancel.disabled = on;
    confirmReset.disabled = keepSettings.disabled = on;
    for (const list of [theme.grid, prompt.grid, family.list, tiling.grid]) {
      list.setAttribute("aria-disabled", String(on));
    }
  };

  /** The integration changes Save would make. */
  const integrationsChanged = () => integrationChanges(integrationRows, ticked).length > 0;

  /**
   * Makes the integration changes the boxes ask for; true when all of them worked, and the rows then say they are
   * installed as ticked. Otherwise shows the Integrations tab with each failed row's error and fix, and the rows as
   * they now are on disk.
   */
  const applyIntegrations = async () => {
    const changes = integrationChanges(integrationRows, ticked);
    if (!options.integrations || changes.length === 0) return true;
    let failures = new Map<string, IntegrationOutcome>();
    let failed: boolean;
    try {
      const made = await options.integrations.apply(changes);
      failures = new Map(made.filter((outcome) => !outcome.ok).map((outcome) => [outcome.id, outcome]));
      failed = failures.size > 0;
    } catch (error) {
      report("Couldn't change the integrations.")(error);
      failed = true;
    }
    if (!failed) {
      // The boxes are now what is installed: closing must not find them changed and ask to save them again.
      integrationRows = withChanges(integrationRows, changes);
      ticked.clear();
      renderIntegrations();
      return true;
    }
    showTab(SETTINGS_TABS.indexOf("Integrations"));
    await loadIntegrations(failures);
    return false;
  };

  /** Back to the settings from when the form opened, unsaved; false while saving, when nothing changes. */
  const discard = async () => {
    if (saving) return false;
    ask(false);
    ticked.clear();
    renderIntegrations();
    const draft = session.draft;
    const saved = session.cancel();
    if (!same(draft, saved)) await apply(saved);
    return true;
  };

  /** Cancel and Esc: back to the opening settings, then close. */
  const revert = async () => {
    if (await discard()) close();
  };

  /**
   * Save: write the previewed settings, make the integration changes and close; on failure stay open with the error,
   * on the Integrations tab when an integration failed, and on General with the shell path's problem when the path
   * typed there cannot start a pane.
   */
  const commit = async () => {
    if (saving) return;
    // A scrollback still being typed when Save is clicked is saved too.
    changed();
    lock(true);
    const written = session.draft;
    const turnedOff = turnsOffRestore(session.saved, written);
    try {
      if (shellBlocksSave(session.saved.shell, written.shell, await checkShell())) {
        lock(false);
        showTab(SETTINGS_TABS.indexOf("General"));
        status.textContent = "Fix the shell path, or choose another shell, before saving.";
        status.removeAttribute("title");
        shellPath.focus();
        return;
      }
      await options.save(written);
      session.commit(written);
      if (turnedOff) await options.clearRestored?.().catch(() => {});
      clearStatus();
      if (await applyIntegrations()) close();
    } catch (error) {
      report("Couldn't save the settings. Try again, or press Cancel to leave them as they were.")(error);
    } finally {
      lock(false);
    }
  };

  let asking = false;
  /**
   * Esc and the OS close control: asks first when something is unsaved. Resolves true once back to the opening
   * settings, ready to close; false when the settings stay open or Save closed them itself.
   */
  const settle = async () => {
    if (saving || asking) return false;
    // A scrollback still being typed counts, as it does for Save.
    changed();
    if (!dirty(session) && !integrationsChanged()) return discard();
    asking = true;
    let choice: UnsavedChoice;
    try {
      choice = await options.confirmUnsaved();
    } catch (error) {
      report("Couldn't ask about the unsaved changes. Press Save or Cancel instead.")(error);
      return false;
    } finally {
      asking = false;
    }
    if (choice === "discard") return discard();
    if (choice === "save") await commit();
    return false;
  };

  const requestClose = async () => {
    if (await settle()) close();
  };

  // Apply while the user types, except a scrollback being typed; once a field is left, apply it all and show the
  // value that was actually applied.
  form.addEventListener("input", () => change(whileTyping(read(), session.draft)));
  form.addEventListener("change", () => {
    changed();
    show(session.draft);
  });
  // Submitting the form would close the dialogue without deciding; only Save and Cancel close it.
  form.addEventListener("submit", (event) => event.preventDefault());
  reset.addEventListener("click", () => ask(true));
  confirmReset.addEventListener("click", () => {
    shellOther = false;
    change(DEFAULT_SETTINGS);
    show(session.draft);
    void checkShell();
    ask(false, true);
  });
  keepSettings.addEventListener("click", () => ask(false, true));
  // Esc while asking cancels the question, not the dialogue, wherever focus is: caught on the way down, a
  // prevented keydown keeps the dialogue's cancel from firing, and the page's Esc handler skips it.
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || confirm.hidden || !form.isConnected) return;
    // A closed dialogue stays in the document; Esc then belongs to the terminal.
    if (!(form.closest("dialog")?.open ?? true)) return;
    event.preventDefault();
    event.stopPropagation();
    ask(false, true);
  }, true);
  save.addEventListener("click", () => void commit());
  cancel.addEventListener("click", () => void revert());

  return {
    form,
    reset() {
      clearStatus();
      checkResult.textContent = "";
      shell.set("bash");
      showSnippet();
      ask(false);
      showTab(0);
      void loadIntegrations(new Map());
      // The installed fonts are listed in the background; the list refills when they are known.
      void installedMonospaceFonts().then((names) => {
        osFonts = names;
        if (form.isConnected) renderFamilies(family.value());
      });
      shellOther = false;
      // So are the installed shells; the menu refills, keeping what is chosen, when they are known.
      void options.installedShells?.().then((found) => {
        installed = found;
        if (form.isConnected) renderShells(session.draft.shell);
      }).catch(() => {});
      // Shown once on screen, so the selected theme card can scroll into view.
      show(session.saved);
      // A saved path that no longer starts a shell says so at once.
      void checkShell();
      theme.grid.focus();
      theme.reveal();
    },
    adopt(settings) {
      // Edits stay on top of what was saved elsewhere, in the form and in the preview; the rest follows it.
      const before = session.draft;
      const draft = session.adopt(settings);
      if (!same(before, draft) || !same(draft, settings)) void apply(draft);
      if (!form.isConnected) return;
      // A scrollback being typed is not in the draft yet; showing the draft must not wipe it.
      const typing = document.activeElement === scrollback ? scrollback.value : undefined;
      show(draft);
      if (typing !== undefined) scrollback.value = typing;
    },
    revert,
    requestClose,
    settle,
  };
}

/**
 * Builds the settings dialogue into `document.body`, drawn inside the window: where the backend cannot open a
 * settings window of its own (the dev server). Esc goes back to the opening settings like Cancel, asking first when
 * something is unsaved.
 */
export function createSettingsDialog(options: SettingsDialogOptions): SettingsDialog {
  const settings = createSettingsForm(options, () => dialog.close());
  const dialog = element("dialog", { className: "settings settings-dialog" }, settings.form);
  dialog.setAttribute("aria-label", "Settings");
  document.body.append(dialog);
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    void settings.requestClose();
  });
  dialog.addEventListener("close", () => options.onClose());
  return {
    open() {
      if (dialog.open) return;
      dialog.showModal();
      settings.reset();
    },
    adopt: (next) => settings.adopt(next),
  };
}

/**
 * Builds the settings form as the whole of `parent`, the page of a settings window: the window's own title bar
 * moves and closes it. Esc goes back to the opening settings like Cancel, asking first when something is unsaved.
 */
export function mountSettingsPage(parent: HTMLElement, options: SettingsDialogOptions): SettingsPage {
  const settings = createSettingsForm(options, () => options.onClose());
  const page = element("main", { className: "settings settings-page" }, settings.form);
  page.setAttribute("aria-label", "Settings");
  parent.replaceChildren(page);
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    event.preventDefault();
    void settings.requestClose();
  });
  settings.reset();
  return { adopt: (next) => settings.adopt(next), requestClose: () => settings.settle() };
}
