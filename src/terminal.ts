import { FitAddon } from "@xterm/addon-fit";
import { LigaturesAddon } from "@xterm/addon-ligatures";
import { SearchAddon } from "@xterm/addon-search";
import { SerializeAddon } from "@xterm/addon-serialize";
import { Terminal } from "@xterm/xterm";
import { type AttentionSignal, parseOsc9, parseOsc99, parseOsc777, sanitizeMessage } from "./attention";
import type { Backend, PaneLaunch, SessionId } from "./backend";
import { attachCompositionInput } from "./compositionInput";
import { createFindBar, type FindBar } from "./findBar";
import { currentPlatform } from "./keymap";
import { sizeReporter } from "./resize";
import { paneText } from "./paneText";
import { responsiveFont, zoomedSize } from "./responsive";
import { SEARCH_LIMIT, searchDecorations } from "./search";
import { fontFamilyList, SYMBOLS_FONT_FAMILY, type FontSettings, type Settings } from "./settings";
import { attachLinks, type PaneLinks } from "./terminalLinks";
import { documentTokens, followSystemTheme, terminalTheme } from "./theme";
import { errorText, showError } from "./toast";

/** Resizing settles this long before a pane re-fits and tells its shell the new size. */
const RESIZE_SETTLE_MS = 50;

/** Drawn output is acknowledged to the backend in batches of at least this many bytes. */
const ACK_BATCH = 65536;

/** One pane's terminal and the shell session behind it. */
export interface PaneTerminal {
  term: Terminal;
  /** The pane's clickable links: URLs, OSC 8 hyperlinks and existing paths. */
  links: PaneLinks;
  /** The pane's find bar over the terminal, which searches its scrollback. */
  find: FindBar;
  /** The working directory of the pane's shell, when it runs and the platform can read it. */
  cwd(): Promise<string | undefined>;
  /**
   * Holds the terminal at its size while its pane is being resized by hand: it neither refits nor tells
   * its shell. `releaseSize(true)` refits once and sends the new size; `releaseSize(false)` just lets go.
   */
  holdSize(): void;
  releaseSize(refit: boolean): void;
  /**
   * Redraws every row, for a pane shown again after Zen, its tab or minimizing hid it: colours changed while it was
   * hidden, such as a previewed theme that was then discarded, otherwise stay until the shell writes.
   */
  repaint(): void;
  /**
   * Takes the font and grid that fit the pane's current size now, without telling the shell (`releaseSize` does).
   * Returns the old font size divided by the new one.
   */
  refitNow(): number;
  /** The size of one character cell in CSS pixels, once the terminal has been laid out. */
  cellSize(): { width: number; height: number } | undefined;
  /** The terminal's scrollback and screen as text with escape codes, once everything written to it has landed. */
  serialize(): Promise<string>;
  /** The scrollback and normal screen to keep for the next launch: never a full-screen program's alternate screen. */
  scrollback(): Promise<string>;
  /**
   * `tiili read`: the screen as plain text, or with `lines` the last `lines` lines of scrollback and screen, once
   * everything written to the terminal has landed.
   */
  text(lines?: number): Promise<string>;
  /** The shell session the terminal shows, while it runs. */
  session(): SessionId | undefined;
  /** Writes the session's `bytes` to the terminal and acknowledges them to the backend once drawn. */
  output(bytes: Uint8Array): void;
  /** Frees the terminal but leaves its shell running, for a pane that moved to another window. */
  detach(): void;
  /** Ends the shell and frees the terminal. */
  dispose(): Promise<void>;
}

/** A running shell session a terminal takes over from another window, with the scrollback it showed there. */
export interface AdoptedSession {
  session: SessionId;
  scrollback: string;
}

/** What a pane reopened from the last session shows before its shell starts, and the line its history gets. */
export interface RestoredPane {
  preface: string;
  history?: string;
}

/** The addons `applyFont` changes or refits with, per terminal. */
const addons = new WeakMap<Terminal, { fit: FitAddon; ligatures?: LigaturesAddon; find?: FindBar }>();

/** Resolves once everything written to `term` so far has been parsed. */
function written(term: Terminal, data: string | Uint8Array = ""): Promise<void> {
  return new Promise((resolve) => term.write(data, resolve));
}

/** Counts `applyFont` calls per terminal, so a call whose font loaded late doesn't undo a newer one. */
const fontGenerations = new WeakMap<Terminal, number>();

/** A Nerd Font icon (U+F0219), drawn by the bundled symbols font. */
const ICON_SAMPLE = "\u{F0219}";

/**
 * Waits until the font's regular and bold faces and the symbols face are loaded, since xterm measures the font when
 * it changes.
 */
