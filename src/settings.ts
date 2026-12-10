import { TILING_MODES, type TilingMode } from "./layout";
import { RESPONSIVE_STRENGTH, type ResponsiveSettings } from "./responsive";
import type { Platform } from "./keymap";

/** Every theme a user can choose; `system` follows the OS between tiili Light and tiili Dark. */
export const THEME_IDS = [
  "system",
  "tiili-light",
  "tiili-dark",
  "savi",
  "muratti",
  "koski",
  "laasti",
  "solarized-light",
  "solarized-dark",
  "gruvbox-dark",
  "nord",
  "dracula",
] as const;

export type ThemeId = (typeof THEME_IDS)[number];

export interface FontSettings {
  /** An installed font's name; Geist Mono stands in when it is missing. */
  family: string;
  /** Pixels, 8–32. */
  size: number;
  /** 100–900 in steps of 10. */
  weight: number;
  /** 100–900 in steps of 10. */
  weightBold: number;
  ligatures: boolean;
  /** 1.0–2.0. */
  lineHeight: number;
  /** Pixels, -2–5. */
  letterSpacing: number;
}

/** The cursor's shape: the brick block, an underline or a bar. */
export const CURSOR_STYLES = ["block", "underline", "bar"] as const;
export type CursorStyle = (typeof CURSOR_STYLES)[number];

export interface CursorSettings {
  style: CursorStyle;
  blink: boolean;
}

export interface TilingSettings {
  /** How panes are arranged: see `TILING_MODES`. */
  layout: TilingMode;
}

export interface BehaviourSettings {
  /** The pane under the pointer shows at full strength with a faint accent line. */
  hoverHighlight: boolean;
  /** The brick-laying tiili splash plays when tiili opens. */
  startupSplash: boolean;
  /** Lines of history each terminal keeps; applies live to open panes. */
  scrollback: number;
  /**
   * Panes reopen with their scrollback and the command that was running; off, neither is written to disk and any
   * already saved is deleted.
   */
  restoreScrollback: boolean;
  /**
   * Whether plain Ctrl+V pastes on Windows and Linux instead of reaching the shell: `auto` follows the platform (on
   * for Windows, off for Linux). macOS pastes with ⌘V and leaves Ctrl+V to the shell either way.
   */
  ctrlVPaste: CtrlVPaste;
  /**
   * Whether plain Ctrl+C copies on Windows and Linux while the pane has a selection, then clears it; without a
   * selection Ctrl+C stays an interrupt. `auto` follows the platform (on for Windows, off for Linux). macOS copies
   * with ⌘C and leaves Ctrl+C to the shell either way.
   */
  ctrlCCopy: CtrlCCopy;
  /**
   * Whether closing a pane, tab or window, or quitting, asks first: `busy` when a program other than the shell runs
   * in one of its panes (or a tab holds more than one pane), `always`, or `never`.
   */
  confirmClose: ConfirmClose;
  /**
   * Whether Alt+1–Alt+9 and Alt+arrows focus panes on Windows and Linux; off, they reach the program in the pane, as
   * readline's digit argument or irssi's and WeeChat's window keys. macOS focuses with ⌘1–⌘9 and ⌥⌘+arrow either way.
   */
  altFocusesPanes: boolean;
  /**
   * Every pane is shared with agents as it starts, so `tiili read` and `tiili send` from any pane reach it; turning
   * this on or off shares or stops sharing the open panes too. Off, the user shares panes one by one.
   */
  shareWithAgents: boolean;
}

/** When closing asks first: see {@link BehaviourSettings.confirmClose}. */
export const CONFIRM_CLOSE = ["busy", "always", "never"] as const;
export type ConfirmClose = (typeof CONFIRM_CLOSE)[number];

export const CTRL_V_PASTE = ["auto", "on", "off"] as const;
export type CtrlVPaste = (typeof CTRL_V_PASTE)[number];

/** Whether plain Ctrl+V pastes on `platform` with the `ctrlVPaste` setting. */
export function ctrlVPastes(setting: CtrlVPaste, platform: Platform): boolean {
  if (platform === "macos") return false;
  return setting === "auto" ? platform === "windows" : setting === "on";
}

/** The `ctrlVPaste` setting that gives `pastes` on `platform`: `auto` where that is the platform's default. */
export function ctrlVPasteFor(pastes: boolean, platform: Platform): CtrlVPaste {
  if (pastes === ctrlVPastes("auto", platform)) return "auto";
  return pastes ? "on" : "off";
}

