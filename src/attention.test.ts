// @harvaaja-test-tier: fast
import { promisify } from "node:util";
import { Terminal } from "@xterm/xterm";
import { describe, expect, it } from "vitest";
import {
  AttentionGate,
  type AttentionSignal,
  type GateResult,
  listenForAttention,
  parseOsc9,
  parseOsc99,
  parseOsc777,
  parseOsc7501,
  RATE_LIMIT_MS,
  requestedSignal,
  sanitizeMessage,
} from "./attention";

describe("attention signals", () => {
  const parsed: [string, string | undefined, string | undefined][] = [
    ["OSC 9 message: the text is the message", parseOsc9("Build done"), "Build done"],
    ["ConEmu progress ignored: 9;4;1;50 is no message", parseOsc9("4;1;50"), undefined],
    ["ConEmu progress ignored: a bare number is no message", parseOsc9("9"), undefined],
    ["OSC 777 notify: title and body", parseOsc777("notify;Claude;Needs input"), "Claude: Needs input"],
    ["OSC 777 notify: body keeps its semicolons", parseOsc777("notify;T;a;b"), "T: a;b"],
    ["OSC 777 other than notify: ignored", parseOsc777("preexec"), undefined],
    ["OSC 99 plain: payload is the message", parseOsc99(";Hello"), "Hello"],
    ["OSC 99 base64: decoded", parseOsc99("e=1;SGVsbG8="), "Hello"],
    ["OSC 99 unfinished chunk: ignored", parseOsc99("i=1:d=0;Hel"), undefined],
    ["OSC 99 query: ignored", parseOsc99("i=1:p=?;"), undefined],
  ];
  it.each(parsed)("%s", (_name, actual, expected) => {
    expect(actual).toBe(expected);
  });

  const sanitized: [string, string, string | undefined][] = [
    ["Message safety: control characters are removed", "\u001b[31mred\u0007\u009b", "[31mred"],
    ["Message safety: a report over 4096 bytes is ignored", "x".repeat(4097), undefined],
    ["Message safety: 4096 bytes are kept", "x".repeat(4096), "x".repeat(4096)],
  ];
  it.each(sanitized)("%s", (_name, input, expected) => {
    expect(sanitizeMessage(input)).toBe(expected);
  });
});

describe("OSC 7501 blocked reports", () => {
  it.each([
    ["omp question", "state=blocked:kind=question:app=omp:msg=VGlpbGkga25vY2sgc21va2UgdGVzdD8=", "Tiili knock smoke test?"],
    ["other program", "app=deploy:id=eu-west:msg=QXBwcm92ZSBkZXBsb3k/:state=blocked", "Approve deploy?"],
    ["no app or message", "state=blocked", "Waiting for input"],
    ["last valid pair wins", "state=working:broken: state = blocked :msg=QQ:msg=Qg", "B"],
    ["UTF-8", "state=blocked:msg=SGVsbG8g8J+Riw", "Hello 👋"],
    ["cleared", "state=blocked:state=clear", undefined],
    ["idle", "state=idle", undefined],
    ["working", "state=working", undefined],
    ["done", "state=done", undefined],
    ["error", "state=error", undefined],
    ["query", "?", undefined],
    ["no state", "app=deploy:msg=QQ", undefined],
    ["invalid base64", "state=blocked:msg=AA===", undefined],
    ["invalid UTF-8", "state=blocked:msg=/w==", undefined],
    ["control character", "state=blocked:msg=QQpC", undefined],
    ["oversized decoded message", `state=blocked:msg=${btoa("x".repeat(2049))}`, undefined],
    ["oversized report", `state=blocked:unknown=${"x".repeat(4096)}`, undefined],
  ])("%s", (_name, report, expected) => {
    expect(parseOsc7501(report)).toBe(expected);
  });

  it("a real terminal upgrades a bare bell only for a blocked report, regardless of the sender", async () => {
    const term = new Terminal();
    const gate = new AttentionGate();
    const results: GateResult[] = [];
    let now = 0;
    listenForAttention(term, (signal) => results.push(gate.signal(signal, now)));
    const write = promisify(term.write.bind(term));
    try {
      await write("\x07");
      now = 500;
      await write("\x1b]7501;state=working:app=deploy\x1b\\\x1b]7501;state=blocked:app=deploy\x07");
      await write("\x1b]7501;state=blocked:app=deploy\x1b\\");
      expect(results).toEqual([{ action: "mark" }, { action: "message", message: "Waiting for input" }, undefined]);
    } finally {
      term.dispose();
    }
  });
});