async function loadFont(font: FontSettings): Promise<void> {
  const family = fontFamilyList(font.family);
  await Promise.all([
    document.fonts.load(`${font.weight} ${font.size}px ${family}`),
    document.fonts.load(`${font.weightBold} ${font.size}px ${family}`),
    // A face loads only for text in its unicode-range, so a private-use sample loads the symbols font now. It is named
    // alone: WebKit stops at Geist Mono (no unicode-range, so it "covers" the sample) and never loads the symbols face,
    // and xterm would then cache the icon's fallback width.
    document.fonts.load(`${font.weight} ${font.size}px "${SYMBOLS_FONT_FAMILY}"`, ICON_SAMPLE),
  ]).catch(() => undefined);
}

/**
 * Sets `term`'s font size, line height and letter spacing: the chosen ones, the size changed by the pane's zoom
 * offset `zoom`, then scaled down for a small pane when responsive text is on. The pane is measured against the
 * tiled area, so a pane that fills it keeps the (zoomed) chosen size.
 */
function applySize(term: Terminal, settings: Settings, zoom: number): void {
  const { responsive } = settings;
  const font = { ...settings.font, size: zoomedSize(settings.font.size, zoom) };
  const pane = term.element?.closest<HTMLElement>(".pane");
  const area = pane?.parentElement?.closest<HTMLElement>("#panes");
  const fitted =
    pane && area
      ? responsiveFont(font, responsive, layoutSize(pane), layoutSize(area))
      : { size: font.size, lineHeight: font.lineHeight, letterSpacing: font.letterSpacing };
  if (term.options.fontSize !== fitted.size) term.options.fontSize = fitted.size;
  if (term.options.lineHeight !== fitted.lineHeight) term.options.lineHeight = fitted.lineHeight;
  if (term.options.letterSpacing !== fitted.letterSpacing) term.options.letterSpacing = fitted.letterSpacing;
}

/**
 * `element`'s laid-out size, ignoring transforms: a pane that is still scaling in measures as the size it is settling
 * at, so its first shell starts at the width it keeps (a shell started wider leaves zsh's `%` mark on screen).
 */
function layoutSize(element: HTMLElement): { width: number; height: number } {
  return { width: element.offsetWidth, height: element.offsetHeight };
}

/** Whether the terminal's input has focus. A terminal without focus never blinks its cursor. */
function hasFocus(term: Terminal): boolean {
  return term.textarea !== undefined && term.textarea === document.activeElement;
}

/**
 * Applies the font settings to `term`: family with Geist Mono as fallback, size changed by the pane's zoom offset
 * `zoom`, weights, line height, letter spacing and the ligatures addon on or off, then refits so the shell gets
 * the new size.
 */
export async function applyFont(term: Terminal, settings: Settings, zoom = 0): Promise<void> {
  const { font } = settings;
  const generation = (fontGenerations.get(term) ?? 0) + 1;
  fontGenerations.set(term, generation);
  await loadFont(font);
  // A newer call started while this font loaded; its settings win.
  if (fontGenerations.get(term) !== generation) return;
  term.options.fontFamily = fontFamilyList(font.family);
  // As numbers: xterm takes any number from 1 to 1000, but of strings only "100".."900", and others fall back to normal.
  term.options.fontWeight = font.weight;
  term.options.fontWeightBold = font.weightBold;
  applySize(term, settings, zoom);
  term.options.cursorStyle = settings.cursor.style;
  term.options.cursorBlink = settings.cursor.blink && hasFocus(term);
  // Lowering it drops the oldest lines beyond the new limit.
  term.options.scrollback = settings.behaviour.scrollback;

  const own = addons.get(term);
  if (!own) return;
  if (font.ligatures && !own.ligatures) {
    own.ligatures = new LigaturesAddon();
    term.loadAddon(own.ligatures);
  } else if (!font.ligatures && own.ligatures) {
    own.ligatures.dispose();
    own.ligatures = undefined;
  }
  own.fit.fit();
}

/** Re-reads the theme tokens into the terminal and its search highlights, after the theme setting changed. */
export function refreshTheme(term: Terminal): void {
  term.options.theme = terminalTheme(documentTokens());
  addons.get(term)?.find?.refreshTheme();
}

