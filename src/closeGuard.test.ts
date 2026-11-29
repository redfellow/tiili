// @harvaaja-test-tier: fast
import { describe, expect, it } from "vitest";
import { asksBeforeClose, closeWording, type CloseAsk, type CloseKind, namesPhrase, shortName } from "./closeGuard";
import type { ConfirmClose } from "./settings";

describe("asksBeforeClose", () => {
  const ask = (kind: CloseKind, panes: number, busy: string[] = []): CloseAsk => ({ kind, panes, busy });
  // (case, setting, close, asks)
  const cases: [string, ConfirmClose, CloseAsk, boolean][] = [
    ["When busy: an idle pane closes at once", "busy", ask("pane", 1), false],
    ["When busy: a pane running a build asks", "busy", ask("pane", 1, ["npm run build"]), true],
    ["When busy: a pane running a coding agent asks", "busy", ask("pane", 1, ["claude"]), true],
    ["When busy: a tab of one idle pane closes at once", "busy", ask("tab", 1), false],
    ["When busy: a tab of two idle panes still asks, as before", "busy", ask("tab", 2), true],
    ["When busy: a tab with a busy pane asks", "busy", ask("tab", 1, ["make"]), true],
    ["When busy: an idle window closes at once", "busy", ask("window", 3), false],
    ["When busy: a window with a busy pane asks", "busy", ask("window", 3, ["vim notes.md"]), true],
    ["When busy: quitting with nothing running quits at once", "busy", ask("app", 4), false],
    ["When busy: quitting while a server runs asks", "busy", ask("app", 4, ["npm run dev"]), true],
    ["Always: an idle pane asks", "always", ask("pane", 1), true],
    ["Always: an idle window asks", "always", ask("window", 1), true],
    ["Always: quitting asks", "always", ask("app", 1), true],
    ["Always: a window whose last pane already closed closes at once", "always", ask("window", 0), false],
    ["Never: a busy pane closes at once", "never", ask("pane", 1, ["npm run build"]), false],
    ["Never: a tab of two busy panes closes at once", "never", ask("tab", 2, ["a", "b"]), false],
    ["Never: quitting while a server runs quits at once", "never", ask("app", 2, ["npm run dev"]), false],
  ];
  it.each(cases)("%s", (_name, setting, close, asks) => {
    expect(asksBeforeClose(setting, close)).toBe(asks);
  });
});

describe("namesPhrase", () => {
  const cases: [string, string[], string][] = [
    ["one program", ["npm run build"], "npm run build"],
    ["two programs", ["npm run build", "claude"], "npm run build and claude"],
    ["three programs", ["a", "b", "c"], "a, b and c"],
    ["more than three are counted", ["a", "b", "c", "d", "e"], "a, b, c and 2 more"],
    ["the same program twice is named once", ["claude", "claude", "make"], "claude and make"],
  ];
  it.each(cases)("%s", (_name, names, phrase) => {
    expect(namesPhrase(names)).toBe(phrase);
  });

  it("a long command line is cut short on one line", () => {
    const name = shortName(`npm run build -- ${"--flag ".repeat(20)}`);
    expect(name.length).toBeLessThanOrEqual(60);
    expect(name.endsWith("…")).toBe(true);
    expect(shortName("make\n  all")).toBe("make all");
  });
});

describe("closeWording", () => {
  const cases: [string, CloseAsk, string, string[], string][] = [
    ["a busy pane names what runs", { kind: "pane", panes: 1, busy: ["npm run build"] }, "Close this pane?",
      ["npm run build is still running in this pane.", "Its shell ends."], "Close Pane"],
    ["an idle pane with Always", { kind: "pane", panes: 1, busy: [] }, "Close this pane?", ["Its shell ends."],
      "Close Pane"],
    ["a tab of two panes, one busy", { kind: "tab", panes: 2, busy: ["claude"] }, "Close this tab?",
      ["claude is still running in this tab.", "Its 2 panes close, and their shells end."], "Close Tab"],
    ["a tab of two idle panes", { kind: "tab", panes: 2, busy: [] }, "Close this tab?",
      ["Its 2 panes close, and their shells end."], "Close Tab"],
    ["a window running two programs", { kind: "window", panes: 3, busy: ["make", "npm run dev"] },
      "Close this window?", ["make and npm run dev are still running in this window.",
        "Its 3 panes close, and their shells end."], "Close Window"],
    ["a window of one pane", { kind: "window", panes: 1, busy: ["top"] }, "Close this window?",
      ["top is still running in this window.", "Its pane closes, and its shell ends."], "Close Window"],
    ["quitting while agents run", { kind: "app", panes: 5, busy: ["claude", "claude"] }, "Quit tiili?",
      ["claude is still running.", "Every window closes, and their shells end."], "Quit"],
  ];
  it.each(cases)("%s", (_name, ask, title, lines, button) => {
    expect(closeWording(ask)).toEqual({ title, lines, button });
  });
});
