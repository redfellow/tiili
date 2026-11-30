/**
 * Notices: short messages in a strip at the bottom of the window, outside the panes, so an error never lands in a
 * pane's terminal (on top of a full-screen program such as vim) or only in the console. A notice never takes the
 * keyboard from the focused pane. Info notices go after {@link INFO_MS}, errors after {@link ERROR_MS} or when
 * dismissed; the pointer over a notice holds it. The same message again replaces the one showing rather than stacking,
 * and at most {@link MAX_NOTICES} show, the oldest giving way.
 */

export type NoticeKind = "info" | "error";

export interface Notice {
  readonly id: number;
  readonly kind: NoticeKind;
  /** The plain-language message shown. */
  readonly message: string;
  /** The raw error, shown as the notice's tooltip; empty when there is none. */
  readonly detail: string;
}

/** How long an info notice shows, in milliseconds. */
export const INFO_MS = 5000;
/** How long an error notice shows unless dismissed first, in milliseconds. */
export const ERROR_MS = 10000;
/** The most notices shown at once. */
export const MAX_NOTICES = 3;

/** How long a notice of `kind` shows. */
export function noticeDuration(kind: NoticeKind): number {
  return kind === "error" ? ERROR_MS : INFO_MS;
}

/** The text of `error` for a tooltip and comparison: an Error's message, else the value as a string. */
export function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error === undefined || error === null) return "";
  return String(error);
}

const NOT_ALLOWED = /not ?allowed|permission|denied/i;

/** What a failed copy, paste or select-all says, in plain words, from the action and its error. */
export function clipboardFailureMessage(action: "copy" | "paste" | "selectAll", error: unknown): string {
  const refused = NOT_ALLOWED.test(errorText(error)) || (error instanceof Error && error.name === "NotAllowedError");
  if (action === "paste") {
    return refused
      ? "Couldn't paste: tiili isn't allowed to read the clipboard."
      : "Couldn't paste: the clipboard is empty or not text.";
  }
  if (action === "copy") {
    return refused ? "Couldn't copy: tiili isn't allowed to use the clipboard." : "Couldn't copy to the clipboard.";
  }
  return "Couldn't select everything in the pane.";
}

/**
 * The notices showing, newest last, without timers or a page: {@link push} adds one (or replaces the same message),
 * returning those that gave way, and {@link remove} takes one away.
 */
export class NoticeQueue {
  private notices: Notice[] = [];
  private nextId = 1;

  constructor(private readonly max = MAX_NOTICES) {}

  /** The notices showing, oldest first. */
  list(): readonly Notice[] {
    return this.notices;
  }

  /**
   * Shows `message`. One of the same kind and message already showing is replaced by the new one, which goes last
   * with a fresh id; past the limit the oldest give way. Returns the new notice and those it put out.
   */
  push(kind: NoticeKind, message: string, detail = ""): { notice: Notice; removed: Notice[] } {
    const removed = this.notices.filter((n) => n.kind === kind && n.message === message);
    const kept = this.notices.filter((n) => !removed.includes(n));
    const notice: Notice = { id: this.nextId++, kind, message, detail };
    kept.push(notice);
    while (kept.length > this.max) removed.push(kept.shift() as Notice);
    this.notices = kept;
    return { notice, removed };
  }

  /** Takes notice `id` away; false when it was not showing. */
  remove(id: number): boolean {
    const before = this.notices.length;
    this.notices = this.notices.filter((n) => n.id !== id);
    return this.notices.length !== before;
  }
}

const queue = new NoticeQueue();
const shown = new Map<number, { element: HTMLElement; timer?: ReturnType<typeof setTimeout> }>();
let strip: HTMLElement | undefined;

/** The strip the notices show in, made on first use; in the top layer where the page supports popovers. */
function stripElement(): HTMLElement {
  if (strip?.isConnected) return strip;
  strip = document.createElement("div");
  strip.className = "notices";
  const popover = typeof strip.showPopover === "function";
  if (popover) strip.popover = "manual";
  document.body.append(strip);
  if (popover) strip.showPopover();
  return strip;
}

function dismiss(id: number): void {
  queue.remove(id);
  const entry = shown.get(id);
  if (!entry) return;
  clearTimeout(entry.timer);
  entry.element.remove();
  shown.delete(id);
}

function startTimer(notice: Notice): void {
  const entry = shown.get(notice.id);
  if (!entry) return;
  clearTimeout(entry.timer);
  entry.timer = setTimeout(() => dismiss(notice.id), noticeDuration(notice.kind));
}

function render(notice: Notice): HTMLElement {
  const element = document.createElement("div");
  element.className = "notice";
  element.dataset.kind = notice.kind;
  // An error interrupts a screen reader; info waits its turn.
  element.setAttribute("role", notice.kind === "error" ? "alert" : "status");
  if (notice.detail) element.title = notice.detail;
  const text = document.createElement("span");
  text.className = "notice-text";
  text.textContent = notice.message;
  const close = document.createElement("button");
  close.type = "button";
  close.className = "notice-close";
  close.setAttribute("aria-label", "Dismiss");
  close.textContent = "×";
  // Not a keyboard target, and a click leaves the keyboard in the focused pane.
  close.tabIndex = -1;
  close.addEventListener("mousedown", (event) => event.preventDefault());
  close.addEventListener("click", () => dismiss(notice.id));
  element.append(text, close);
  // The pointer over a notice holds it, so it can be read.
  element.addEventListener("mouseenter", () => clearTimeout(shown.get(notice.id)?.timer));
  element.addEventListener("mouseleave", () => startTimer(notice));
  return element;
}

/** Shows `message` as a notice of `kind` (info by default), with `detail` as its tooltip. */
export function notify(message: string, kind: NoticeKind = "info", detail = ""): void {
  const { notice, removed } = queue.push(kind, message, detail);
  for (const old of removed) dismiss(old.id);
  const element = render(notice);
  shown.set(notice.id, { element });
  stripElement().append(element);
  startTimer(notice);
}

/** Shows `message` as an error notice, with `error` as its tooltip, and logs `error` to the console. */
export function showError(message: string, error?: unknown): void {
  if (error !== undefined) console.error(error);
  notify(message, "error", errorText(error));
}
