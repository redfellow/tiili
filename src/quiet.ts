import type { Backend } from "./backend";

/**
 * Follows tiili's quiet mode in this window: tells the app whenever the page is hidden or shown (minimised, covered,
 * on another Space), and marks `root` with `data-quiet` while the app is quiet, which stops decorative animations such
 * as a minimized pane's pulsing swatch and the blinking cursor.
 */
export async function followQuiet(backend: Backend, doc: Document = document): Promise<void> {
  const root = doc.documentElement;
  await backend.onAppEvent("quiet", (quiet) => root.toggleAttribute("data-quiet", quiet));
  const report = () => backend.reportVisibility?.(doc.visibilityState === "hidden").catch(() => undefined);
  doc.addEventListener("visibilitychange", () => void report());
  await report();
}
