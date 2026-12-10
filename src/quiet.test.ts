// @harvaaja-test-tier: fast
import { describe, expect, it } from "vitest";
import type { Backend } from "./backend";
import { followQuiet } from "./quiet";

/** A document whose visibility the test sets, and a backend that records reports and delivers the quiet event. */
function setup() {
  let visibility: DocumentVisibilityState = "visible";
  const listeners: (() => void)[] = [];
  const attributes = new Set<string>();
  const doc = {
    documentElement: { toggleAttribute: (name: string, on: boolean) => void (on ? attributes.add(name) : attributes.delete(name)) },
    get visibilityState() {
      return visibility;
    },
    addEventListener: (_: string, listener: () => void) => listeners.push(listener),
  } as unknown as Document;
  const reports: boolean[] = [];
  let quiet: (on: boolean) => void = () => {};
  const backend = {
    onAppEvent: async (_name: string, callback: (on: boolean) => void) => {
      quiet = callback;
    },
    reportVisibility: async (hidden: boolean) => void reports.push(hidden),
  } as unknown as Backend;
  const show = (next: DocumentVisibilityState) => {
    visibility = next;
    listeners.forEach((l) => l());
  };
  return { doc, backend, reports, attributes, show, quiet: (on: boolean) => quiet(on) };
}

describe("followQuiet", () => {
  it("reports the page's visibility at once and whenever it changes", async () => {
    const t = setup();
    await followQuiet(t.backend, t.doc);
    t.show("hidden");
    t.show("visible");
    expect(t.reports).toEqual([false, true, false]);
  });

  it("marks the document while the app is quiet", async () => {
    const t = setup();
    await followQuiet(t.backend, t.doc);
    t.quiet(true);
    expect(t.attributes.has("data-quiet")).toBe(true);
    t.quiet(false);
    expect(t.attributes.has("data-quiet")).toBe(false);
  });

  it("does without reports where the backend takes none", async () => {
    const t = setup();
    const rest: Record<string, unknown> = { ...(t.backend as unknown as Record<string, unknown>) };
    delete rest.reportVisibility;
    await expect(followQuiet(rest as unknown as Backend, t.doc)).resolves.toBeUndefined();
  });
});
