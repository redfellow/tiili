// @harvaaja-test-tier: fast
import { describe, expect, it } from "vitest";
import { onThumb, rangeFraction, resetOnRightClick, THUMB_WIDTH } from "./sliderReset";

describe("onThumb", () => {
  // A 200 px slider from x = 100: the thumb's centre runs from 107 to 293.
  it.each([
    ["at the minimum, the thumb sits at the left end", 107, 0, true],
    ["at the maximum, the thumb sits at the right end", 293, 1, true],
    ["half way, the thumb is in the middle", 200, 0.5, true],
    ["a few px beside the thumb still counts", 200 + THUMB_WIDTH / 2 + 2, 0.5, true],
    ["the track away from the thumb does not", 150, 0.5, false],
    ["the far end of the track does not", 290, 0, false],
  ] as const)("%s", (_name, x, fraction, hit) => {
    expect(onThumb(x, 100, 200, fraction)).toBe(hit);
  });
});

describe("rangeFraction", () => {
  it("places a value in its range", () => {
    expect(rangeFraction(0, -100, 100)).toBe(0.5);
    expect(rangeFraction(8, 8, 32)).toBe(0);
    expect(rangeFraction(5, 5, 5)).toBe(0);
  });
});

/** A stand-in range input from 8 to 32, 240 px wide at x = 0, with the listeners it gets. */
function fakeSlider(value: number, disabled = false) {
  const listeners = new Map<string, (event: Event) => void>();
  const fired: string[] = [];
  const input = {
    min: "8",
    max: "32",
    value: String(value),
    get valueAsNumber() {
      return Number(this.value);
    },
    matches: (selector: string) => selector === ":disabled" && disabled,
    getBoundingClientRect: () => ({ left: 0, width: 240 }),
    addEventListener: (type: string, listener: (event: Event) => void) => void listeners.set(type, listener),
    dispatchEvent: (event: Event) => {
      fired.push(event.type);
      return true;
    },
  };
  const rightClick = (clientX: number) => {
    let prevented = false;
    listeners.get("contextmenu")!({ clientX, preventDefault: () => (prevented = true) } as unknown as Event);
    return prevented;
  };
  return { input, fired, rightClick };
}

/** Where the thumb's centre is for `value` on the stand-in slider. */
const thumbAt = (value: number) => THUMB_WIDTH / 2 + rangeFraction(value, 8, 32) * (240 - THUMB_WIDTH);

describe("resetOnRightClick", () => {
  it("a right-click on the thumb puts the default back, redraws and reports the change, with no menu", () => {
    const { input, fired, rightClick } = fakeSlider(20);
    let synced = 0;
    resetOnRightClick(input as unknown as HTMLInputElement, 13, () => synced++);
    expect(rightClick(thumbAt(20))).toBe(true);
    expect(input.value).toBe("13");
    expect(synced).toBe(1);
    expect(fired).toEqual(["change"]);
  });

  it("a right-click on the track away from the thumb shows no menu and changes nothing", () => {
    const { input, fired, rightClick } = fakeSlider(20);
    resetOnRightClick(input as unknown as HTMLInputElement, 13, () => undefined);
    expect(rightClick(thumbAt(30))).toBe(true);
    expect(input.value).toBe("20");
    expect(fired).toEqual([]);
  });

  it("a disabled slider keeps its value", () => {
    const { input, fired, rightClick } = fakeSlider(20, true);
    resetOnRightClick(input as unknown as HTMLInputElement, 13, () => undefined);
    expect(rightClick(thumbAt(20))).toBe(true);
    expect(input.value).toBe("20");
    expect(fired).toEqual([]);
  });

  it("a slider already at its default reports no change", () => {
    const { input, fired, rightClick } = fakeSlider(13);
    resetOnRightClick(input as unknown as HTMLInputElement, 13, () => undefined);
    rightClick(thumbAt(13));
    expect(fired).toEqual([]);
  });
});
