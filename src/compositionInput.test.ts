// @harvaaja-test-tier: fast
import { describe, expect, it } from "vitest";
import { CompositionInput, type CompositionEventInfo } from "./compositionInput";

const key = (keyCode: number, isComposing = false): CompositionEventInfo => ({ type: "keydown", keyCode, isComposing });
const input = (inputType: string, data: string | null, isComposing = false): CompositionEventInfo => ({
  type: "input",
  inputType,
  data,
  isComposing,
});
const start: CompositionEventInfo = { type: "compositionstart" };
const update: CompositionEventInfo = { type: "compositionupdate" };
const end = (data: string): CompositionEventInfo => ({ type: "compositionend", data });
const flush: CompositionEventInfo = { type: "flush" };

/** A letter xterm sends itself on keypress; WebKitGTK still inserts it into the textarea. */
const letter = (char: string): CompositionEventInfo[] => [key(char.toUpperCase().charCodeAt(0)), input("insertText", char)];

/** AltGr+¨ then a key on a Finnish keyboard, as WebKitGTK reported it on Wayland and X11. */
const deadTilde = (committed: string): CompositionEventInfo[] => [
  key(0), // AltGraph
  key(229),
  start,
  update,
  input("insertCompositionText", "~", true),
  key(229, true),
  input("deleteCompositionText", null, true),
  end(""),
  key(229),
  input("insertText", committed),
];

/** What tiili sends, and which events reach xterm, for a sequence (flush runs where the sequence has it). */
function run(events: CompositionEventInfo[]): { sent: string[]; toXterm: string[] } {
  const machine = new CompositionInput();
  const sent: string[] = [];
  const toXterm: string[] = [];
  for (const event of events) {
    const step = machine.step(event);
    if (step.send) sent.push(step.send);
    if (!step.stop && event.type !== "flush") toXterm.push(event.type === "input" ? `input:${event.data}` : event.type);
  }
  return { sent, toXterm };
}

describe("CompositionInput", () => {
  it("sends a dead tilde once after other text on the line (the WebKitGTK sequence)", () => {
    const events = [...letter("n"), ...letter("a"), ...deadTilde("~"), flush, ...letter("x"), ...deadTilde("ñ"), flush];
    const { sent, toXterm } = run(events);
    expect(sent).toEqual(["~", "ñ"]);
    // xterm sends the plain letters itself and sees none of the composition.
    expect(toXterm).toEqual(["keydown", "input:n", "keydown", "input:a", "keydown", "keydown", "input:x", "keydown"]);
  });

  it("sends a dead tilde once in WebKitGTK 2.50's Wayland sequence, which has no compositionstart", () => {
    const deadTilde250 = (data: string, endData: string): CompositionEventInfo[] => [
      key(0), // AltGraph
      key(229),
      input("insertFromComposition", data, true),
      end(endData),
    ];
    for (const endData of ["~", ""]) {
      const events = [...letter("n"), ...deadTilde250("~", endData), flush, ...letter("x"), ...deadTilde250("~", endData), flush];
      const { sent, toXterm } = run(events);
      expect(sent).toEqual(["~", "~"]);
      expect(toXterm).toEqual(["keydown", "input:n", "keydown", "keydown", "input:x", "keydown"]);
    }
  });

  it("sends an insertFromComposition commit before the next key when its compositionend never comes", () => {
    expect(run([key(229), input("insertFromComposition", "~", true), key(65), input("insertText", "a")]).sent).toEqual(["~"]);
  });

  it("sends the compositionend data when no insertText follows (Chromium-style commit)", () => {
    expect(run([key(229), start, update, input("insertCompositionText", "~", true), end("~"), flush]).sent).toEqual(["~"]);
  });

  it("sends a commit once when both compositionend data and an insertText carry it", () => {
    const before = [key(229), start, update, end("~"), key(229), input("insertText", "~"), flush];
    expect(run(before).sent).toEqual(["~"]);
    const after = [key(229), start, update, end("~"), flush, input("insertText", "~")];
    expect(run(after).sent).toEqual(["~"]);
  });

  it("sends a pending commit before the next key's own text", () => {
    expect(run([key(229), start, end("~"), key(65), input("insertText", "a")]).sent).toEqual(["~"]);
    expect(run([key(229), start, end("~"), key(65)]).toXterm).toEqual(["keydown"]);
  });

  it("sends text an always-on input method inserts for plain keys", () => {
    expect(run([key(229), input("insertText", "a"), key(229), input("insertText", "b")]).sent).toEqual(["a", "b"]);
  });

  it("leaves plain typing, pastes and emoji pickers to xterm", () => {
    const { sent, toXterm } = run([...letter("a"), input("insertText", "😀"), input("insertFromPaste", "x")]);
    expect(sent).toEqual([]);
    expect(toXterm).toEqual(["keydown", "input:a", "input:😀", "input:x"]);
  });

  it("sends a backspace an input method passes on as a deletion", () => {
    expect(run([key(229), input("deleteContentBackward", null)]).sent).toEqual(["\x7f"]);
    expect(run([key(8), input("deleteContentBackward", null)]).sent).toEqual([]);
  });

  it("keeps every key pressed during a composition from xterm", () => {
    const { toXterm } = run([key(229), start, key(13, true), key(32), end(""), flush]);
    expect(toXterm).toEqual([]);
  });
});
