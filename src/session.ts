import { gridFor, TILING_MODES, type TilingMode } from "./layout";
import type { LayoutState, PaneId } from "./layout/model";

/** What a pane is. */
export type SavedPaneKind = "terminal" | "heynote";

/** One pane as the session file keeps it; `id` is the pane's id when saved and keys its scrollback. */
export interface SavedPane {
  id: number;
  kind: SavedPaneKind;
  cwd?: string;
  /** The remote host the pane was connected to. */
  host?: string;
  /** Pixels the pane's font was zoomed by. */
  zoom: number;
  /** The chip title `tiili open --title` gave the pane. */
  title?: string;
  /** The command line that was running, reported by tiili's shell integration. */
  command?: string;
  /** The name of the program that was running, for shells without the integration. */
  program?: string;
  /** What resumes the agent that was running, as it recorded it with `tiili set-resume`. */
  resume?: SavedResume;
}

/** A resume command: its words, and the session's transcript it needs. */
export interface SavedResume {
  argv: string[];
  file?: string;
}

/** A pane minimized in its tab, with its grid index when it was minimized. */
export type SavedMinimized = SavedPane & { at: number };

/**
 * One tab: its layout and panes in grid order, and which pane had the focus. Its minimized panes are kept apart from
 * `panes`, so the layout still matches the grid; a session saved before minimizing has none.
 */
export interface SavedTab {
  layout: LayoutState;
  panes: SavedPane[];
  minimized?: SavedMinimized[];
  focused?: number;
  zenPane?: number;
  name?: string;
}

/** What a window tells the app about itself; a window with no tab or no pane does not reopen. */
export interface TabState {
  tabs: SavedTab[];
  activeTab: number;
}

/** A window as the session file keeps it. */
export interface SavedWindow extends TabState {
  label: string;
}

/**
 * What the app hands a reopened window: its saved state, its panes' saved scrollback by saved pane id, and where
 * each local terminal pane opens by saved pane id (its folder, else the nearest existing parent, else `null` for
 * home).
 */
export interface Restored {
  window: SavedWindow;
  scrollback: Record<string, string>;
  folders: Record<string, string | null>;
  /** The home folder, written `~` in the notes. */
  home?: string | null;
}

/** A pane as the window holds it, for {@link snapshotWindow}. */
export type PaneSnapshot = SavedPane;

/**
 * The window's state to save: its panes in grid order, the layout, the focused pane and the `minimized` panes, in the
 * order they were minimized. `keepCommands` false (Restore scrollback and commands is off) leaves out the command
 * lines and resume commands; the program names stay for the reminder. A window without panes gives no tab, so it does not reopen.
 */
export function snapshotWindow(
  layout: LayoutState,
  panes: PaneSnapshot[],
  focused: PaneId | undefined,
  keepCommands: boolean,
  minimized: SavedMinimized[] = [],
): TabState {
  const keep = <T extends SavedPane>(pane: T): T => {
    const saved = { ...pane };
    if (!keepCommands) {
      delete saved.command;
      delete saved.resume;
    }
    return saved;
  };
  const byId = new Map(panes.map((pane) => [pane.id, pane]));
  const ordered = layout.order.flatMap((id) => {
    const pane = byId.get(id);
    return pane ? [keep(pane)] : [];
  });
  if (ordered.length === 0) return { tabs: [], activeTab: 0 };
  const order = ordered.map((pane) => pane.id);
  const tab: SavedTab = {
    layout: { ...layout, order },
    panes: ordered,
    focused: focused !== undefined && order.includes(focused) ? focused : undefined,
  };
  if (minimized.length > 0) tab.minimized = minimized.map(keep);
  return { tabs: [tab], activeTab: 0 };
}

/** How one saved pane reopens. */
export interface PaneRestore {
  kind: SavedPaneKind;
  /** The folder its shell starts in; home when absent. */
  cwd?: string;
  zoom: number;
  title?: string;
  /** Written into the terminal before the shell prints anything: scrollback, divider, notes and reminder. */
  preface: string;
  /** The line put into the shell's history, so Up then Enter runs it again. */
  history?: string;
}

/**
 * How a saved minimized pane reopens: as other panes do, minimized at grid index `at`, its badge naming what ran in it
 * (`null` when nothing is known, or for a remote pane).
 */
export interface MinimizedRestore extends PaneRestore {
  at: number;
  command: string | null;
}

/**
 * How a saved window reopens: its panes in grid order, the tiling and track sizes, the focused pane and the panes
 * that reopen minimized.
 */