describe("tiili attention requests", () => {
  const requested: [string, string, AttentionSignal | undefined][] = [
    ["Agent asks for the user: the message is a notification", "Review ready", { kind: "message", text: "Review ready" }],
    ["Agent asks for the user: control characters are removed", "\u001b]0;x\u0007ok", { kind: "message", text: "]0;xok" }],
    ["Agent asks for the user: an empty message still marks", "", { kind: "message", text: "" }],
    ["Agent asks for the user: a message over 4096 bytes is ignored", "x".repeat(4097), undefined],
  ];
  it.each(requested)("%s", (_name, message, expected) => {
    expect(requestedSignal(message)).toEqual(expected);
  });

  const gated: [string, number[], (GateResult | undefined)[]][] = [
    ["Agent asks for the user: the first request marks the pane", [0], [{ action: "mark", message: "hi" }]],
    ["Agent asks for the user: a second request inside the rate limit is dropped", [0, 500], [{ action: "mark", message: "hi" }, undefined]],
    [
      "Agent asks for the user: after the rate limit it marks again",
      [0, RATE_LIMIT_MS],
      [{ action: "mark", message: "hi" }, { action: "mark", message: "hi" }],
    ],
  ];
  it.each(gated)("%s", (_name, times, expected) => {
    const gate = new AttentionGate();
    const signal = requestedSignal("hi");
    expect(signal).toBeDefined();
    expect(times.map((now) => (signal ? gate.signal(signal, now) : undefined))).toEqual(expected);
  });
});

describe("AttentionGate", () => {
  const bell: AttentionSignal = { kind: "bell" };
  const message: AttentionSignal = { kind: "message", text: "Done" };
  const cases: [string, [AttentionSignal, number][], GateResult[]][] = [
    ["OSC 9 message: marks with the message", [[message, 0]], [{ action: "mark", message: "Done" }]],
    [
      "Bell then OSC 9 within 100 ms: one signal that keeps the message",
      [
        [bell, 0],
        [message, 50],
      ],
      [{ action: "mark" }, { action: "message", message: "Done" }],
    ],
    [
      "OSC 9 then bell within 100 ms: one signal",
      [
        [message, 0],
        [bell, 50],
      ],
      [{ action: "mark", message: "Done" }, undefined],
    ],
    [
      "Rate limit: a second signal within 2 s is dropped, after 2 s fires",
      [
        [message, 0],
        [message, 500],
        [bell, 2000],
      ],
      [{ action: "mark", message: "Done" }, undefined, { action: "mark" }],
    ],
  ];
  it.each(cases)("%s", (_name, signals, expected) => {
    const gate = new AttentionGate();
    expect(signals.map(([signal, at]) => gate.signal(signal, at))).toEqual(expected);
  });

  it("plays focused messages, rate-limited; bells and empty messages stay silent", () => {
    const gate = new AttentionGate();
    expect(gate.soundWhileFocused(bell, 0)).toBe(false);
    expect(gate.soundWhileFocused({ kind: "message", text: "" }, 0)).toBe(false);
    expect(gate.soundWhileFocused(message, 1)).toBe(true);
    expect(gate.soundWhileFocused(message, RATE_LIMIT_MS)).toBe(false);
    expect(gate.soundWhileFocused(message, RATE_LIMIT_MS + 1)).toBe(true);
  });

  it("still marks a pane that sends a message just after the user switches away", () => {
    const gate = new AttentionGate();
    expect(gate.soundWhileFocused(message, 0)).toBe(true);
    expect(gate.signal(message, 100)).toEqual({ action: "mark", message: "Done" });
  });

  it("Hostile file: a thousand bells mark once", () => {
    const gate = new AttentionGate();
    const fired = Array.from({ length: 1000 }, (_, i) => gate.signal(bell, i)).filter(Boolean);
    expect(fired).toHaveLength(1);
  });
});