/** Saved like `ctrlVPaste`: auto, on or off. */
export const CTRL_C_COPY = CTRL_V_PASTE;
export type CtrlCCopy = CtrlVPaste;

/** Whether plain Ctrl+C copies a selection on `platform` with the `ctrlCCopy` setting; the same defaults as Ctrl+V. */
export function ctrlCCopies(setting: CtrlCCopy, platform: Platform): boolean {
  return ctrlVPastes(setting, platform);
}

/** The `ctrlCCopy` setting that gives `copies` on `platform`: `auto` where that is the platform's default. */
export function ctrlCCopyFor(copies: boolean, platform: Platform): CtrlCCopy {
  return ctrlVPasteFor(copies, platform);
}

export interface ZenSettings {
  /** Columns of the Zen pane's font, 80–400; capped at 90% of the window's pane area when shown. */
  width: number;
}

/** Allowed range of the Zen width in columns. */
export const ZEN_WIDTH_RANGE = { min: 80, max: 400, step: 1 } as const;

export interface InactiveSettings {
  /** Opacity of a pane's content (title chip and text) while it has no focus, 0.3–1. */
  opacity: number;
  /** Inactive content loses most of its colour. */
  desaturate: boolean;
}

export interface UpdateSettings {
  /** tiili checks GitHub for a new version at most once a day when it starts. */
  autoCheck: boolean;
}

/**
 * The Dock icon on macOS: the one matching the OS appearance, or always the light or the dark one. Other systems
 * always follow the OS.
 */
export const APP_ICONS = ["system", "light", "dark"] as const;
export type AppIcon = (typeof APP_ICONS)[number];

/**
 * The prompt tiili shows in zsh, bash, fish and PowerShell in place of the one the user's own config sets up; `off`
 * (shown as Default) keeps theirs.
 */
export const PROMPT_IDS = ["off", "classic", "minimal", "tiili"] as const;
export type PromptId = (typeof PROMPT_IDS)[number];

/** Which signals send a desktop notification while no tiili window is in front. */
export const NOTIFY_MODES = ["messages", "messagesAndBells", "off"] as const;
export type NotifyMode = (typeof NOTIFY_MODES)[number];

/** How often the app icon asks for attention for a new mark: once, until the user returns, or never. */
export const BOUNCE_MODES = ["once", "untilReturn", "never"] as const;
export type BounceMode = (typeof BOUNCE_MODES)[number];

export interface AttentionSettings {
  notify: NotifyMode;
  /** Play a sound for the first message from a pane that needs attention. */
  sound: boolean;
  /** The app icon shows the count of panes that need you. */
  badge: boolean;
  bounce: BounceMode;
}

/** Allowed range of the scrollback lines a terminal keeps. */
export const SCROLLBACK_RANGE = { min: 1000, max: 100000, step: 1 } as const;

/** Allowed range of the inactive opacity. */
export const INACTIVE_OPACITY = { min: 0.3, max: 1, step: 0.01 } as const;

/**
 * Allowed range of the background brightness: -100 is the theme's darkest background, 0 its own, 100 its brightest.
 * See `adjustBackground` in themes.ts.
 */
export const BACKGROUND_BRIGHTNESS = { min: -100, max: 100, step: 1 } as const;

export interface Settings {
  theme: ThemeId;
  /** Darkens or brightens the theme's pane background, -100–100; 0 keeps the theme's own. Applies in every window. */
  backgroundBrightness: number;
  font: FontSettings;
  cursor: CursorSettings;
  tiling: TilingSettings;
  /** Text that shrinks in small panes. */
  responsive: ResponsiveSettings;
  behaviour: BehaviourSettings;
  /** The centred one-pane view; applies in every window. */
  zen: ZenSettings;
  inactive: InactiveSettings;
  appIcon: AppIcon;
  /** Applies to open panes and new ones. */
  prompt: PromptId;
  /** The path of the shell new panes start; empty for the system default. Open panes keep the shell they run. */
  shell: string;
  updates: UpdateSettings;
  /** How a pane that needs you shows outside tiili; read by the app, which mirrors these defaults. */
  attention: AttentionSettings;
}

export const DEFAULT_FONT_FAMILY = "Geist Mono";

/** The bundled Nerd Font icons, drawn for icon codepoints the chosen font and Geist Mono lack. */
export const SYMBOLS_FONT_FAMILY = "Tiili Symbols Cell";

/**
 * The CSS font-family list for a chosen font: the font, then Geist Mono when it isn't installed, then the bundled
 * symbols font for Nerd Font icons.
 */