export interface WindowRestore {
  panes: PaneRestore[];
  minimized: MinimizedRestore[];
  mode?: TilingMode;
  /**
   * The grid's columns and rows: in Grid mode the saved shape when it still fits the panes (Grid chose it for the
   * window's shape then), else the grid for the pane count and mode.
   */
  cols: number;
  rows: number;
  /** The column and row sizes, when they still fit the panes' grid. */
  sizes?: { colSizes: number[]; rowSizes: number[] };
  /** Index into `panes`. */
  focused: number;
}

const DIM = "\x1b[2m";
const UNDIM = "\x1b[22m";
/** Ends whatever the saved scrollback left open (colours, a partly drawn line) before tiili's own lines. */
const RESET_LINE = "\x1b[0m\r\n";
export const DIVIDER = "restored from last session";

function dimLine(text: string): string {
  return `${DIM}${text}${UNDIM}\r\n`;
}

/** One line with no control characters, so a saved value cannot drive the terminal. */
function plain(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/[\x00-\x1f\x7f-\x9f]+/g, " ").trim();
}

function isNumberList(value: unknown, length: number): value is number[] {
  return Array.isArray(value) && value.length === length &&
    value.every((n) => typeof n === "number" && Number.isFinite(n) && n > 0);
}

function sumsToOne(sizes: number[]): boolean {
  return Math.abs(sizes.reduce((sum, s) => sum + s, 0) - 1) < 1e-6;
}

/** A saved tab's restore plan, with the name the user gave it. */
export interface TabRestore extends WindowRestore {
  name?: string;
}

/** Every saved tab that has a pane, in strip order, and the index in `tabs` of the tab shown. */
export interface WindowPlans {
  tabs: TabRestore[];
  active: number;
}

/**
 * How `restored`'s active tab reopens, or `undefined` when it has no pane. See {@link tabPlan}.
 */
export function restorePlan(restored: Restored, withScrollback: boolean, windows = false): WindowRestore | undefined {
  const tab = restored.window.tabs[restored.window.activeTab] ?? restored.window.tabs[0];
  return tab ? tabPlan(tab, restored, withScrollback, windows) : undefined;
}

/**
 * How each of `restored`'s tabs reopens, leaving out the tabs with no pane, and which of them is shown. Resolves to
 * `undefined` when no tab has a pane.
 */
export function restorePlans(restored: Restored, withScrollback: boolean, windows = false): WindowPlans | undefined {
  const tabs: TabRestore[] = [];
  let active = 0;
  restored.window.tabs.forEach((tab, index) => {
    const plan = tabPlan(tab, restored, withScrollback, windows);
    if (!plan) return;
    if (index === restored.window.activeTab) active = tabs.length;
    tabs.push({ ...plan, name: tab.name });
  });
  return tabs.length > 0 ? { tabs, active } : undefined;
}

/**
 * How saved tab `tab` reopens, or `undefined` when it has no pane. Panes keep their saved grid order, a Grid mode
 * tab its saved columns and rows when they still fit the panes, and the track sizes their saved values when they
 * still match the grid. A terminal pane's preface holds, with
 * `withScrollback`, its saved scrollback and the dim divider; then a dim note when its folder no longer exists, and
 * a dim reminder of what ran: the connected host for a remote pane, else the command line or the program's name.
 * When the agent that ran recorded a resume command through the authenticated control channel, the reminder names
 * it and, with `withScrollback`, it becomes the newest history entry, quoted for PowerShell on `windows`, else
 * for a POSIX shell. Nothing is ever re-run. Its
 * minimized panes reopen the same way, minimized, their grid index kept within the panes.
 */
function tabPlan(tab: SavedTab, restored: Restored, withScrollback: boolean, windows: boolean): WindowRestore | undefined {
  if (tab.panes.length === 0) return undefined;
  const layout: Partial<LayoutState> = tab.layout && typeof tab.layout === "object" ? tab.layout : {};
  const ids = tab.panes.map((pane) => pane.id);
  const order = Array.isArray(layout.order) && layout.order.length === ids.length &&
    ids.every((id) => layout.order?.includes(id)) ? layout.order : ids;
  const byId = new Map(tab.panes.map((pane) => [pane.id, pane]));
  const saved = order.map((id) => byId.get(id)).filter((pane): pane is SavedPane => pane !== undefined);
  const mode = TILING_MODES.includes(layout.mode as TilingMode) ? (layout.mode as TilingMode) : undefined;
  const { cols, rows } = savedGridShape(layout, saved.length, mode) ?? gridFor(saved.length, mode);
  const sizes = isNumberList(layout.colSizes, cols) && isNumberList(layout.rowSizes, rows) &&
    sumsToOne(layout.colSizes) && sumsToOne(layout.rowSizes)
    ? { colSizes: layout.colSizes, rowSizes: layout.rowSizes }
    : undefined;
  const focused = Math.max(0, saved.findIndex((pane) => pane.id === tab.focused));
  const minimized = (Array.isArray(tab.minimized) ? tab.minimized : []).map((pane): MinimizedRestore => {
    const at = Number.isInteger(pane.at) ? Math.min(Math.max(pane.at, 0), saved.length) : saved.length;
    const ran = pane.kind === "terminal" && !pane.host ? plain(pane.command ?? "") || plain(pane.program ?? "") : "";
    return { ...paneRestore(restored, pane, withScrollback, windows), at, command: ran || null };
  });
  return {
    panes: saved.map((pane) => paneRestore(restored, pane, withScrollback, windows)),
    minimized,
    mode,
    cols,
    rows,
    sizes,
    focused,
  };
}

