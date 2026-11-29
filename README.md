<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/logo/lockup-dark.svg">
    <img src="docs/brand/logo/lockup-light.svg" alt="tiili" width="360">
  </picture>
</p>

<p align="center">
  <b>Every terminal a brick, the window a wall.</b><br>
  macOS · Windows · Linux
</p>

<p align="center">
  <a href="https://github.com/redfellow/tiili/releases/latest"><b>Download for macOS · Windows · Linux</b></a>
</p>

<p align="center">
  <a href="https://github.com/redfellow/tiili/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/redfellow/tiili?color=A4472B&label=release"></a>
  <a href="https://github.com/redfellow/tiili/releases"><img alt="Downloads" src="https://img.shields.io/github/downloads/redfellow/tiili/total?color=A4472B"></a>
  <a href="LICENSE"><img alt="GPL-3.0 licence" src="https://img.shields.io/badge/license-GPL--3.0-A4472B"></a>
</p>

---

https://github.com/user-attachments/assets/63479795-6228-4b6f-8b87-84d58127d348

tiili is a terminal that tiles itself. Open a shell and it fills the window; open more and they settle into a grid
on their own. Every pane is a real TTY running your own shell, tinted by the git repository it sits in, so a window
full of shells (servers, logs, editors, a coding agent or ten) stays readable at a glance. *Tiili* is Finnish for
brick: each terminal is a brick, the window is the wall.

## Features

- **Auto-tiling.** Fullscreen, side by side, 2×2, 3×3 and on. Drag dividers to resize, drag a pane's top edge to
  swap, reset to an even grid with one key.
- **Panes that tell you where you are.** Panes in the same git repository share a tint and a name chip that follows
  `cd`, and each title shows what is running, such as `bash` or `top`.
- **Copy and paste that work.** ⌘C/⌘V on macOS; Ctrl+Shift+C/V on Windows and Linux, so Ctrl+C still interrupts.
  Right-click works too.
- **Themes and fonts.** tiili Light and Dark, Savi, Muratti, Koski, Laasti, Solarized, Gruvbox, Nord and Dracula,
  previewed as you pick. Any installed font, with ligatures, weights, line height and spacing.
