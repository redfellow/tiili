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
brick: each pane is a brick, the window is the wall.

## Features

- **Auto-tiling.** Fullscreen, side by side, 2×2, 3×3 and on. Drag dividers to resize, drag a pane's top edge to
  swap, reset the layout with one key.
- **Panes that tell you where you are.** Panes in the same git repository share a tint and a name chip that follows
  `cd`, and each title shows what is running, such as `bash` or `top`.
- **Copy and paste that work.** ⌘C/⌘V on macOS; Ctrl+Shift+C/V on Windows and Linux, so Ctrl+C still interrupts.
  Right-click works too.
- **Themes and fonts.** tiili Light and Dark, Savi, Muratti, Koski, Laasti, Solarized, Gruvbox, Nord and Dracula,
  previewed as you pick. Any installed font, with ligatures, weights, line height and spacing.
- **Zen, tabs and minimize.** Zen shows one pane alone while the rest keep running, tabs give each set of panes its
  own layout, and Minimize tucks a pane into a brick badge you can peek at. See [Working with panes](#working-with-panes).
- **Knows which pane needs you.** A pane that rings the bell or sends a notification gets a brick on its title, and
  ⌘J (Ctrl+Shift+J) goes to the oldest.
- **Asks before it closes.** Closing a pane, tab or window that still runs a build, a server or an agent asks first.
- **Every shortcut in one sheet.** ⌘/ (Ctrl+Shift+/) opens a searchable list of the keys, as your settings have them.
- **Your shell.** Settings › General picks the shell new panes start, whatever the system default is.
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

On Linux (glibc 2.39 or newer: Ubuntu 24.04, Debian 13, Fedora 40 and later):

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

## Working with panes

**Zen.** Zen mode shows the focused pane alone, centred, while the others keep running out of sight. Double-click a
pane's title row or click its Zen icon to go in and out; drag the Zen pane's side edges to set its width.

**Minimize and restore.** A pane's Minimize icon tucks it into a brick badge in the top bar, and its program keeps
running. Hover a badge to peek at the pane (you can type into the peek), click it to bring the pane back, or
right-click it to move or close it. A badge pulses while output arrives and shows the exit code when the
program ends.

**Tabs.** Each tab has its own layout of panes. Drag tabs to reorder them, double-click one to rename it, and
right-click it to pop the whole tab out into a new window. Drag a pane by its top edge onto a tab to move it there.

**Attention.** A pane whose program rings the bell or sends a notification gets a small brick on its title until you
look at it, and the top bar counts the panes that need you. ⌘J (Ctrl+Shift+J on Windows and Linux) goes to the oldest,
in whichever tab or window it is.

**Find.** ⌘F (Ctrl+Shift+F) opens a find bar over the focused pane's output, with case, whole-word and regex options;
the scrollbar marks every match.

**Rearranging.** Drag a pane by its top edge onto another to swap the two, and drag the dividers to resize rows and
columns. Reset layout in the top bar evens them out again.

**Moving the focus.** ⌥⌘ and an arrow (Alt and an arrow on Windows and Linux) focuses the pane on that side, by where
the panes sit on screen. Holding ⌘ (Alt) shows each pane's number for focusing it by number.

**Closing.** Before closing a pane, tab or window that runs something other than its shell (a build, a server, a
coding agent), or a tab of several panes, tiili asks first. Settings › Panes › Confirm closing makes that always or
never.

## Shortcuts

<!-- generated:shortcuts: `npm run docs` writes this from src/shortcuts.ts; after a merge conflict here, re-run it -->

### Panes

| Action | macOS | Windows and Linux |
| --- | --- | --- |
| New pane | ⌘T | Ctrl+Shift+T |
| Close pane | ⌘W | Ctrl+Shift+W |
| Minimize pane | ⇧⌘M | Ctrl+Shift+M |
| Restore the pane minimized last | ⌥⇧⌘M | Ctrl+Alt+Shift+M |

### Focus

| Action | macOS | Windows and Linux |
| --- | --- | --- |
| Focus pane 1–9 | ⌘1–⌘9 | Alt+1–Alt+9 |
| Focus the pane on that side | ⌥⌘ + arrow | Alt + arrow |
| Focus the next pane | ⌘] | Ctrl+Shift+] |
| Focus the previous pane | ⌘[ | Ctrl+Shift+[ |
| Focus the pane that needs you | ⌘J | Ctrl+Shift+J |

### Tabs

| Action | macOS | Windows and Linux |
| --- | --- | --- |
| New tab | ⇧⌘T | Ctrl+Alt+Shift+T |
| Next tab | ⇧⌘] or ⌃Tab | Ctrl+Tab or Ctrl+PageDown |
| Previous tab | ⇧⌘[ or ⌃⇧Tab | Ctrl+Shift+Tab or Ctrl+PageUp |
| Move pane to the next tab | ⌃⇧⌘] | Ctrl+Shift+PageDown |
| Move pane to the previous tab | ⌃⇧⌘[ | Ctrl+Shift+PageUp |

### Layout

| Action | macOS | Windows and Linux |
| --- | --- | --- |
| Move pane | ⌃⌘ + arrow | Ctrl+Alt+Shift + arrow |
| Reset layout | ⌃⌘0 | Ctrl+Alt+Shift+0 |

### Clipboard and find

| Action | macOS | Windows and Linux |
| --- | --- | --- |
| Copy | ⌘C | Ctrl+Shift+C |
| Paste | ⌘V | Ctrl+Shift+V |
| Select all | ⌘A | Ctrl+Shift+A |
| Find | ⌘F | Ctrl+Shift+F |
| Next match | ⌘G | F3 |
| Previous match | ⇧⌘G | Shift+F3 |

### View

| Action | macOS | Windows and Linux |
| --- | --- | --- |
| Zen mode | ⇧⌘Enter | Ctrl+Shift+Enter |
| Larger text | ⌘= | Ctrl+= |
| Smaller text | ⌘− | Ctrl+− |
| Reset text size | ⌘0 | Ctrl+0 |

### Window and app

| Action | macOS | Windows and Linux |
| --- | --- | --- |
| New window | ⌘N | Ctrl+Shift+N |
| Move pane to a new window | ⌃⌘N | Ctrl+Alt+Shift+N |
| Settings | ⌘, | Ctrl+, |
| Keyboard shortcuts | ⌘/ | Ctrl+Shift+/ |

<!-- end generated:shortcuts -->

Plain Ctrl+V pastes too on Windows. On Linux it goes to the shell (quoted-insert) or to Vim (visual block) by default.
Settings › Keyboard › Paste turns "Ctrl+V pastes" on or off on either.

Likewise plain Ctrl+C copies on Windows while text is selected, and interrupts when nothing is. On Linux it always
interrupts by default. Settings › Keyboard › Copy turns "Ctrl+C copies a selection" on or off on either.

On Windows the name chip follows `cd` only when your shell reports its folder: see
[Windows: let the chip follow `cd`](docs/windows-cd.md).

## Coding agents

tiili comes with a [Claude Code](https://claude.com/claude-code) skill, `tiili-tiles`, that fans work out into
panes: one pane per task, each running its own Claude session. Its first recipe reviews pull requests side by
side: ask Claude to review PRs 12 and 15 (or just "the open PRs" for the three most recent), and each gets its own
git worktree and pane. It needs [`gh`](https://cli.github.com) (signed in with `gh auth login`), `claude` and
`tiili` on your PATH, and Claude Code has to run inside a tiili pane: `tiili open` works only from one.

Turn it on in Settings → Integrations: tick it and save. Untick it and save to remove it. You can also install it
with:

```sh
tiili install-claude-skill
```

or copy [`integrations/claude/skills/tiili-tiles/SKILL.md`](integrations/claude/skills/tiili-tiles/SKILL.md) to
`~/.claude/skills/tiili-tiles/SKILL.md`.

### Letting agents see and use your panes

Right-click a pane and choose **Share with Agents** to let coding agents read it and type into it; a small robot
then shows beside its chip, and **Stop Sharing with Agents** takes it back. Sharing lasts until the pane's program ends.
Inside a pane, an agent uses `tiili read PANE` and `tiili send PANE --enter -- CMD`. These work on its own pane, on
panes it opened with `tiili open`, and on panes you shared.

To share every pane without asking, tick **Share every pane with agents** in Settings → Integrations. Each pane is
then shared as it opens, the ones tiili reopens at launch included; ticking it shares the open panes and unticking it
stops sharing them.

An agent that runs outside tiili, such as Claude Code in the Claude desktop app, reaches shared panes through
`tiili mcp`, an MCP server with the tools `list_panes`, `read_pane` and `send_to_pane`. Add it to Claude Code with
the full path to the `tiili` command, for example:

```sh
claude mcp add --scope user tiili -- ~/Applications/tiili.AppImage mcp
```

`tiili mcp` finds the running app through a file only your user can read, and can never reach a pane you have not
shared. While **Share every pane with agents** is ticked, its fourth tool, `open_pane`, also starts a program in a new
pane of the focused window, shared like the rest; with the box unticked, tiili refuses it. Its fifth, `close_pane`,
closes a pane `open_pane` opened, while that pane is still shared, and never one you opened.

To let an agent look at a pane or type into it, right-click the pane and choose **Share with Agents**; a robot shows
beside its chip until its program ends. `tiili read PANE` prints the pane's text and `tiili send PANE -- TEXT`
types into it, from your own panes, panes you opened and shared ones. For an agent outside tiili, such as Claude in
the desktop app, `tiili mcp` serves the shared panes over MCP.

Settings → Integrations can also give each subagent a pane of its own beside the agent that started it, showing its
work as it happens and closing when it is done: **Claude Code subagent panes** and **Oh My Pi subagent panes**. With
them on, a pane that ran the agent when tiili quit or crashed offers that agent's own session when tiili reopens: Up
then Enter runs `claude --resume <id>` or `omp --restore <session>`, each pane its own. See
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
