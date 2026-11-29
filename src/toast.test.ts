// @harvaaja-test-tier: fast
import { describe, expect, it } from "vitest";
import { clipboardFailureMessage, ERROR_MS, errorText, INFO_MS, NoticeQueue, noticeDuration } from "./toast";

describe("errorText", () => {
  it("is an Error's message, without its name", () => {
    expect(errorText(new Error("no such session"))).toBe("no such session");
  });

  it("is a rejected string as it is, and nothing for no error", () => {
    expect(errorText("pty closed")).toBe("pty closed");
    expect(errorText(undefined)).toBe("");
    expect(errorText(null)).toBe("");
  });
});

describe("clipboardFailureMessage", () => {
  it("says a failed paste found no text on the clipboard", () => {
    expect(clipboardFailureMessage("paste", "The clipboard contents were not available in the requested format"))
      .toBe("Couldn't paste: the clipboard is empty or not text.");
  });

  it("says when the clipboard may not be read or written", () => {
    const refused = Object.assign(new Error("Read permission denied."), { name: "NotAllowedError" });
    expect(clipboardFailureMessage("paste", refused)).toBe("Couldn't paste: tiili isn't allowed to read the clipboard.");
    expect(clipboardFailureMessage("copy", "clipboard.writeText not allowed"))
      .toBe("Couldn't copy: tiili isn't allowed to use the clipboard.");
  });

  it("says a failed copy and select-all in plain words", () => {
    expect(clipboardFailureMessage("copy", new Error("boom"))).toBe("Couldn't copy to the clipboard.");
    expect(clipboardFailureMessage("selectAll", new Error("boom"))).toBe("Couldn't select everything in the pane.");
  });
});

describe("noticeDuration", () => {
  it("keeps an error longer than an info notice", () => {
    expect(noticeDuration("info")).toBe(INFO_MS);
    expect(noticeDuration("error")).toBe(ERROR_MS);
    expect(ERROR_MS).toBeGreaterThan(INFO_MS);
  });
});

describe("NoticeQueue", () => {
  it("shows notices oldest first, each with its own id", () => {
    const queue = new NoticeQueue();
    const a = queue.push("info", "one").notice;
    const b = queue.push("error", "two", "raw").notice;
    expect(queue.list()).toEqual([a, b]);
    expect(a.id).not.toBe(b.id);
    expect(b).toMatchObject({ kind: "error", message: "two", detail: "raw" });
  });

  it("replaces the same message rather than stacking it, moving it last", () => {
    const queue = new NoticeQueue();
    const first = queue.push("error", "Couldn't paste.").notice;
    const other = queue.push("info", "Copied.").notice;
    const { notice, removed } = queue.push("error", "Couldn't paste.");
    expect(removed).toEqual([first]);
    expect(queue.list()).toEqual([other, notice]);
  });

  it("keeps the same message of another kind", () => {
    const queue = new NoticeQueue();
    queue.push("info", "Same.");
    expect(queue.push("error", "Same.").removed).toEqual([]);
    expect(queue.list()).toHaveLength(2);
  });

  it("lets the oldest give way past the limit", () => {
    const queue = new NoticeQueue(2);
    const a = queue.push("info", "a").notice;
    const b = queue.push("info", "b").notice;
    const { notice: c, removed } = queue.push("info", "c");
    expect(removed).toEqual([a]);
    expect(queue.list()).toEqual([b, c]);
  });

  it("removes a notice once, by id", () => {
    const queue = new NoticeQueue();
    const a = queue.push("info", "a").notice;
    expect(queue.remove(a.id)).toBe(true);
    expect(queue.remove(a.id)).toBe(false);
    expect(queue.list()).toEqual([]);
  });
});
