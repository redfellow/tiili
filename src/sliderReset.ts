/** The settings sliders' thumb width in px, as `.settings-range input` draws it in styles.css (14 px with its border). */
export const THUMB_WIDTH = 14;

/** How many px beside the thumb a right-click still counts as on it. */
const THUMB_SLACK = 3;

/**
 * Whether a pointer at `x` (client px) is on the thumb of a slider whose box runs from `left` for `width` px, with the
 * value at `fraction` (0–1) of its range. The thumb stays inside the box: its centre runs from half a thumb in from
 * the left edge to half a thumb in from the right one.
 */
export function onThumb(x: number, left: number, width: number, fraction: number, thumb = THUMB_WIDTH): boolean {
  const at = Math.min(1, Math.max(0, fraction));
  const centre = left + thumb / 2 + at * Math.max(0, width - thumb);
  return Math.abs(x - centre) <= thumb / 2 + THUMB_SLACK;
}

/** Where a slider's value sits in its range, 0–1; 0 when the range is empty. */
export function rangeFraction(value: number, min: number, max: number): number {
  return max > min ? (value - min) / (max - min) : 0;
}

/**
 * Right-clicking `input`'s thumb puts it back to `fallback` and fires `change`, as a drag that ends there would; a
 * right-click anywhere on the slider shows no context menu, and one off the thumb or on a disabled slider does
 * nothing else.
 */
export function resetOnRightClick(input: HTMLInputElement, fallback: number, synced: () => void): void {
  input.addEventListener("contextmenu", (event) => {
    event.preventDefault();
    if (input.matches(":disabled")) return;
    const box = input.getBoundingClientRect();
    const fraction = rangeFraction(input.valueAsNumber, Number(input.min), Number(input.max));
    if (!onThumb(event.clientX, box.left, box.width, fraction)) return;
    if (input.valueAsNumber === fallback) return;
    input.value = String(fallback);
    synced();
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
}
