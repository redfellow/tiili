import type { Terminal } from "@xterm/xterm";

/**
 * Dead keys and input methods (IMEs), handled by tiili instead of xterm.
 *
 * xterm keeps the text typed on a line in its hidden textarea and, when a composition ends, sends the textarea from
 * where the composition started to its end. WebKitGTK also leaves each typed letter in that textarea and, on Wayland,
 * the recorded start can be stale, so a dead key after other text sent part of the line again: on a Finnish keyboard
 * AltGr+¨ then space after `nano ` sent `nano ~~ ` and later tildes on the line repeated the ones before them.
 *
 * WebKitGTK 2.50 (the AppImage's) sends a Wayland dead key as an `insertFromComposition` and a `compositionend` with no
 * `compositionstart`, so xterm sent the new text from its keyCode 229 handler and then, from its default start of 0, the
 * whole textarea again.
 *
 * Here the committed text is taken from the input events themselves (`insertText` after the composition,
 * `insertFromComposition`, or the `compositionend` data when neither follows), and xterm never sees the composition's
 * keys, its end or its commit. The textarea is emptied whenever no composition is running, so there is no old text left to resend.
 *
 * xterm also takes every AltGr press for a dead key still waiting for its character, and drops the next key that types
 * no character (Backspace, an arrow, Enter) unless a character reached it first. A dead key's character never does, so
 * the first Backspace after `~` did nothing; that wait is ended whenever tiili sends composed text.
 */

/** The parts of a DOM event this file reads. */
export type CompositionEventInfo =
  | { type: "keydown"; keyCode: number; isComposing: boolean }
  | { type: "compositionstart" }
  | { type: "compositionupdate" }
  | { type: "compositionend"; data: string }
  | { type: "input"; inputType: string; data: string | null; isComposing: boolean }
  /** The timer started after a `compositionend` ran out. */
  | { type: "flush" };

export interface CompositionStep {
  /** Keep the event from xterm. */
  stop: boolean;
  /** Text to send to the shell. */
  send?: string;
  /** Empty xterm's textarea after this event. */
  clear?: boolean;
  /** Start the flush timer. */
  schedule?: boolean;
}

/** The keyCode browsers give a key that an input method takes. */
const IME_KEY_CODE = 229;

const INSERTS = new Set(["insertText", "insertFromComposition", "insertReplacementText"]);

/** The state machine; DOM-free so it can be tested with recorded event sequences. */
export class CompositionInput {
  private composing = false;
  /** The last keydown went to the input method, so the text it inserts is the shell's. */
  private imeKey = false;
  /** Data of a `compositionend` not yet sent, waiting for an `insertText` that may replace it; null when none. */
  private ended: string | null = null;
  /** Text the flush timer just sent: an `insertText` of the same text right after it is the same commit. */
  private flushed: string | null = null;

  step(event: CompositionEventInfo): CompositionStep {
    switch (event.type) {
      case "keydown": {
        if (this.composing || event.isComposing || event.keyCode === IME_KEY_CODE) {
          // A pending commit waits: WebKitGTK's insertText for it comes after this keydown.
          this.imeKey = true;
          return { stop: true };
        }
        const pending = this.takeEnded();
        this.imeKey = false;
        this.flushed = null;
        return { stop: false, send: pending };
      }
      case "compositionstart": {
        const pending = this.takeEnded();
        this.composing = true;
        this.flushed = null;
        return { stop: true, send: pending };
      }
      case "compositionupdate":
        return { stop: true };
      case "compositionend":
        this.composing = false;
        // A compositionend without data keeps the text an insertFromComposition before it carried.
        this.ended = event.data || this.ended || "";
        this.flushed = null;
        return { stop: true, schedule: true };
      case "input": {
        if (event.inputType === "insertFromComposition" && event.data) {
          // The composed text, before its compositionend; WebKitGTK 2.50 on Wayland sends it with no compositionstart.
          this.ended = event.data;
          return { stop: true };
        }
        if (this.composing || event.isComposing || event.inputType.includes("Composition")) return { stop: true };
        if (INSERTS.has(event.inputType) && event.data) {
          if (this.flushed !== null && event.data === this.flushed) {
            this.flushed = null;
            return { stop: true, clear: true };
          }
          if (this.ended !== null || this.imeKey) {
            // The insertText carries the commit that compositionend may also have; different text is the next key's.
            const pending = this.takeEnded();
            this.imeKey = false;
            const send = pending !== undefined && pending !== event.data ? pending + event.data : event.data;
            return { stop: true, send, clear: true };
          }
          // A key xterm already sent on keydown or keypress, or text with no key (an emoji picker): xterm's.
          return { stop: false, clear: true };
        }
        if (event.inputType === "deleteContentBackward" && this.imeKey) {
          this.imeKey = false;
          return { stop: true, send: "\x7f", clear: true };
        }
        return { stop: false, clear: true };
      }
      case "flush": {
        const pending = this.takeEnded();
        this.flushed = pending ?? null;
        return { stop: false, send: pending, clear: pending !== undefined };
      }
    }
  }

