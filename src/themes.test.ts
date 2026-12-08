// @harvaaja-test-tier: fast
import { describe, expect, it } from "vitest";
import { THEME_IDS } from "./settings";
import {
  adjustBackground, applyTheme, backgroundTokens, contrast, DARK_LIFT, heynoteStartKind, showTheme, THEME_TOKENS,
  themeById, THEMES, themeKind, type ThemeTarget,
} from "./themes";

const fixedThemes = THEMES.filter((theme) => theme.kind !== "system");

describe("themes", () => {
  it("Theme choice: every selectable theme id has a theme", () => {
    expect(THEMES.map((theme) => theme.id)).toEqual([...THEME_IDS]);
  });

  it.each(fixedThemes.map((theme) => [theme.name, theme] as const))(
    "Theme choice: %s defines the app colours and all 16 ANSI colours as hex",
    (_name, theme) => {
      for (const token of THEME_TOKENS) {
        expect(theme.tokens[token], token).toMatch(/^#[0-9A-Fa-f]{6}$/);
      }
    },
  );

  it.each(
    fixedThemes.flatMap((theme) =>
      (["--bg", "--surface"] as const).flatMap((ground) => [
        [theme.name, "--fg", ground, 4.5, theme] as const,
        [theme.name, "--muted", ground, 4.5, theme] as const,
        [theme.name, "--focus", ground, 3, theme] as const,
      ]),
    ),
  )("Readable theme colours: %s %s on %s reaches %s:1", (_name, token, ground, target, theme) => {
    expect(contrast(theme.tokens[token]!, theme.tokens[ground]!)).toBeGreaterThanOrEqual(target);
  });

  it.each([
    ...THEMES.filter((theme) => theme.kind !== "system").flatMap((theme) =>
      [false, true].map((prefersDark) => [theme.id, prefersDark, theme.kind] as const),
    ),
    ["system", false, "light"] as const,
    ["system", true, "dark"] as const,
  ])("Heynote follows tiili's light or dark: %s with the OS dark %s is %s", (id, prefersDark, kind) => {
    expect(themeKind(id, prefersDark)).toBe(kind);
  });

  it.each([
    ["light", "dark", "light"],
    ["dark", "light", "dark"],
    ["light", "light", "light"],
    ["dark", "dark", "dark"],
    ["system", "light", "light"],
    ["system", "dark", "dark"],
    [undefined, "light", "light"],
    [undefined, "dark", "dark"],
    [null, "dark", "dark"],
  ] as const)("Heynote opens without a flash: chosen in Heynote %s under tiili %s starts %s", (saved, tiili, kind) => {
    expect(heynoteStartKind(saved, tiili)).toBe(kind);
  });
});

/** A stand-in root element: the inline style and data-theme `applyTheme` sets. */
function fakeTarget(prefersDark = false) {
  const style = new Map<string, string>();
  const root = {
    dataset: {} as Record<string, string>,
    style: {
      setProperty: (name: string, value: string) => void style.set(name, value),
      removeProperty: (name: string) => void style.delete(name),
    },
  };
  const target = { root: root as unknown as HTMLElement, prefersDark: () => prefersDark } satisfies ThemeTarget;
  return { target, style, root };
}

const luma = (colour: string) => contrast(colour, "#000000");

describe("background brightness", () => {
  it("0 leaves the theme's background as it is", () => {
    expect(adjustBackground("#1C1F21", 0, "dark", "#0E0E0E")).toBe("#1C1F21");
    expect(backgroundTokens(themeById("koski").tokens, "dark", 0)).toEqual({});
  });

  it("a dark theme's darkest is pure black", () => {
    expect(adjustBackground("#1C1F21", -100, "dark", "#0E0E0E")).toBe("#000000");
  });

  it("a dark theme's brightest is a little brighter than its own", () => {
    const brightest = adjustBackground("#1C1F21", 100, "dark", "#0E0E0E");
    expect(luma(brightest)).toBeGreaterThan(luma("#1C1F21"));
    // At most DARK_LIFT of the way to white.
    const [r] = [1].map((i) => parseInt(brightest.slice(i, i + 2), 16));
    expect(r).toBeLessThanOrEqual(Math.round(0x1c + (0xff - 0x1c) * DARK_LIFT));
  });

  it("a light theme's brightest is pure white", () => {
    expect(adjustBackground("#F6F1E9", 100, "light", "#D8CEC0")).toBe("#FFFFFF");
  });

  it("a light theme's darkest is halfway to its gap colour", () => {
    expect(adjustBackground("#F6F1E9", -100, "light", "#D8CEC0")).toBe("#E7E0D5");
  });

  it("brightness out of range counts as its end", () => {
    expect(adjustBackground("#1C1F21", -400, "dark", "#0E0E0E")).toBe("#000000");
  });

  it.each(["koski", "tiili-light", "nord"] as const)("%s grows brighter with each step up the slider", (id) => {
    const theme = themeById(id);
    const kind = theme.kind as "light" | "dark";
    const values = [-100, -50, 0, 50, 100].map(
      (b) => luma(adjustBackground(theme.tokens["--term-bg"]!, b, kind, theme.tokens["--term-gap"]!)));
    expect([...values].sort((a, b) => a - b)).toEqual(values);
  });

  it("Koski: the panes and title chips (its surface) follow; the window, gaps and top bar keep the theme's", () => {
    expect(backgroundTokens(themeById("koski").tokens, "dark", -100)).toEqual({
      "--term-bg": "#000000",
      "--surface": "#000000",
    });
  });

  it("tiili Light: the panes and window background follow; the surface keeps its own", () => {
    expect(backgroundTokens(themeById("tiili-light").tokens, "light", 100)).toEqual({
      "--term-bg": "#FFFFFF",
      "--bg": "#FFFFFF",
    });
  });

  it.each(
    fixedThemes.flatMap((theme) => [-100, 100].map((brightness) => [theme.name, brightness, theme] as const)),
  )("%s at %s keeps its text readable and its gaps apart from its panes", (_name, brightness, theme) => {
    const kind = theme.kind as "light" | "dark";
    const shown = { ...theme.tokens, ...backgroundTokens(theme.tokens, kind, brightness) };
    const pairs = [["--term-fg", "--term-bg"], ["--fg", "--bg"], ["--muted", "--bg"], ["--fg", "--surface"],
      ["--muted", "--surface"]] as const;
    for (const [text, ground] of pairs) {
      const own = contrast(theme.tokens[text]!, theme.tokens[ground]!);
      expect(contrast(shown[text]!, shown[ground]!), `${text} on ${ground}`).toBeGreaterThanOrEqual(
        Math.min(4.5, own) - 1e-9);
    }
    expect(shown["--term-bg"]).not.toBe(shown["--term-gap"]);
  });

  it("dark themes reach pure black and light themes pure white", () => {
    for (const theme of fixedThemes) {
      const end = theme.kind === "dark" ? -100 : 100;
      expect(backgroundTokens(theme.tokens, theme.kind as "light" | "dark", end)["--term-bg"], theme.name).toBe(
        theme.kind === "dark" ? "#000000" : "#FFFFFF");
    }
  });
});

describe("applyTheme", () => {
  it("a fixed theme with a brightness sets its tokens with the background changed", () => {
    const { target, style, root } = fakeTarget();
    applyTheme("koski", -100, target);
    expect(root.dataset.theme).toBe("dark");
    expect(style.get("--term-bg")).toBe("#000000");
    expect(style.get("--term-gap")).toBe(themeById("koski").tokens["--term-gap"]);
    expect(style.get("--term-fg")).toBe(themeById("koski").tokens["--term-fg"]);
  });

  it("System at 0 sets nothing, leaving tiili.css to follow the OS", () => {
    const { target, style, root } = fakeTarget(true);
    applyTheme("koski", 30, target);
    applyTheme("system", 0, target);
    expect(style.size).toBe(0);
    expect(root.dataset.theme).toBeUndefined();
  });

  it("System with a brightness changes the background of tiili Dark or tiili Light, as the OS is", () => {
    const dark = fakeTarget(true);
    applyTheme("system", -100, dark.target);
    expect([...dark.style]).toEqual([["--term-bg", "#000000"], ["--surface", "#000000"]]);
    const light = fakeTarget(false);
    applyTheme("system", 100, light.target);
    expect([...light.style]).toEqual([["--term-bg", "#FFFFFF"], ["--bg", "#FFFFFF"]]);
  });

  it("showTheme applies again when the OS switches while System has a brightness", () => {
    let prefersDark = false;
    let listener = () => undefined as void;
    const media = { addEventListener: (_type: "change", next: () => void) => void (listener = next) };
    const { style, root } = fakeTarget();
    const target = { root: root as unknown as HTMLElement, prefersDark: () => prefersDark };
    const current = { theme: "system" as const, backgroundBrightness: 100 };
    showTheme(() => current, media, target);
    expect(style.get("--term-bg")).toBe("#FFFFFF");
    prefersDark = true;
    listener();
    expect(style.get("--term-bg")).not.toBe("#FFFFFF");
    expect(style.has("--bg")).toBe(false);
  });
});