/**
 * Opens a terminal in `container` connected to a new default shell of its own, started in `cwd` (home folder
 * when absent), styled by `settings()`, which the terminal asks again whenever the system switches light and
 * dark. While the terminal has focus the cursor has the chosen shape (the brick block by default) and blinks if
 * chosen; otherwise it is a steady outline that never blinks, whatever the Blink setting. The shell runs on
 * `backend`; `onSession` hears the id of each shell session the terminal starts, the first and any after the shell
 * exits. `zoom()` is the pane's zoom offset in pixels, added to the font size whenever the terminal refits, and
 * `onExit` hears the exit code each time a shell exits, and `onOutput` is called as each chunk of the shell's output
 * arrives. With `adopt` the terminal starts no shell: it shows the adopted scrollback, then takes over that running
 * session, whose output kept during the move follows, and resizes it so full-screen programs redraw. `onSignal` hears each bell and each notification escape code (OSC 9, OSC 777 `notify`, OSC 99) the
 * shell sends, with its message made safe; an adopted scrollback rings nothing. With `launch` the session runs that
 * program instead of a shell, and a failure to start it rejects (after freeing the terminal) instead of being written
 * into the terminal. With `restore` (a pane reopened from the last session) the terminal first shows its preface,
 * which rings nothing, and its shell starts with the restored line as its newest history entry.
 */
