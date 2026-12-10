import { Channel, invoke } from "@tauri-apps/api/core";
import { emitTo } from "@tauri-apps/api/event";
import { Menu } from "@tauri-apps/api/menu";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { readText, writeText } from "@tauri-apps/plugin-clipboard-manager";
import { message } from "@tauri-apps/plugin-dialog";
import type { AttentionMark } from "./attention";
import { fromBase64 } from "./base64";
import type { Backend, BusyEverywhere, MenuItem, MovePayload, ResumeCommand, RunningCommand, SessionId, UnsavedChoice } from "./backend";
import { noteListeners, type NotesChanged } from "./heynoteStore";
import type { IntegrationOutcome, IntegrationStatus } from "./integrations";
import { currentPlatform, type Platform } from "./keymap";
import type { Restored } from "./session";
import { chordAccelerator, chordText } from "./shortcutSheet";

type NativeItem =
  | { item: "Separator" }
  | { id: string; text: string; action: () => void; accelerator?: string }
  | { id: string; text: string; items: NativeItem[] };

/**
 * `items` as Tauri menu options, each with an id unique in the menu (`prefix` and its place) and its shortcut. macOS
 * and Windows show an accelerator beside the item; a GTK menu that pops up shows none, so on Linux the shortcut goes
 * in the item's text. A popped-up menu's accelerators act only while it is open.
 */
export function nativeItems(items: MenuItem[], platform: Platform, prefix = "item"): NativeItem[] {
  return items.map((item, index) => {
    const id = `${prefix}-${index}`;
    if ("separator" in item) return { item: "Separator" as const };
    if ("items" in item) return { id, text: item.label, items: nativeItems(item.items, platform, id) };
    const action = () => item.action();
    if (!item.accelerator) return { id, text: item.label, action };
    if (platform === "linux") return { id, text: `${item.label} (${chordText(item.accelerator, platform)})`, action };
    return { id, text: item.label, action, accelerator: chordAccelerator(item.accelerator) };
  });
}

/** The unsaved settings question's buttons: Save, Discard and Cancel (keep editing). */
const UNSAVED_BUTTONS = { yes: "Save", no: "Discard", cancel: "Cancel" } as const;

/**
 * The choice a message box answer means: its custom button's label, or the Yes / No it stands in for; anything else,
 * the box dismissed included, keeps editing.
 */
export function unsavedChoice(answer: string): UnsavedChoice {
  if (answer === UNSAVED_BUTTONS.yes || answer === "Yes") return "save";
  if (answer === UNSAVED_BUTTONS.no || answer === "No") return "discard";
  return "keep";
}

