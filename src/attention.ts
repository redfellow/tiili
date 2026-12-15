/**
 * Attention signals: what a terminal pane hears that means "this pane needs you" (the bell and the notification
 * escape codes), how a message is made safe to show, and the per-pane gate that merges and rate-limits signals.
 * Pure, so it tests without a terminal.
 */

import type { Terminal } from "@xterm/xterm";

/** A report longer than this many UTF-8 bytes is ignored whole. */
export const MAX_MESSAGE_BYTES = 4096;
/** Minimum time between new marks from one pane, in milliseconds. */
export const RATE_LIMIT_MS = 2000;

/** One attention signal: a bell, or a notification with its (sanitised) message text. */
export type AttentionSignal = { kind: "bell" } | { kind: "message"; text: string };

/** The event `attention-changed` carries: every marked session, oldest first, with its message. */
export interface AttentionMark {
  session: number;
  message: string | null;
}

/** Event sent to every window when the marked panes change; its payload is `{ marks: AttentionMark[] }`. */
export const ATTENTION_CHANGED_EVENT = "attention-changed";
/** Event sent to the window that is to focus a marked pane; its payload is the session. */
export const ATTENTION_FOCUS_EVENT = "attention-focus";

/**
 * The message of an OSC 9 report (`ESC ] 9 ; <data>`), or undefined for ConEmu's numbered codes such as `9;4;…`
 * (progress) and `9;9;…` (folder), which are not notifications.
 */
export function parseOsc9(data: string): string | undefined {
  if (/^\d+(;|$)/.test(data)) return undefined;
  return data;
}

/** The message of an OSC 777 `notify;<title>;<body>` report, or undefined for any other OSC 777. */
export function parseOsc777(data: string): string | undefined {
  const [kind, title = "", ...rest] = data.split(";");
  if (kind !== "notify") return undefined;
  const body = rest.join(";");
  return title && body ? `${title}: ${body}` : title || body;
}

/** Decodes base64 `text` as UTF-8, or undefined when it is invalid or too long. */
function fromBase64(text: string, limit = Infinity, decoder?: TextDecoder): string | undefined {
  try {
    const raw = atob(text);
    if (raw.length > limit) return undefined;
    return (decoder ?? new TextDecoder()).decode(Uint8Array.from(raw, (c) => c.charCodeAt(0)));
  } catch {
    return undefined;
  }
}

/**
 * The message of a basic OSC 99 report (`ESC ] 99 ; <metadata> ; <payload>`, kitty's notifications), or undefined
 * for what is not a whole title or body: chunks still to be continued (`d=0`), queries and other payload types.
 */
export function parseOsc99(data: string): string | undefined {
  const split = data.indexOf(";");
  if (split < 0) return undefined;
  const meta = new Map<string, string>();
  for (const pair of data.slice(0, split).split(":")) {
    const eq = pair.indexOf("=");
    if (eq > 0) meta.set(pair.slice(0, eq), pair.slice(eq + 1));
  }
  if (meta.get("d") === "0") return undefined;
  const payload = meta.get("p") ?? "title";
  if (payload !== "title" && payload !== "body") return undefined;
  const text = data.slice(split + 1);
  return meta.get("e") === "1" ? fromBase64(text) : text;
}

const strictUtf8 = new TextDecoder("utf-8", { fatal: true });
const utf8 = new TextEncoder();
// eslint-disable-next-line no-control-regex
const messageControls = /[\u0000-\u001f\u007f-\u009f]/g;

/** Attention subset of OSC 7501: a blocked report becomes a message, without tracking program status records. */
export function parseOsc7501(data: string): string | undefined {
  // The protocol caps the whole sequence at 4096 bytes, including the 9-byte OSC prefix and ST.
  const limit = MAX_MESSAGE_BYTES - 9;
  if (data.length > limit || utf8.encode(data).length > limit) return undefined;
  let state: string | undefined;
  let msg: string | undefined;
  for (const pair of data.split(":")) {
    const field = /^\s*(state|msg)\s*=\s*([A-Za-z0-9_.,+/=-]*)\s*$/.exec(pair);
    if (field?.[1] === "state") state = field[2];
    if (field?.[1] === "msg") msg = field[2];
  }
  if (state !== "blocked") return undefined;
  if (!msg) return "Waiting for input";
  if (msg.length > 2732) return undefined;
  const text = fromBase64(msg, 2048, strictUtf8);
  if (text === undefined || text.replace(messageControls, "") !== text) return undefined;
  return text.trim() || "Waiting for input";
}

/**
 * `text` made safe to show as plain text: control characters (C0, DEL and C1) removed and the ends trimmed.
 * Undefined when the report is over `MAX_MESSAGE_BYTES` bytes, which is then ignored.
 */
export function sanitizeMessage(text: string): string | undefined {
  if (utf8.encode(text).length > MAX_MESSAGE_BYTES) return undefined;
  return text.replace(messageControls, "").trim();
}

/** Sends the terminal's attention signals with messages made safe for display. */
export function listenForAttention(term: Pick<Terminal, "onBell" | "parser">, hear: (signal: AttentionSignal) => void): void {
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
  term.parser.registerOscHandler(7501, notification(parseOsc7501));
}

/**
 * The signal a `tiili attention` request makes: a notification with `message` made safe as an OSC 9 report's is, or
 * undefined when the message is too long to show.
 */
export function requestedSignal(message: string): AttentionSignal | undefined {
  const text = sanitizeMessage(message);
  return text === undefined ? undefined : { kind: "message", text };
}

/** What the gate makes of a signal: a new mark (with its message, if any), a message for the mark just made, or nothing. */
export type GateResult =
  | { action: "mark"; message?: string }
  | { action: "message"; message: string }
  | undefined;

/** Rate-limits new marks, but lets the first message upgrade a bare mark even if the two signals are spaced apart. */
export class AttentionGate {
  private last: { at: number; hasMessage: boolean } | undefined;
  private lastFocusedSound = -Infinity;

  /** Rate-limits focused sounds without consuming the next unfocused mark. */
  soundWhileFocused(signal: AttentionSignal, now: number): boolean {
    if (signal.kind !== "message" || signal.text === "" || now - this.lastFocusedSound < RATE_LIMIT_MS) return false;
    this.lastFocusedSound = now;
    return true;
  }

  /** Passes `signal`, heard at `now` milliseconds, through the gate. */
  signal(signal: AttentionSignal, now: number): GateResult {
    const message = signal.kind === "message" && signal.text !== "" ? signal.text : undefined;
    const last = this.last;
    if (last && now - last.at < RATE_LIMIT_MS) {
      if (!last.hasMessage && message !== undefined) {
        last.hasMessage = true;
        return { action: "message", message };
      }
      return undefined;
    }
    this.last = { at: now, hasMessage: message !== undefined };
    return message === undefined ? { action: "mark" } : { action: "mark", message };
  }
}