  /** The pending `compositionend` data to send now, or undefined when there is none or it was empty. */
  private takeEnded(): string | undefined {
    const pending = this.ended;
    this.ended = null;
    return pending ? pending : undefined;
  }

  get isComposing(): boolean {
    return this.composing;
  }
}

/** xterm's composition helper, reached privately so its preview of the composed text can stay. */
interface XtermCompositionHelper {
  _isComposing: boolean;
  _isSendingComposition: boolean;
  _compositionView: HTMLElement;
}

/** The private parts of xterm's core this file touches. */
interface XtermCore {
  _compositionHelper?: Partial<XtermCompositionHelper>;
  _unprocessedDeadKey?: boolean;
}

function xtermCore(term: Terminal): XtermCore | undefined {
  return (term as unknown as { _core?: XtermCore })._core;
}

function compositionHelper(term: Terminal): XtermCompositionHelper | undefined {
  const helper = xtermCore(term)?._compositionHelper;
  if (helper && typeof helper._isComposing === "boolean" && helper._compositionView instanceof HTMLElement) {
    return helper as XtermCompositionHelper;
  }
  return undefined;
}

/**
 * Puts tiili's composition handling in front of xterm's on an opened terminal. Returns the function that removes it.
 * The listeners are on the terminal's element in the capture phase, so they run before xterm's on its textarea.
 */
export function attachCompositionInput(term: Terminal): () => void {
  const textarea = term.textarea;
  const root = term.element;
  if (!textarea || !root) return () => undefined;
  const machine = new CompositionInput();
  // With the helper found, xterm still shows the composed text at the cursor while the composition runs; tiili ends
  // its composition itself, so xterm never sends it.
  const helper = compositionHelper(term);
  let timer: ReturnType<typeof setTimeout> | undefined;

  const apply = (step: CompositionStep, event?: Event) => {
    if (step.stop && event) event.stopImmediatePropagation();
    if (step.send) {
      term.input(step.send, true);
      const core = xtermCore(term);
      if (core && typeof core._unprocessedDeadKey === "boolean") core._unprocessedDeadKey = false;
    }
    if (step.clear && !machine.isComposing) textarea.value = "";
    if (step.schedule) {
      clearTimeout(timer);
      timer = setTimeout(() => apply(machine.step({ type: "flush" })), 0);
    }
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.target !== textarea) return;
    apply(machine.step({ type: "keydown", keyCode: event.keyCode, isComposing: event.isComposing }), event);
  };
  const onComposition = (event: CompositionEvent) => {
    if (event.target !== textarea) return;
    const type = event.type as "compositionstart" | "compositionupdate" | "compositionend";
    const step = machine.step(type === "compositionend" ? { type, data: event.data ?? "" } : { type });
    if (type === "compositionend") {
      if (helper) {
        helper._isComposing = false;
        helper._isSendingComposition = false;
        helper._compositionView.classList.remove("active");
      }
      apply(step, event);
    } else {
      // xterm previews the composition from these two; without its helper it would also send it, so it gets none.
      apply({ ...step, stop: !helper }, event);
    }
  };
  const onInput = (event: Event) => {
    if (event.target !== textarea) return;
    const input = event as InputEvent;
    apply(
      machine.step({
        type: "input",
        inputType: input.inputType ?? "",
        data: input.data ?? null,
        isComposing: input.isComposing ?? false,
      }),
      event,
    );
  };

  root.addEventListener("keydown", onKeyDown, true);
  root.addEventListener("compositionstart", onComposition as EventListener, true);
  root.addEventListener("compositionupdate", onComposition as EventListener, true);
  root.addEventListener("compositionend", onComposition as EventListener, true);
  root.addEventListener("input", onInput, true);
  return () => {
    clearTimeout(timer);
    root.removeEventListener("keydown", onKeyDown, true);
    root.removeEventListener("compositionstart", onComposition as EventListener, true);
    root.removeEventListener("compositionupdate", onComposition as EventListener, true);
    root.removeEventListener("compositionend", onComposition as EventListener, true);
    root.removeEventListener("input", onInput, true);
  };
}