/**
 * The columns and rows Grid mode chose for the window's shape when `layout` was saved, when they still lay out `n`
 * panes: whole numbers with every row but the last full. `undefined` in another mode or for a shape that does not fit.
 */
function savedGridShape(layout: Partial<LayoutState>, n: number, mode: TilingMode | undefined): { cols: number; rows: number } | undefined {
  if ((mode ?? "grid") !== "grid") return undefined;
  const { cols, rows } = layout;
  if (typeof cols !== "number" || typeof rows !== "number" || !Number.isInteger(cols)) return undefined;
  return cols >= 1 && cols <= n && rows === Math.ceil(n / cols) ? { cols, rows } : undefined;
}

/** `path` with the `home` folder written `~`; home itself when `path` is null. */
function tildify(path: string | null, home: string | null | undefined): string {
  if (path === null) return "~";
  if (!home) return path;
  const rest = path.startsWith(home) ? path.slice(home.length) : undefined;
  return rest !== undefined && (rest === "" || rest.startsWith("/") || rest.startsWith("\\")) ? `~${rest}` : path;
}

/** One word as a shell reads it back: as it is when plain, else single-quoted. */
function shellWord(word: string, windows: boolean): string {
  // PowerShell reads `,` as an array and a leading `@` as splatting; zsh expands a leading `=` to a command's path.
  if (/^[A-Za-z0-9_%+:./-][A-Za-z0-9_@%+=:./-]*$/.test(word)) return word;
  return windows ? `'${word.replace(/'/g, "''")}'` : `'${word.replace(/'/g, "'\\''")}'`;
}

/** The resume command `resume` as one line to type, or "" when it has no words or any holds a control character. */
export function resumeLine(resume: SavedResume | undefined, windows: boolean): string {
  const argv = Array.isArray(resume?.argv) ? resume.argv : [];
  // eslint-disable-next-line no-control-regex
  if (argv.length === 0 || argv.some((word) => typeof word !== "string" || /[\x00-\x1f\x7f-\x9f]/.test(word))) return "";
  return argv.map((word) => shellWord(word, windows)).join(" ");
}

function paneRestore(restored: Restored, pane: SavedPane, withScrollback: boolean, windows: boolean): PaneRestore {
  const base = { kind: pane.kind, zoom: Number.isFinite(pane.zoom) ? pane.zoom : 0, title: pane.title };
  if (pane.kind === "heynote") return { ...base, preface: "" };
  let preface = "";
  const scrollback = withScrollback ? restored.scrollback[String(pane.id)] : undefined;
  if (scrollback) preface += `${scrollback}${RESET_LINE}${dimLine(`— ${DIVIDER} —`)}`;
  let cwd: string | undefined;
  if (!pane.host && pane.cwd) {
    const key = String(pane.id);
    const opened = key in restored.folders ? restored.folders[key] : pane.cwd;
    cwd = opened ?? undefined;
    if (opened !== pane.cwd) {
      const shown = (path: string | null) => plain(tildify(path, restored.home));
      preface += dimLine(`— folder ${shown(pane.cwd)} no longer exists; opened ${shown(opened)} —`);
    }
  }
  const command = pane.command ? plain(pane.command) : "";
  const program = pane.program ? plain(pane.program) : "";
  const resume = pane.host ? "" : resumeLine(pane.resume, windows);
  if (pane.host) preface += dimLine(`— was connected to ${plain(pane.host)} —`);
  else if (resume) preface += dimLine(`— was running: ${command || program || plain(pane.resume?.argv[0] ?? "")} · resume: ${resume} —`);
  else if (command || program) preface += dimLine(`— was running: ${command || program} —`);
  // Both the command and host can come from untrusted PTY output, including an SSH peer claiming to be local.
  // Only an explicit resume command recorded through the authenticated control channel may seed shell history.
  const history = withScrollback && resume ? resume : undefined;
  return { ...base, cwd, preface, history };
}
