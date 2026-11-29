// @harvaaja-test-tier: fast
import { describe, expect, it } from "vitest";
import { chipLabel, folderName, paneIndexLabel, placeLabel, type PaneCwd } from "./paneChip";

// [path, folder name the neutral chip shows]
const cases: [string, string][] = [
  ["/Users/red/Downloads", "Downloads"],
  ["C:\\Users\\red\\Downloads", "Downloads"],
  ["/Users/red/Downloads/", "Downloads"],
  ["C:\\Users\\red\\", "red"],
  ["/", "/"],
  ["C:\\", "C:\\"],
];

describe("folderName", () => {
  it.each(cases)("Outside a repository: %s shows as %s", (path, expected) => {
    expect(folderName(path)).toBe(expected);
  });
});

// [place, command, chip label]
const labels: [string, string | undefined, string][] = [
  ["red", "zsh", "red · zsh"],
  ["red", "top", "red · top"],
  ["tiili", "vim notes.md", "tiili · vim notes.md"],
  ["red", undefined, "red"],
  ["red", "", "red"],
];

describe("chipLabel", () => {
  it.each(labels)("Program running: %s with %s reads %s", (place, command, expected) => {
    expect(chipLabel(place, command)).toBe(expected);
  });
});

const repo = (root: string, name: string, worktree: string | null = null) => ({ root, name, worktree });

// [case, place, chip place]
const places: [string, Pick<PaneCwd, "cwd" | "repo" | "host">, string][] = [
  ["Local repository", { cwd: "/Users/red/tiili/src", repo: repo("/Users/red/tiili", "tiili"), host: null }, "tiili"],
  ["Worktree on a branch", { cwd: "/Users/red/tiili-icon", repo: repo("/Users/red/tiili-icon", "tiili", "brand/app-icon-15"), host: null }, "tiili › brand/app-icon-15"],
  ["Detached HEAD shows worktree name", { cwd: "/w/_main/src", repo: repo("/w/_main", "tiili", "_main"), host: null }, "tiili › _main"],
  ["Outside a repository", { cwd: "/Users/red/Downloads", repo: null, host: null }, "Downloads"],
  ["Remote place: repository", { cwd: "/home/red/api/src", repo: repo("/home/red/api", "api"), host: "build-box" }, "build-box:api"],
  ["Left the repository: remote folder", { cwd: "/home/red/src", repo: null, host: "build-box" }, "build-box:src"],
  ["WSL on Windows", { cwd: "/home/red", repo: null, host: "WSL" }, "WSL:red"],
  ["Remote Windows path", { cwd: "C:\\Users\\red\\code", repo: null, host: "win-box" }, "win-box:code"],
];

describe("placeLabel", () => {
  it.each(places)("%s", (_, place, expected) => {
    expect(placeLabel(place)).toBe(expected);
  });
});

describe("paneIndexLabel", () => {
  it("Pane numbers: grid index 0 to 8 show as 1 to 9, the keys ⌘1–⌘9 (Alt+1–Alt+9) focus", () => {
    expect([0, 1, 8].map(paneIndexLabel)).toEqual(["1", "2", "9"]);
  });

  it("Pane numbers: a tenth pane, which no key focuses, shows none", () => {
    expect(paneIndexLabel(9)).toBeUndefined();
    expect(paneIndexLabel(-1)).toBeUndefined();
  });
});
