import { blendHex } from "./search";
import type { ThemeId } from "./settings";

/** The tokens each fixed theme sets; anything else (spacing, type, tints) stays as tiili.css defines it. */
export const THEME_TOKENS = [
  "--bg", "--surface", "--fg", "--muted", "--line", "--accent",
  "--term-bg", "--term-fg", "--term-dim", "--term-gap", "--on-accent", "--focus",
  ...Array.from({ length: 16 }, (_, i) => `--ansi-${i}`),
] as const;

export type ThemeToken = (typeof THEME_TOKENS)[number];

export interface Theme {
  id: ThemeId;
  name: string;
  /** Whether the theme is light or dark: picks the brand set for the tokens a theme doesn't set itself. */
  kind: "light" | "dark" | "system";
  /** Empty for System, which leaves tiili.css and the OS to choose. */
  tokens: Partial<Record<ThemeToken, string>>;
}

/** ANSI 0–15 from a space-separated list of 16 colours. */
function ansi(colours: string): Record<string, string> {
  const list = colours.trim().split(/\s+/);
  if (list.length !== 16) throw new Error(`An ANSI set needs 16 colours, got ${list.length}`);
  return Object.fromEntries(list.map((colour, i) => [`--ansi-${i}`, colour]));
}

interface Chrome {
  bg: string; surface: string; fg: string; muted: string; line: string; accent: string;
  termBg: string; termFg: string; termDim: string; termGap: string;
  /** The focus ring, when the brand sets one; otherwise it is worked out from the accent. */
  focus?: string;
}

function channels(colour: string): number[] {
  return [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16));
}