/** The Tauri app's backend: PTY commands, the clipboard plugin, native menus and the settings file. */
export function tauriBackend(): Backend {
  // Listening on this window, not app-wide: events the core sends another window must not reach this one.
  const listen = <T>(name: string, handler: (event: { payload: T }) => void) =>
    getCurrentWebviewWindow().listen<T>(name, handler);
  // One app event listener for all of this window's Heynote panes, started with the first that subscribes.
  const notesChanged = noteListeners();
  let listening: Promise<unknown> | undefined;
  return {
    nativeMenus: currentPlatform() === "macos",
    spawn: (rows, cols, cwd, prompt, onOutput, launch, history, shell) => {
      const output = new Channel<string>();
      output.onmessage = (piece) => onOutput(fromBase64(piece));
      return invoke<number>("pty_spawn", {
        rows,
        cols,
        cwd,
        prompt,
        onOutput: output,
        command: launch?.command ?? null,
        path: launch?.path ?? null,
        history: history ?? null,
        shell: shell?.trim() || null,
      });
    },
    installedShells: () => invoke("shells_installed"),
    checkShell: (path) => invoke("shells_check", { path }),
    setPrompt: (prompt) => invoke("pty_set_prompt", { prompt }),
    setHighlight: (colour) => invoke("pty_set_highlight", { colour }),
    write: (id, data) => invoke("pty_write", { id, data }),
    resize: (id, rows, cols) => invoke("pty_resize", { id, rows, cols }),
    close: (id) => invoke("pty_close", { id }),
    ack: (id, bytes) => {
      invoke("pty_ack", { id, bytes }).catch(() => undefined);
    },
    cwd: async (id) => (await invoke<string | null>("pty_cwd", { id })) ?? undefined,
    onExit: (callback) =>
      listen<{ id: number; code: number }>("pty-exit", (event) => callback(event.payload.id, event.payload.code)),
    readClipboard: () => readText(),
    writeClipboard: (text) => writeText(text),
    openLink: (uri, confirmed) => invoke("link_open", { uri, confirmed }),
    resolvePaths: (id, candidates) => invoke("path_resolve", { paneId: id, candidates }),
    openPath: (abs) => invoke("path_open", { abs }),
    revealPath: (abs) => invoke("path_reveal", { abs }),
    contextMenu: async (items) => {
      const menu = await Menu.new({ items: nativeItems(items, currentPlatform()) });
      return async (event) => {
        event.preventDefault();
        await menu.popup();
      };
    },
    onAppEvent: async (name, callback) => {
      await listen(name, (event) => callback(event.payload as Parameters<typeof callback>[0]));
    },
    loadSettings: () => invoke("settings_load"),
    saveSettings: (value) => invoke("settings_save", { value }),
    confirmUnsaved: async () =>
      unsavedChoice(await message("You have unsaved settings changes.", {
        title: "Settings",
        kind: "warning",
        buttons: UNSAVED_BUTTONS,
      })),
    setAppIcon: (choice) => invoke("app_icon_set", { choice }),
    notes: {
      load: () => invoke("heynote_load"),
      write: (path, content, origin) => invoke("heynote_write", { path, content, origin }),
      remove: (path, origin) => invoke("heynote_remove", { path, origin }),
      move: (from, to, origin) => invoke("heynote_move", { from, to, origin }),
      mkdir: (path, origin) => invoke("heynote_mkdir", { path, origin }),
      rmdir: (path, origin) => invoke("heynote_rmdir", { path, origin }),
      saveState: (state) => invoke("heynote_save_state", { state }),
      subscribe: (listener) => {
        listening ??= listen<NotesChanged>("heynote-notes-changed", (event) => notesChanged.notify(event.payload));
        return notesChanged.subscribe(listener);
      },
    },
    setTitle: (title) => getCurrentWindow().setTitle(title),
    reportVisibility: (hidden) => invoke("window_visibility", { hidden }),
    closeWindow: () => getCurrentWindow().close(),
    newWindow: (cwd) => invoke("window_new", { cwd }),
    moves: {
      detach: (id) => invoke("pty_detach", { id }),
      attach: (id, onOutput) => {
        const output = new Channel<string>();
        output.onmessage = (piece) => onOutput(fromBase64(piece));
        return invoke("pty_attach", { id, onOutput: output });
      },
      list: () => invoke("window_list"),
      setName: (name) => invoke("window_set_name", { name }),
      move: (target, payload) => invoke("pane_move", { target: target ?? null, payload }),
      take: async (token) => (await invoke<MovePayload | null>("pane_move_take", { token })) ?? undefined,
    },
    attention: {
      mark: (id, message, title) => invoke("attention_mark", { id, message: message ?? null, title }),
      clear: (id) => invoke("attention_clear", { id }),
      next: () => invoke("attention_next"),
      list: () => invoke<AttentionMark[]>("attention_list"),
    },
    settingsWindows: {
      open: () => invoke("settings_open"),
      preview: (owner, settings) => emitTo(owner, "settings-preview", settings),
      onCloseRequested: async (handler) => {
        await getCurrentWindow().onCloseRequested(async (event) => {
          if (!(await handler())) event.preventDefault();
        });
      },
    },
    paneControl: {
      done: (requestId, result) =>
        invoke("pane_open_done", {
          requestId,
          pane: "pane" in result ? result.pane : null,
          error: "error" in result ? result.error : null,
        }),
      closed: (requestId, error) => invoke("pane_close_done", { requestId, error: error ?? null }),
      minimized: (requestId, error) => invoke("pane_minimize_done", { requestId, error: error ?? null }),
      setOrder: (tabs, minimized, focusedPane) => invoke("pane_order_set", { tabs, minimized, focusedPane }),
      read: (requestId, result) =>
        invoke("pane_read_done", {
          requestId,
          text: "text" in result ? result.text : null,
          error: "error" in result ? result.error : null,
        }),
      share: (id, shared) => invoke("pane_share_set", { id, shared }),
      shares: () => invoke<SessionId[]>("pane_shares_list"),
    },
    session: {
      load: async () => (await invoke<Restored | null>("session_load")) ?? undefined,
      update: (tabState) => invoke("session_update", { tabState }),
      saveScrollback: (paneId, text) => invoke("session_save_scrollback", { paneId, text }),
      clearScrollback: () => invoke("session_clear_scrollback"),
      flushed: () => invoke("session_flushed"),
      running: async (id) => {
        const running = await invoke<{
          command: string | null;
          program: string | null;
          resume: ResumeCommand | null;
        }>("pty_running", { id });
        const result: RunningCommand = {};
        if (running.command) result.command = running.command;
        if (running.program) result.program = running.program;
        if (running.resume) result.resume = running.resume;
        return result;
      },
    },
    closing: {
      busy: (ids) => invoke<(string | null)[]>("pty_busy", { ids }),
      busyEverywhere: () => invoke<BusyEverywhere>("pty_busy_everywhere"),
      listen: () => invoke("close_guard_listen"),
      confirmed: (kind) => invoke("close_confirmed", { kind }),
    },
    integrations: {
      status: () => invoke<IntegrationStatus[]>("integrations_status"),
      apply: (changes) => invoke<IntegrationOutcome[]>("integrations_apply", { changes }),
    },
  };
}