- **Heynote scratchpad.** The note button next to **+** opens [Heynote](https://heynote.com) in a pane of its own,
  with notes saved as plain files. Its currency conversion fetches rates from Heynote's server.
- **Small and native.** Tauri 2 and xterm.js, around 10 MB, no Electron. It reopens where you left the window, and
  its icon follows light and dark mode. No accounts, no sync, no telemetry. tiili checks GitHub once a day for a new
  version: one anonymous request, which you can turn off in Settings.
- **A new window on any desktop.** New Window is in the Dock menu on macOS, the taskbar jump list on Windows and
  the launcher's right-click menu on Linux, so a window opens on the desktop you are on. Starting tiili again
  brings its last window to the front instead of a second copy: see
  [New Window from the Dock or taskbar](docs/packaging.md#new-window-from-the-dock-or-taskbar).

## Install

Get the installer for your platform from the [latest release](https://github.com/redfellow/tiili/releases/latest):

| Platform | Installer |
| --- | --- |
| macOS | `.dmg` for Apple Silicon (M1 and later) |
| Windows | `tiili_<version>_x64-setup.exe` |
| Linux | `.deb` or `.AppImage` |

On Linux:

```sh
sudo apt install ./tiili_*_amd64.deb
# or
chmod +x tiili_*_amd64.AppImage && ./tiili_*_amd64.AppImage
```

The builds are not notarised by Apple or signed with a Windows certificate yet, so the first launch takes one extra
step:

- **macOS:** drag tiili to Applications and open it, then click **Open Anyway** in System Settings → Privacy &
  Security. If macOS says the app is damaged, run these two commands, then open it again:

  ```sh
  xattr -dr com.apple.quarantine /Applications/tiili.app
  codesign --force --deep --sign - /Applications/tiili.app
  ```

- **Windows:** when SmartScreen says "Windows protected your PC", click **More info** → **Run anyway**.

## Shortcuts

<!-- generated:shortcuts: `npm run docs` writes this from src/shortcuts.ts; after a merge conflict here, re-run it -->

### Panes

| Action | macOS | Windows and Linux |
| --- | --- | --- |
| New terminal | ⌘T | Ctrl+Shift+T |
| Close terminal | ⌘W | Ctrl+Shift+W |
| Focus terminal 1–9 | ⌘1–⌘9 | Alt+1–Alt+9 |
| Focus the pane on that side | ⌥⌘ + arrow | Alt + arrow |
| Focus the next pane | ⌘] | Ctrl+Shift+] |
| Focus the previous pane | ⌘[ | Ctrl+Shift+[ |
| Focus the terminal that needs you | ⌘J | Ctrl+Shift+J |
| Move pane | ⌃⌘ + arrow | Ctrl+Alt+Shift + arrow |
| Reset grid | ⌃⌘0 | Ctrl+Alt+Shift+0 |
| Minimize pane | ⇧⌘M | Ctrl+Shift+M |
| Restore the pane minimized last | ⌥⇧⌘M | Ctrl+Alt+Shift+M |
| New window | ⌘N | Ctrl+Shift+N |
| Move pane to a new window | ⌃⌘N | Ctrl+Alt+Shift+N |

### Tabs

| Action | macOS | Windows and Linux |
| --- | --- | --- |
| New tab | ⇧⌘T | Ctrl+Alt+Shift+T |
| Next tab | ⇧⌘] or ⌃Tab | Ctrl+Tab or Ctrl+PageDown |
| Previous tab | ⇧⌘[ or ⌃⇧Tab | Ctrl+Shift+Tab or Ctrl+PageUp |
| Move pane to the next tab | ⌃⇧⌘] | Ctrl+Shift+PageDown |
| Move pane to the previous tab | ⌃⇧⌘[ | Ctrl+Shift+PageUp |

### Find

| Action | macOS | Windows and Linux |
| --- | --- | --- |
| Find | ⌘F | Ctrl+Shift+F |
| Next match | ⌘G | F3 |
| Previous match | ⇧⌘G | Shift+F3 |

### View and edit

| Action | macOS | Windows and Linux |
| --- | --- | --- |
| Copy | ⌘C | Ctrl+Shift+C |
| Paste | ⌘V | Ctrl+Shift+V |
| Select all | ⌘A | Ctrl+Shift+A |
| Larger text | ⌘= | Ctrl+= |
| Smaller text | ⌘− | Ctrl+− |
| Reset text size | ⌘0 | Ctrl+0 |
| Zen mode | ⇧⌘Enter | Ctrl+Shift+Enter |
| Settings | ⌘, | Ctrl+, |

<!-- end generated:shortcuts -->

Plain Ctrl+V pastes too on Windows. On Linux it goes to the shell (quoted-insert) or to Vim (visual block) by default.
Settings › Keyboard › Paste turns "Ctrl+V pastes" on or off on either.

Likewise plain Ctrl+C copies on Windows while text is selected, and interrupts when nothing is. On Linux it always
interrupts by default. Settings › Keyboard › Copy turns "Ctrl+C copies a selection" on or off on either.

On Windows the name chip follows `cd` only when your shell reports its folder: see
[Windows: let the chip follow `cd`](docs/windows-cd.md).

## Coding agents

tiili comes with a [Claude Code](https://claude.com/claude-code) skill, `tiili-tiles`, that fans work out into
tiles: one terminal per task, each running its own Claude session. Its first recipe reviews pull requests side by
side: ask Claude to review PRs 12 and 15 (or just "the open PRs" for the three most recent), and each gets its own
git worktree and tile. It needs [`gh`](https://cli.github.com) (signed in with `gh auth login`), `claude` and
`tiili` on your PATH, and Claude Code has to run inside a tiili pane: `tiili open` works only from one.

Turn it on in Settings → Integrations: tick it and save. Untick it and save to remove it. You can also install it
with:

```sh
tiili install-claude-skill
```

or copy [`integrations/claude/skills/tiili-tiles/SKILL.md`](integrations/claude/skills/tiili-tiles/SKILL.md) to
`~/.claude/skills/tiili-tiles/SKILL.md`.

Settings → Integrations can also give each subagent a pane of its own beside the agent that started it, showing its
work as it happens and closing when it is done: **Claude Code subagent panes** and **Oh My Pi subagent panes**. See
[Subagent panes](integrations/subagent-panes/README.md).

## How it's made

tiili is planned, built and reviewed by coding agents on härvääjä, a board that runs each idea as a card through an [OpenSpec](https://github.com/Fission-AI/OpenSpec) change: plan,
build, checks, review, merge. The specs live in [`openspec/specs`](openspec/specs). härvääjä is in closed testing.

<p align="center">
  <img src="docs/harvaaja-board.jpg" alt="The härvääjä board: cards moving from Specced through Building and Review to PR" width="720">
</p>

To build tiili yourself, see [Building from source](docs/building.md). The [concept](docs/concept.md) explains why
tiili exists and the technology choices; the [brand](docs/brand/README.md) holds the logo, palette and design tokens.

## License

[GNU GPL 3.0 or later](LICENSE): you may use, change and share tiili, and anything you distribute that is built on
it must share its source under the same licence. Releases up to 0.3.0 came out under the MIT License. The
bundled fonts keep their own licences: see [`src/assets/fonts/LICENSES.md`](src/assets/fonts/LICENSES.md).

The Heynote pane bundles [Heynote](https://github.com/heyman/heynote) by Jonatan Heyman, built from its source by
`npm run heynote` into [`public/heynote`](public/heynote). Heynote is licensed under the MIT License with the
"Commons Clause" License Condition v1.0, which does not allow selling it: see
[`public/heynote/LICENSE`](public/heynote/LICENSE). tiili's [licence](LICENSE) grants an additional permission to
combine tiili with Heynote, so the two can ship together. Thank you, Jonatan, for making Heynote.