function luminance(colour: string): number {
  const [r, g, b] = channels(colour).map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two #RRGGBB colours. */
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** The label colour for text on an accent fill: white, or the brand's light `--fg` when that reads better. */
function onAccent(accent: string): string {
  // tokens-allow: theme values are hex, applied inline; white and light --fg are the brand's two accent labels
  return contrast("#FFFFFF", accent) >= contrast("#2A2321", accent) ? "#FFFFFF" : "#2A2321";
}

/** The accent, moved towards white (dark grounds) or black (light) until it is 3:1 against both grounds: for focus rings. */
function focusRing(accent: string, grounds: string[]): string {
  const target = luminance(grounds[0]) < 0.3 ? 255 : 0;
  const base = channels(accent);
  for (let t = 0; t <= 1; t += 0.01) {
    const mixed =
      "#" + base.map((c) => Math.round(c + (target - c) * t).toString(16).padStart(2, "0")).join("").toUpperCase();
    if (grounds.every((ground) => contrast(mixed, ground) >= 3)) return mixed;
  }
  return accent;
}

function tokens(chrome: Chrome, colours: string): Record<ThemeToken, string> {
  return {
    "--on-accent": onAccent(chrome.accent),
    "--focus": chrome.focus ?? focusRing(chrome.accent, [chrome.bg, chrome.surface]),
    "--bg": chrome.bg,
    "--surface": chrome.surface,
    "--fg": chrome.fg,
    "--muted": chrome.muted,
    "--line": chrome.line,
    "--accent": chrome.accent,
    "--term-bg": chrome.termBg,
    "--term-fg": chrome.termFg,
    "--term-dim": chrome.termDim,
    "--term-gap": chrome.termGap,
    ...ansi(colours),
  } as Record<ThemeToken, string>;
}

// The brand sets, as in docs/brand/tiili.css; src/brandTokens.test.ts keeps them in step.
const TIILI_LIGHT_ANSI =
  // tokens-allow: theme values are hex, applied inline; checked against tiili.css by the drift test
  "#2A2321 #A4472B #4C7356 #8C5F0E #3C6680 #844B66 #3F6E6B #8D877D #5E5650 #C2512F #5E8A69 #A87414 #4D7C99 #9C5A7A #4F8481 #B9B1A6";
const TIILI_DARK_ANSI =
  // tokens-allow: theme values are hex, applied inline; checked against tiili.css by the drift test
  "#222B2E #D05B3F #8DB596 #D9A43A #7FA2B8 #B97C92 #8FB0AD #CFC8BE #56615F #E57A57 #A9CBB0 #EDC066 #9DBCD0 #D198AC #ADCBC8 #F6F1E9";

// Solarized's published palette; light and dark share the accents and swap the base tones. A few of the accents
// and the bright black are nudged until they reach 3:1 on their ground.
const SOLARIZED_LIGHT_ANSI =
  // tokens-allow: Solarized's published palette
  "#073642 #DC322F #849700 #B38800 #268BD2 #D33682 #299E95 #EEE8D5 #002B36 #CB4B16 #586E75 #657B83 #809193 #6C71C4 #849191 #FDF6E3";
const SOLARIZED_DARK_ANSI =
  // tokens-allow: Solarized's published palette
  "#073642 #DC322F #859900 #B58900 #268BD2 #D33682 #2AA198 #EEE8D5 #59757C #CB4B16 #5F747B #657B83 #839496 #6C71C4 #93A1A1 #FDF6E3";

export const THEMES: readonly Theme[] = [
  { id: "system", name: "System", kind: "system", tokens: {} },
  {
    id: "tiili-light", name: "tiili Light", kind: "light",
    tokens: tokens({
      bg: "#F6F1E9", surface: "#FFFDF9", fg: "#2A2321", muted: "#6B625C", line: "#DCD2C5", accent: "#A4472B",
      termBg: "#F6F1E9", termFg: "#2A2321", termDim: "#8D877D", termGap: "#D8CEC0",
    }, TIILI_LIGHT_ANSI),
  },
  {
    id: "tiili-dark", name: "tiili Dark", kind: "dark",
    tokens: tokens({
      bg: "#111617", surface: "#182023", fg: "#EFE7DE", muted: "#A0978F", line: "#2A3437", accent: "#A4472B",
      termBg: "#182023", termFg: "#D9D3CA", termDim: "#6E7876", termGap: "#0B0F10", focus: "#D3865F",
    }, TIILI_DARK_ANSI),
  },
  {
    // Warm light grounds with savi as the accent; ANSI from the brand light set, warmed towards savi and sammal.
    id: "savi", name: "Savi", kind: "light",
    tokens: tokens({
      bg: "#F3EEE7", surface: "#FBF8F4", fg: "#2A2321", muted: "#6F6560", line: "#DDD3C8", accent: "#C9764F",
      termBg: "#F3EEE7", termFg: "#2A2321", termDim: "#8D877D", termGap: "#DDD3C8",
    }, "#2A2321 #A4472B #5A7340 #8C5F0E #3C6680 #844B66 #3F6E6B #8D877D #5E5650 #C5744D #6E7F4E #A87414 #4D7C99 #9C5A7A #4F8481 #B9B1A6"),
  },
  {
    // Warm dark grounds; muratti for the accent and red, koivu for yellow, the warm off-white for the text.
    id: "muratti", name: "Muratti", kind: "dark",
    tokens: tokens({
      bg: "#151112", surface: "#1E1919", fg: "#EFE7DE", muted: "#A0948C", line: "#342B29", accent: "#861B22",
      termBg: "#1E1919", termFg: "#F3E7DC", termDim: "#6F6560", termGap: "#0E0B0B",
    }, "#2A2222 #C0444B #9AAE7A #D9A43A #7FA2B8 #B97C92 #8FB0AD #CFC4B8 #6F6563 #D9625F #B5C792 #EDC066 #9DBCD0 #D198AC #ADCBC8 #F3E7DC"),
  },
  {
    // Rapids at night: koski panes on a darker window, savi cursor, ikkuna for cyan.
    id: "koski", name: "Koski", kind: "dark",
    tokens: tokens({
      bg: "#121414", surface: "#1C1F21", fg: "#CECECA", muted: "#8F938F", line: "#282F2D", accent: "#C9764F",
      termBg: "#1C1F21", termFg: "#CECECA", termDim: "#727773", termGap: "#0E0E0E",
    }, "#222B2E #D05B3F #8FB59A #D9A43A #7FA2B8 #B97C92 #8FA6A4 #C9CFCD #626C6A #C9764F #A9CBB0 #EDC066 #9DBCD0 #D198AC #B3C7C5 #EEF1EF"),
  },
  {
    // The mortar grid: tiili, klinkkeri, savi and rauta on laasti.
    id: "laasti", name: "Laasti", kind: "light",
    tokens: tokens({
      bg: "#E8DECD", surface: "#F6F1E9", fg: "#2A2321", muted: "#5E5650", line: "#D0C3AE", accent: "#A4472B",
      termBg: "#E8DECD", termFg: "#2A2321", termDim: "#7A746B", termGap: "#CFC2AC",
    }, "#2A2321 #A4472B #4C7356 #7E5508 #3C6680 #6B2A1E #3F6E6B #7A746B #3A3F45 #B5532F #557E5F #96680F #4D7C99 #9C5A7A #4F8481 #A89F92"),
  },
  {
    id: "solarized-light", name: "Solarized Light", kind: "light",
    tokens: tokens({
      bg: "#FDF6E3", surface: "#EEE8D5", fg: "#586B72", muted: "#616A6A", line: "#DDD6C1", accent: "#268BD2",
      termBg: "#FDF6E3", termFg: "#5F747B", termDim: "#849191", termGap: "#EEE8D5",
    }, SOLARIZED_LIGHT_ANSI),
  },
  {
    id: "solarized-dark", name: "Solarized Dark", kind: "dark",
    tokens: tokens({
      bg: "#002B36", surface: "#073642", fg: "#8C9B9D", muted: "#8C9BA0", line: "#0B4050", accent: "#268BD2",
      termBg: "#002B36", termFg: "#839496", termDim: "#5F747B", termGap: "#00212B",
    }, SOLARIZED_DARK_ANSI),
  },
  {
    id: "gruvbox-dark", name: "Gruvbox Dark", kind: "dark",
    tokens: tokens({
      bg: "#282828", surface: "#3C3836", fg: "#EBDBB2", muted: "#AEA08D", line: "#504945", accent: "#FE8019",
      termBg: "#282828", termFg: "#EBDBB2", termDim: "#928374", termGap: "#1D2021",
    }, "#282828 #D13831 #98971A #D79921 #458588 #B16286 #689D6A #A89984 #928374 #FB4934 #B8BB26 #FABD2F #83A598 #D3869B #8EC07C #EBDBB2"),
  },
  {
    id: "nord", name: "Nord", kind: "dark",
    tokens: tokens({
      bg: "#2E3440", surface: "#3B4252", fg: "#D8DEE9", muted: "#A6AEBB", line: "#434C5E", accent: "#88C0D0",
      termBg: "#2E3440", termFg: "#D8DEE9", termDim: "#757D8C", termGap: "#242933",
    }, "#3B4252 #BF616A #A3BE8C #EBCB8B #81A1C1 #B48EAD #88C0D0 #E5E9F0 #757D8C #BF616A #A3BE8C #EBCB8B #81A1C1 #B48EAD #8FBCBB #ECEFF4"),
  },
  {
    id: "dracula", name: "Dracula", kind: "dark",
    tokens: tokens({
      bg: "#282A36", surface: "#44475A", fg: "#F8F8F2", muted: "#ADB6D0", line: "#3A3C4E", accent: "#BD93F9",
      termBg: "#282A36", termFg: "#F8F8F2", termDim: "#6272A4", termGap: "#21222C",
    }, "#21222C #FF5555 #50FA7B #F1FA8C #BD93F9 #FF79C6 #8BE9FD #F8F8F2 #6272A4 #FF6E6E #69FF94 #FFFFA5 #D6ACFF #FF92DF #A4FFFF #FFFFFF"),
  },
];

export function themeById(id: ThemeId): Theme {
  return THEMES.find((theme) => theme.id === id) ?? THEMES[0];
}

/** How far a dark theme's background goes towards white at the slider's bright end: a little brighter. */
export const DARK_LIFT = 0.08;
/** How far a light theme's background goes towards its gap colour at the slider's dark end: somewhat less bright. */
export const LIGHT_DIP = 0.5;

/**
 * A theme's background `colour` at background brightness `brightness` (-100–100; 0 leaves it as it is). A dark
 * theme's goes to pure black at -100 and a little brighter at 100; a light theme's goes to pure white at 100 and at
 * -100 halfway to its `gap` colour (`--term-gap`), so the panes still stand apart from the gaps between them.
 */
export function adjustBackground(colour: string, brightness: number, kind: "light" | "dark", gap: string): string {
  const t = Math.min(1, Math.max(-1, brightness / 100));
  // tokens-allow: the ends the slider reaches, not theme colours
  const [black, white] = ["#000000", "#FFFFFF"];
  if (t === 0) return colour;
  if (t > 0) return blendHex(white, colour, kind === "dark" ? t * DARK_LIFT : t);
  return blendHex(kind === "dark" ? black : gap, colour, kind === "dark" ? -t : -t * LIGHT_DIP);
}

/** The tokens the theme paints with its pane background: `--term-bg`, and `--bg` and `--surface` where they match it. */
const BACKGROUND_TOKENS = ["--term-bg", "--bg", "--surface"] as const;

/** The text each background token carries, which must stay readable on it. */
const TEXT_ON: Record<(typeof BACKGROUND_TOKENS)[number], ThemeToken[]> = {
  "--term-bg": ["--term-fg"],
  "--bg": ["--fg", "--muted"],
  "--surface": ["--fg", "--muted"],
};

/** The contrast text keeps on an adjusted background: 4.5:1, or the theme's own where that is already lower. */
const READABLE = 4.5;

/** Steps the readability check tries, from the asked brightness back towards 0. */
const READABLE_STEPS = 100;

/**
 * The tokens background brightness `brightness` changes in a light or dark theme with `tokens`: the pane background
 * (`--term-bg`), and the window background and surface (title chips) where the theme gives them the same colour, so
 * panes and their title rows stay one ground. The gaps, the top bar and the Zen side area (`--term-gap`) keep the
 * theme's. Where the asked brightness would leave the text on them under 4.5:1 (or under the theme's own contrast, if
 * that is lower), the background goes only as far as the text stays readable.
 */
export function backgroundTokens(
  tokens: Partial<Record<ThemeToken, string>>,
  kind: "light" | "dark",
  brightness: number,
): Partial<Record<ThemeToken, string>> {
  const ground = tokens["--term-bg"];
  const gap = tokens["--term-gap"];
  if (!ground || !gap || brightness === 0) return {};
  const names = BACKGROUND_TOKENS.filter((name) => tokens[name]?.toUpperCase() === ground.toUpperCase());
  const texts = names.flatMap((name) => TEXT_ON[name]).map((name) => tokens[name]).filter((text) => text !== undefined);
  const readable = (background: string) =>
    texts.every((text) => contrast(text, background) >= Math.min(READABLE, contrast(text, ground)));
  let adjusted = ground;
  for (let step = READABLE_STEPS; step > 0; step--) {
    const candidate = adjustBackground(ground, (brightness * step) / READABLE_STEPS, kind, gap);
    if (readable(candidate)) {
      adjusted = candidate;
      break;
    }
  }
  return Object.fromEntries(names.map((name) => [name, adjusted]));
}

/** Where {@link applyTheme} paints: the root element and whether the OS is dark now (for System). */
export interface ThemeTarget {
  root: HTMLElement;
  prefersDark: () => boolean;
}

function documentTarget(): ThemeTarget {
  return {
    root: document.documentElement,
    prefersDark: () => window.matchMedia("(prefers-color-scheme: dark)").matches,
  };
}

/**
 * Applies a theme to the app: a fixed theme sets its tokens inline on the root and pins the brand light or dark set
 * for everything else; System clears them so tiili.css follows the OS. A `brightness` other than 0 then sets the
 * background tokens inline too, for System from tiili Light or tiili Dark as the OS is now: call it again when the
 * OS switches.
 */
export function applyTheme(id: ThemeId, brightness = 0, target: ThemeTarget = documentTarget()): void {
  const { root } = target;
  const theme = themeById(id);
  for (const name of THEME_TOKENS) root.style.removeProperty(name);
  if (theme.kind === "system") delete root.dataset.theme;
  else root.dataset.theme = theme.kind;
  const kind = theme.kind === "system" ? (target.prefersDark() ? "dark" : "light") : theme.kind;
  // System's tokens come from tiili.css, which holds the brand sets tiili Light and tiili Dark repeat.
  const tokens = theme.kind === "system" ? themeById(kind === "dark" ? "tiili-dark" : "tiili-light").tokens : theme.tokens;
  const shown = theme.kind === "system" ? {} : { ...theme.tokens };
  if (brightness !== 0) Object.assign(shown, backgroundTokens(tokens, kind, brightness));
  for (const [name, value] of Object.entries(shown)) {
    if (value) root.style.setProperty(name, value);
  }
}

/**
 * Applies `current()`'s theme and background brightness now, and again whenever the OS switches light and dark while
 * it is System with a brightness set, since that background comes from tiili Light or tiili Dark. Call it before any
 * terminal follows the OS, so they read the new background.
 */
export function showTheme(
  current: () => { theme: ThemeId; backgroundBrightness: number },
  media: { addEventListener(type: "change", listener: () => void): void } =
    window.matchMedia("(prefers-color-scheme: dark)"),
  target?: ThemeTarget,
): () => void {
  const apply = () => applyTheme(current().theme, current().backgroundBrightness, target);
  apply();
  media.addEventListener("change", () => {
    const { theme, backgroundBrightness } = current();
    if (theme === "system" && backgroundBrightness !== 0) apply();
  });
  return apply;
}

/** Whether a theme shows light or dark: System follows the OS, dark when `prefersDark`. */
export function themeKind(id: ThemeId, prefersDark: boolean): "light" | "dark" {
  const { kind } = themeById(id);
  if (kind === "system") return prefersDark ? "dark" : "light";
  return kind;
}

/**
 * The mode Heynote starts in: the theme chosen inside Heynote (`saved`, its state's `theme`) when that is light or
 * dark, else tiili's kind.
 */
export function heynoteStartKind(saved: string | null | undefined, tiili: "light" | "dark"): "light" | "dark" {
  return saved === "light" || saved === "dark" ? saved : tiili;
}

/** tiili's light or dark, as the main window hands it to the Heynote page (`window.tiiliTheme`). */
export interface TiiliTheme {
  kind(): "light" | "dark";
  /** The mode a Heynote page opened now starts in, from the theme last chosen inside Heynote and tiili's kind. */
  startKind(): "light" | "dark";
  /** Records the theme chosen inside Heynote (its state's `theme`, unset or "system" for none). */
  heynoteChose(theme: string | null | undefined): void;
  /** Calls `callback` with the new kind whenever it changes; returns what stops it. */
  onChange(callback: (kind: "light" | "dark") => void): () => void;
}

/** A {@link TiiliTheme} for theme `theme()` under OS scheme `media`; `changed()` tells it the theme may have changed. */
export function themeKindSource(
  theme: () => ThemeId,
  media: { readonly matches: boolean; addEventListener(type: "change", listener: () => void): void },
): TiiliTheme & { changed(): void } {
  const listeners = new Set<(kind: "light" | "dark") => void>();
  const kind = () => themeKind(theme(), media.matches);
  let last = kind();
  let heynoteTheme: string | null | undefined;
  const changed = () => {
    const next = kind();
    if (next === last) return;
    last = next;
    for (const listener of [...listeners]) {
      try {
        listener(next);
      } catch (error) {
        // A closed Heynote page's listener can throw; it must not keep the others from hearing the change.
        console.error(error);
      }
    }
  };
  media.addEventListener("change", changed);
  return {
    kind,
    changed,
    startKind: () => heynoteStartKind(heynoteTheme, kind()),
    heynoteChose: (theme) => {
      heynoteTheme = theme;
    },
    onChange: (callback) => {
      listeners.add(callback);
      return () => listeners.delete(callback);
    },
  };
}