export async function openTerminal(
  backend: Backend,
  container: HTMLElement,
  settings: () => Settings,
  cwd?: string,
  onSession: (id: number) => void = () => {},
  zoom: () => number = () => 0,
  onExit: (code: number) => void = () => {},
  adopt?: AdoptedSession,
  onSignal: (signal: AttentionSignal) => void = () => {},
  launch?: PaneLaunch,
  restore?: RestoredPane,
  onOutput: () => void = () => {},
): Promise<PaneTerminal> {
  // xterm measures the font when it opens, so the font has to be loaded first.
  await loadFont(settings().font);

  const term = new Terminal({
    cursorStyle: settings().cursor.style,
    cursorInactiveStyle: "outline",
    // Blinking starts when the terminal gets focus.
    cursorBlink: false,
    // The ligatures addon uses xterm's proposed character joiner API, and the search addon its decorations.
    allowProposedApi: true,
    // xterm sizes its scrollbar by the overview ruler's width (14 px by default); the fit addon reserves the same.
    // The ruler shows the search matches' marks over the scrollbar.
    overviewRuler: { width: 8 },
    scrollback: settings().behaviour.scrollback,
    // On macOS, Option-drag selects even while a program such as vim or tmux reports the mouse; a plain
    // Option-click still moves the shell cursor.
    macOptionClickForcesSelection: true,
  });
  const fit = new FitAddon();
  term.loadAddon(fit);
  const serializer = new SerializeAddon();
  term.loadAddon(serializer);
  const search = new SearchAddon({ highlightLimit: SEARCH_LIMIT });
  term.loadAddon(search);
  term.open(container);
  // Dead keys and input methods go through tiili, not xterm, which could resend the line's earlier text with them.
  const stopComposition = attachCompositionInput(term);
  // Over the terminal, not beside it: opening the bar changes neither the terminal's size nor its shell's.
  const find = createFindBar(container, term, search, currentPlatform(), () => searchDecorations(documentTokens()));
  addons.set(term, { fit, find });
  const onFocus = () => {
    term.options.cursorBlink = settings().cursor.blink;
  };
  const onBlur = () => {
    term.options.cursorBlink = false;
  };
  term.textarea?.addEventListener("focus", onFocus);
  term.textarea?.addEventListener("blur", onBlur);
  const stopTheme = followSystemTheme(
    (theme) => {
      term.options.theme = theme;
      find.refreshTheme();
    },
    () => settings().theme === "system",
  );
  await applyFont(term, settings(), zoom());

  let session: SessionId | undefined;
  let running = false;

  // Bells and notifications from the shell; not while a moved pane's scrollback is replayed.
  let replaying = false;
  const hear = (signal: AttentionSignal) => {
    if (!replaying) onSignal(signal);
  };
  term.onBell(() => hear({ kind: "bell" }));
  const notification = (parse: (data: string) => string | undefined) => (data: string) => {
    const parsed = parse(data);
    const text = parsed === undefined ? undefined : sanitizeMessage(parsed);
    if (text !== undefined) hear({ kind: "message", text });
    return true;
  };
  term.parser.registerOscHandler(9, notification(parseOsc9));
  term.parser.registerOscHandler(777, notification(parseOsc777));
  term.parser.registerOscHandler(99, notification(parseOsc99));

  // A shell that could not start says so in its own, empty terminal. Errors once something runs there show as a
  // notice instead, so they never land on top of a full-screen program.
  const spawnFailed = (error: unknown) => {
    console.error(error);
    term.write(`\r\n${errorText(error)}\r\n`);
  };
  const lostShell = (error: unknown) => showError("Couldn't reach the pane's shell. It may have stopped.", error);

  const links = attachLinks(term, container, backend, currentPlatform(), () => (running ? session : undefined), (error) =>
    showError("Couldn't open the link.", error),
  );

  // Output drawn but not yet acknowledged; acknowledged in batches so the backend's reader is not held back.
  let pendingAck = 0;
  const output = (bytes: Uint8Array) => {
    onOutput();
    term.write(bytes, () => {
      pendingAck += bytes.length;
      if (pendingAck >= ACK_BATCH && session !== undefined) {
        backend.ack?.(session, pendingAck);
        pendingAck = 0;
      }
    });
  };

  // Exits heard before the terminal knows its session's id, with their codes: a shell can end before `spawn` resolves.
  const earlyExits = new Map<SessionId, number>();
  // Marks the terminal's new session running, or ended at once when its shell already exited.
  const started = (id: SessionId) => {
    session = id;
    const code = earlyExits.get(id);
    earlyExits.clear();
    running = code === undefined;
    onSession(id);
    if (code !== undefined) onExit(code);
  };

  const spawn = async (dir?: string) => {
    started(await backend.spawn(term.rows, term.cols, dir, settings().prompt, output, launch, restore?.history, settings().shell));
  };

  const unlistenExit = await backend.onExit((id, code) => {
    if (session === undefined) {
      earlyExits.set(id, code);
      return;
    }
    if (id !== session) return;
    running = false;
    onExit(code);
  });

  term.onData((data) => {
    if (running) backend.write(session as SessionId, data).catch(lostShell);
  });

  // Re-fit once resizing settles, then tell the shell its size only if it changed. A font change resizes
  // the terminal without resizing its pane, so that schedules a report too.
  const reporter = sizeReporter(
    () => {
      applySize(term, settings(), zoom());
      fit.fit();
      return { rows: term.rows, cols: term.cols };
    },
    ({ rows, cols }) => {
      if (running) backend.resize(session as SessionId, rows, cols).catch(lostShell);
    },
    RESIZE_SETTLE_MS,
  );
  let held = false;
  const schedule = () => {
    if (!held) reporter.schedule();
  };
  const observer = new ResizeObserver(schedule);
  observer.observe(container);
  term.onResize(schedule);

  // Takes over a session moved here from another window. Shrinking it by a row and back sends the program two
  // size changes, so a full-screen one (vim, a coding agent) redraws itself for this terminal.
  const take = async ({ session: id, scrollback }: AdoptedSession) => {
    replaying = true;
    await written(term, scrollback).finally(() => {
      replaying = false;
    });
    started(id);
    if (!running) return;
    await backend.moves?.attach(id, output);
    if (term.rows > 1) await backend.resize(id, term.rows - 1, term.cols);
    await backend.resize(id, term.rows, term.cols);
  };

  const free = () => {
    observer.disconnect();
    reporter.cancel();
    unlistenExit();
    stopTheme();
    stopComposition();
    term.textarea?.removeEventListener("focus", onFocus);
    term.textarea?.removeEventListener("blur", onBlur);
    running = false;
    links.dispose();
    find.dispose();
    term.dispose();
  };

  // The restored scrollback lands before anything the new shell prints.
  if (restore?.preface) {
    replaying = true;
    await written(term, restore.preface).finally(() => {
      replaying = false;
    });
  }
  if (adopt) await take(adopt).catch((error: unknown) => showError("Couldn't take over the moved pane's shell.", error));
  else if (launch) {
    await spawn(cwd).catch((error: unknown) => {
      free();
      throw error;
    });
  } else await spawn(cwd).catch(spawnFailed);

  return {
    term,
    links,
    find,
    cwd: async () => {
      if (!running || session === undefined) return undefined;
      return backend.cwd(session);
    },
    holdSize: () => {
      held = true;
      reporter.cancel();
    },
    refitNow: () => {
      const old = term.options.fontSize ?? 0;
      applySize(term, settings(), zoom());
      fit.fit();
      const now = term.options.fontSize ?? 0;
      return old > 0 && now > 0 ? old / now : 1;
    },
    releaseSize: (refit) => {
      held = false;
      if (refit) reporter.schedule();
    },
    repaint: () => term.refresh(0, term.rows - 1),
    cellSize: () => {
      const screen = term.element?.querySelector(".xterm-screen")?.getBoundingClientRect();
      if (!screen || term.cols <= 0 || term.rows <= 0 || screen.width <= 0) return undefined;
      return { width: screen.width / term.cols, height: screen.height / term.rows };
    },
    serialize: async () => {
      await written(term);
      return serializer.serialize();
    },
    scrollback: async () => {
      await written(term);
      return serializer.serialize({ excludeAltBuffer: true });
    },
    text: async (lines) => {
      await written(term);
      return paneText(term.buffer.active, term.rows, lines);
    },
    session: () => (running ? session : undefined),
    output,
    detach: () => {
      session = undefined;
      free();
    },
    dispose: async () => {
      const ended = session;
      session = undefined;
      free();
      if (ended !== undefined) await backend.close(ended);
    },
  };
}
