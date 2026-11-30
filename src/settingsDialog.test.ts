// @harvaaja-test-tier: fast
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { ShellProblem } from "./backend";
import type { Platform } from "./keymap";
import { SETTINGS_TABS, SHELL_EXAMPLES, shellBlocksSave, shellProblemText } from "./settingsDialog";

const SPEC = readFileSync(new URL("../openspec/specs/settings/spec.md", import.meta.url), "utf8");

describe("shellProblemText", () => {
  const cases: [string, ShellProblem, Platform, string][] = [
    ["a relative path asks for the full one, with a Linux example", "notAbsolute", "linux",
      "Enter the shell's full path, such as /usr/bin/fish."],
    ["a relative path asks for the full one, with a macOS example", "notAbsolute", "macos",
      "Enter the shell's full path, such as /opt/homebrew/bin/nu."],
    ["nothing at the path on macOS and Linux", "missing", "macos", "There is no file at this path."],
    ["nothing found on Windows, also not with .exe or on PATH: a Windows example", "missing", "windows",
      "tiili can't find this program. Enter its full path, such as C:\\Program Files\\PowerShell\\7\\pwsh.exe."],
    ["a folder", "folder", "linux", "This is a folder. Enter the path of the shell program inside it."],
    ["a file that can't run", "notExecutable", "linux",
      "This file can't be run. Check that it is a program and that you may run it."],
  ];
  it.each(cases)("%s", (_name, problem, platform, text) => {
    expect(shellProblemText(problem, platform)).toBe(text);
  });

  it("each platform's placeholder is a path of its own kind", () => {
    expect(SHELL_EXAMPLES.windows).toMatch(/^[A-Z]:\\.*\.exe$/);
    expect(SHELL_EXAMPLES.linux.startsWith("/usr/")).toBe(true);
    expect(SHELL_EXAMPLES.macos.startsWith("/")).toBe(true);
  });
});

describe("shellBlocksSave", () => {
  const cases: [string, string, string, ShellProblem | null, boolean][] = [
    ["A wrong shell path is not saved: a new path that can't start blocks Save", "", "/opt/nu", "missing", true],
    ["a new path that can start saves", "", "/usr/bin/fish", null, false],
    ["the saved path that stopped working only shows its problem", "/opt/nu", "/opt/nu", "missing", false],
    ["going back to System default saves", "/opt/nu", "", null, false],
  ];
  it.each(cases)("%s", (_name, saved, written, problem, blocks) => {
    expect(shellBlocksSave(saved, written, problem)).toBe(blocks);
  });
});

describe("settings tabs", () => {
  it("the spec's Settings tabs requirement lists the tabs in the dialogue's order", () => {
    const requirement = SPEC.split("### Requirement: Settings tabs\n")[1].split("\n")[0];
    const named = SETTINGS_TABS.join(", ").replace(/, (?=[^,]+$)/, " and ");
    expect(requirement).toContain(`tabs, ${named} in that order`);
  });
});
