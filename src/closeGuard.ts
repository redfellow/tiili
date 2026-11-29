import type { ConfirmClose } from "./settings";

/** What is about to close: one pane, a tab, a window, or the whole app (quitting). */
export type CloseKind = "pane" | "tab" | "window" | "app";

/** A close that may ask first: what closes, how many panes go with it, and what keeps each busy one busy. */
export interface CloseAsk {
  kind: CloseKind;
  panes: number;
  /** One entry per busy pane: its command line, else its program's name. */
  busy: string[];
}

/** A busy program's name longer than this is cut short in the dialog. */
const MAX_NAME = 60;
/** At most this many programs are named; the rest are counted. */
const MAX_NAMED = 3;

/**
 * Whether closing asks first with the `setting` "Confirm closing": never with `never` or when nothing closes;
 * always with `always`; with `busy`, when a pane runs something, or for a tab of more than one pane.
 */
export function asksBeforeClose(setting: ConfirmClose, ask: CloseAsk): boolean {
  if (setting === "never" || ask.panes === 0) return false;
  if (setting === "always") return true;
  return ask.busy.length > 0 || (ask.kind === "tab" && ask.panes > 1);
}

/** `name` on one line and at most {@link MAX_NAME} characters, cut with an ellipsis. */
export function shortName(name: string): string {
  const line = name.replace(/\s+/g, " ").trim();
  return line.length > MAX_NAME ? `${line.slice(0, MAX_NAME - 1).trimEnd()}…` : line;
}

/** `names` once each, as a phrase: "a", "a and b", "a, b and c", "a, b, c and 2 more". */
export function namesPhrase(names: string[]): string {
  const unique = [...new Set(names.map(shortName))];
  const named = unique.slice(0, MAX_NAMED);
  const rest = unique.length - named.length;
  if (rest > 0) return `${named.join(", ")} and ${rest} more`;
  if (named.length <= 1) return named[0] ?? "";
  return `${named.slice(0, -1).join(", ")} and ${named[named.length - 1]}`;
}

/** The close dialog's words: its title, its lines and its Close button. */
export interface CloseWording {
  title: string;
  lines: string[];
  button: string;
}

const WHERE: Record<CloseKind, string> = { pane: " in this pane", tab: " in this tab", window: " in this window", app: "" };
const TITLE: Record<CloseKind, string> = {
  pane: "Close this pane?",
  tab: "Close this tab?",
  window: "Close this window?",
  app: "Quit tiili?",
};
const BUTTON: Record<CloseKind, string> = { pane: "Close Pane", tab: "Close Tab", window: "Close Window", app: "Quit" };

/** What closing ends: the pane's shell, the tab's or window's panes, or every window. */
function endsLine(ask: CloseAsk): string {
  if (ask.kind === "pane") return "Its shell ends.";
  if (ask.kind === "app") return "Every window closes, and their shells end.";
  return ask.panes === 1 ? "Its pane closes, and its shell ends." : `Its ${ask.panes} panes close, and their shells end.`;
}

/** The dialog's words for `ask`: what still runs, by name, then what closing ends. */
export function closeWording(ask: CloseAsk): CloseWording {
  const lines: string[] = [];
  if (ask.busy.length > 0) {
    const phrase = namesPhrase(ask.busy);
    const one = new Set(ask.busy.map(shortName)).size === 1;
    lines.push(`${phrase} ${one ? "is" : "are"} still running${WHERE[ask.kind]}.`);
  }
  lines.push(endsLine(ask));
  return { title: TITLE[ask.kind], lines, button: BUTTON[ask.kind] };
}