export function fontFamilyList(family: string): string {
  const fallback = `"${DEFAULT_FONT_FAMILY}", "${SYMBOLS_FONT_FAMILY}", monospace`;
  return family === DEFAULT_FONT_FAMILY ? fallback : `"${family}", ${fallback}`;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: "koski",
  backgroundBrightness: 0,
  font: {
    family: DEFAULT_FONT_FAMILY,
    size: 13,
    weight: 100,
    weightBold: 700,
    ligatures: true,
    lineHeight: 1.0,
    letterSpacing: 0,
  },
  cursor: { style: "block", blink: true },
  tiling: { layout: "grid" },
  responsive: { enabled: true, strength: 0.5 },
  behaviour: { hoverHighlight: true, startupSplash: true, scrollback: 10000, restoreScrollback: true, ctrlVPaste: "auto",
    ctrlCCopy: "auto", confirmClose: "busy", altFocusesPanes: true, shareWithAgents: false },
  zen: { width: 140 },
  inactive: { opacity: 0.82, desaturate: false },
  appIcon: "system",
  prompt: "off",
  shell: "",
  updates: { autoCheck: true },
  attention: { notify: "messages", sound: false, badge: true, bounce: "once" },
};

/** Allowed range of each numeric font setting and the step values snap to. */
export const FONT_RANGES = {
  size: { min: 8, max: 32, step: 1 },
  weight: { min: 100, max: 900, step: 10 },
  weightBold: { min: 100, max: 900, step: 10 },
  lineHeight: { min: 1.0, max: 2.0, step: 0.05 },
  letterSpacing: { min: -2, max: 5, step: 0.1 },
} as const;

const MAX_FAMILY_LENGTH = 100;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function number(value: unknown, fallback: number, range: { min: number; max: number; step: number }): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  const clamped = Math.min(range.max, Math.max(range.min, value));
  const snapped = Math.round(clamped / range.step) * range.step;
  // Round away floating-point noise from the snap, e.g. 1.2000000000000002.
  return Number(snapped.toFixed(2));
}

