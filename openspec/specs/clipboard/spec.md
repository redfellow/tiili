# clipboard Specification

## Purpose
Copy and paste between the tiili terminal and the system clipboard with each platform's usual shortcuts and context menu, without taking Ctrl+C away from the shell.

## Requirements

### Requirement: Platform copy and paste shortcuts
The app SHALL copy the terminal selection and paste clipboard text with platform shortcuts: ⌘C, ⌘V and ⌘A (Select All) through an Edit menu on macOS; Ctrl+Shift+C, Ctrl+Shift+V and Ctrl+Shift+A (Select All, the whole terminal buffer) on Windows and Linux, where plain Ctrl+A stays the shell's start of line. The macOS Edit menu SHALL also have Find… (⌘F), Find Next (⌘G) and Find Previous (⇧⌘G) acting on the focused pane.

#### Scenario: macOS Edit menu
- **WHEN** the app runs on macOS
- **THEN** the menu bar has an Edit menu with Copy (⌘C), Paste (⌘V) and Select All (⌘A) that act on the terminal, and Find… (⌘F), Find Next (⌘G) and Find Previous (⇧⌘G) that act on the focused pane

#### Scenario: Select All
- **WHEN** the user presses Ctrl+Shift+A in a terminal pane on Windows or Linux
- **THEN** the whole terminal buffer is selected and the shell receives nothing

#### Scenario: Windows and Linux shortcuts
- **WHEN** the user presses Ctrl+Shift+C with text selected, or Ctrl+Shift+V, on Windows or Linux
- **THEN** the selection is copied, or the clipboard text is pasted into the shell, and the key is not sent to the shell

### Requirement: Ctrl+C still interrupts
On Windows and Linux plain Ctrl+C SHALL reach the shell as an interrupt, except that with the Ctrl+C copies setting on it copies a selection instead.

#### Scenario: Interrupt
- **WHEN** the user presses Ctrl+C without Shift, with the Ctrl+C copies setting off or nothing selected
- **THEN** the shell receives the interrupt character

### Requirement: Ctrl+V pastes setting
On Windows and Linux a "Ctrl+V pastes" setting SHALL make plain Ctrl+V paste like Ctrl+Shift+V, the key not reaching the shell. It SHALL default to on for Windows and off for Linux, where Ctrl+V stays with the shell (quoted-insert, Vim visual block). macOS SHALL leave Ctrl+V to the shell either way.

#### Scenario: Default per platform
- **WHEN** the setting was never changed and the user presses plain Ctrl+V
- **THEN** on Windows the clipboard is pasted, and on Linux and macOS the shell receives Ctrl+V

#### Scenario: Turned on and off
- **WHEN** the user turns Ctrl+V pastes on under Linux, or off under Windows, and presses plain Ctrl+V
- **THEN** on Linux the clipboard is pasted, and on Windows the shell receives Ctrl+V

### Requirement: Ctrl+C copies setting
On Windows and Linux a "Ctrl+C copies a selection" setting SHALL make plain Ctrl+C copy the pane's selection like Ctrl+Shift+C and then clear the selection, the key not reaching the shell. With nothing selected plain Ctrl+C SHALL reach the shell as an interrupt. It SHALL default to on for Windows and off for Linux. macOS SHALL leave Ctrl+C to the shell either way.

#### Scenario: Copy with a selection
- **WHEN** the setting is on, text is selected in the pane and the user presses plain Ctrl+C
- **THEN** the selection is copied and cleared, and the shell receives nothing

#### Scenario: Interrupt without a selection
- **WHEN** the setting is on, nothing is selected and the user presses plain Ctrl+C
- **THEN** the shell receives the interrupt character

#### Scenario: Turned off
- **WHEN** the setting is off and the user presses plain Ctrl+C with text selected
- **THEN** the shell receives the interrupt character

### Requirement: Right-click Copy and Paste
Right-clicking the terminal SHALL offer Copy, Paste and Select All, each with its shortcut, on all platforms (keyboard-shortcuts lists the rest of the menu). When the pointer is on a link, link items SHALL come first: Open Link and Copy Link (the target) for a URL or OSC 8 link; Open (absent for executables), Reveal in Finder / Show in Explorer / Show in Folder, and Copy Path (absolute) for a path.

#### Scenario: Context menu
- **WHEN** the user right-clicks the terminal
- **THEN** a menu with Copy, Paste and Select All appears and each acts on the terminal

#### Scenario: Context menu on a URL
- **WHEN** the user right-clicks a hovered URL
- **THEN** Open Link and Copy Link appear above Copy and Paste, and Copy Link copies the target

#### Scenario: Context menu on a path
- **WHEN** the user right-clicks a hovered existing path
- **THEN** Open, the platform's reveal item and Copy Path appear above Copy and Paste, and Copy Path copies the absolute path

### Requirement: Menus act on the focused window
On macOS the Edit, Shell and app menu items SHALL act only on the focused window.

#### Scenario: Copy with two windows open
- **WHEN** two windows are open and the user chooses Edit › Copy
- **THEN** only the focused window's focused pane copies its selection