function family(value: unknown): string {
  if (typeof value !== "string") return DEFAULT_FONT_FAMILY;
  // The name is quoted inside a CSS font-family list, so quotes and backslashes can't be part of it.
  const name = value.replace(/["\\]/g, "").trim().slice(0, MAX_FAMILY_LENGTH);
  return name || DEFAULT_FONT_FAMILY;
}

/**
 * Settings from anything read back from disk or a form: each field that is missing or of the wrong type gets its
 * default, numbers are clamped to their range and snapped to their step, an unknown theme becomes Koski and an
 * unknown prompt becomes Off. The shell's path is trimmed; one that is not text is the system default.
 */
export function normalize(value: unknown): Settings {
  const raw = isRecord(value) ? value : {};
  const font = isRecord(raw.font) ? raw.font : {};
  const defaults = DEFAULT_SETTINGS.font;
  const cursor = isRecord(raw.cursor) ? raw.cursor : {};
  const tiling = isRecord(raw.tiling) ? raw.tiling : {};
  const responsive = isRecord(raw.responsive) ? raw.responsive : {};
  const behaviour = isRecord(raw.behaviour) ? raw.behaviour : {};
  const inactive = isRecord(raw.inactive) ? raw.inactive : {};
  const zen = isRecord(raw.zen) ? raw.zen : {};
  const updates = isRecord(raw.updates) ? raw.updates : {};
  const attention = isRecord(raw.attention) ? raw.attention : {};
  return {
    theme: THEME_IDS.includes(raw.theme as ThemeId) ? (raw.theme as ThemeId) : DEFAULT_SETTINGS.theme,
    backgroundBrightness: number(raw.backgroundBrightness, DEFAULT_SETTINGS.backgroundBrightness,
      BACKGROUND_BRIGHTNESS),
    font: {
      family: family(font.family),
      size: number(font.size, defaults.size, FONT_RANGES.size),
      weight: number(font.weight, defaults.weight, FONT_RANGES.weight),
      weightBold: number(font.weightBold, defaults.weightBold, FONT_RANGES.weightBold),
      ligatures: typeof font.ligatures === "boolean" ? font.ligatures : defaults.ligatures,
      lineHeight: number(font.lineHeight, defaults.lineHeight, FONT_RANGES.lineHeight),
      letterSpacing: number(font.letterSpacing, defaults.letterSpacing, FONT_RANGES.letterSpacing),
    },
    cursor: {
      style: CURSOR_STYLES.includes(cursor.style as CursorStyle)
        ? (cursor.style as CursorStyle)
        : DEFAULT_SETTINGS.cursor.style,
      blink: typeof cursor.blink === "boolean" ? cursor.blink : DEFAULT_SETTINGS.cursor.blink,
    },
    tiling: {
      layout: TILING_MODES.includes(tiling.layout as TilingMode)
        ? (tiling.layout as TilingMode)
        : DEFAULT_SETTINGS.tiling.layout,
    },
    responsive: {
      enabled: typeof responsive.enabled === "boolean" ? responsive.enabled : DEFAULT_SETTINGS.responsive.enabled,
      strength: number(responsive.strength, DEFAULT_SETTINGS.responsive.strength, RESPONSIVE_STRENGTH),
    },
    behaviour: {
      hoverHighlight:
        typeof behaviour.hoverHighlight === "boolean"
          ? behaviour.hoverHighlight
          : DEFAULT_SETTINGS.behaviour.hoverHighlight,
      startupSplash:
        typeof behaviour.startupSplash === "boolean"
          ? behaviour.startupSplash
          : DEFAULT_SETTINGS.behaviour.startupSplash,
      scrollback: number(behaviour.scrollback, DEFAULT_SETTINGS.behaviour.scrollback, SCROLLBACK_RANGE),
      restoreScrollback:
        typeof behaviour.restoreScrollback === "boolean"
          ? behaviour.restoreScrollback
          : DEFAULT_SETTINGS.behaviour.restoreScrollback,
      ctrlVPaste: CTRL_V_PASTE.includes(behaviour.ctrlVPaste as CtrlVPaste)
        ? (behaviour.ctrlVPaste as CtrlVPaste)
        : DEFAULT_SETTINGS.behaviour.ctrlVPaste,
      ctrlCCopy: CTRL_C_COPY.includes(behaviour.ctrlCCopy as CtrlCCopy)
        ? (behaviour.ctrlCCopy as CtrlCCopy)
        : DEFAULT_SETTINGS.behaviour.ctrlCCopy,
      confirmClose: CONFIRM_CLOSE.includes(behaviour.confirmClose as ConfirmClose)
        ? (behaviour.confirmClose as ConfirmClose)
        : DEFAULT_SETTINGS.behaviour.confirmClose,
      altFocusesPanes:
        typeof behaviour.altFocusesPanes === "boolean"
          ? behaviour.altFocusesPanes
          : DEFAULT_SETTINGS.behaviour.altFocusesPanes,
      shareWithAgents:
        typeof behaviour.shareWithAgents === "boolean"
          ? behaviour.shareWithAgents
          : DEFAULT_SETTINGS.behaviour.shareWithAgents,
    },
    zen: { width: number(zen.width, DEFAULT_SETTINGS.zen.width, ZEN_WIDTH_RANGE) },
    inactive: {
      opacity: number(inactive.opacity, DEFAULT_SETTINGS.inactive.opacity, INACTIVE_OPACITY),
      desaturate:
        typeof inactive.desaturate === "boolean" ? inactive.desaturate : DEFAULT_SETTINGS.inactive.desaturate,
    },
    appIcon: APP_ICONS.includes(raw.appIcon as AppIcon) ? (raw.appIcon as AppIcon) : DEFAULT_SETTINGS.appIcon,
    prompt: PROMPT_IDS.includes(raw.prompt as PromptId) ? (raw.prompt as PromptId) : DEFAULT_SETTINGS.prompt,
    shell: typeof raw.shell === "string" ? raw.shell.trim() : DEFAULT_SETTINGS.shell,
    updates: {
      autoCheck: typeof updates.autoCheck === "boolean" ? updates.autoCheck : DEFAULT_SETTINGS.updates.autoCheck,
    },
    attention: {
      notify: NOTIFY_MODES.includes(attention.notify as NotifyMode)
        ? (attention.notify as NotifyMode)
        : DEFAULT_SETTINGS.attention.notify,
      sound: typeof attention.sound === "boolean" ? attention.sound : DEFAULT_SETTINGS.attention.sound,
      badge: typeof attention.badge === "boolean" ? attention.badge : DEFAULT_SETTINGS.attention.badge,
      bounce: BOUNCE_MODES.includes(attention.bounce as BounceMode)
        ? (attention.bounce as BounceMode)
        : DEFAULT_SETTINGS.attention.bounce,
    },
  };
}
