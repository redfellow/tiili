# keyboard-shortcuts Specification

## Purpose
Let people find tiili's features and their keys inside the app, on every platform: a Keyboard Shortcuts sheet made from the shortcut list, fuller pane right-click menus with each item's shortcut, a macOS menu bar that names every action, and right-click menus that work from the keyboard.

## Requirements

### Requirement: Keyboard Shortcuts sheet
⌘/ on macOS and Ctrl+Shift+/ on Windows and Linux SHALL open a Keyboard Shortcuts sheet, made from the same shortcut list as the README tables, showing the current platform's keys grouped as Panes, Focus, Tabs, Layout, Clipboard and find, View, and Window and app. Plain Ctrl+/ SHALL stay with the shell, and no key of the shortcut SHALL reach the shell.

#### Scenario: Open and close
- **WHEN** the user presses ⌘/ (Ctrl+Shift+/ on Windows and Linux) in a pane, then Escape
- **THEN** the sheet opens with its filter focused, then closes and the pane has the keyboard again

### Requirement: Keyboard Shortcuts sheet use
The same key SHALL close the sheet, as SHALL Escape and its Close button; closing it SHALL give the keyboard back to the focused pane. It SHALL also open from the top bar's Keyboard shortcuts button, the pane's right-click menu and, on macOS, Help › Keyboard Shortcuts. Typing SHALL filter its rows by label, group or keys; the list SHALL scroll, and Tab SHALL stay inside the sheet while it is open.

#### Scenario: Filter by typing
- **WHEN** the sheet is open and the user types "minimize"
- **THEN** only Minimize pane and Restore the pane minimized last show, under Panes

#### Scenario: Keys as the settings have them
- **WHEN** on Windows or Linux the Alt keys setting is off
- **THEN** the sheet shows Focus pane 1–9 and Focus the pane on that side as off in Settings, without keys

#### Scenario: Plain Ctrl+V and Ctrl+C
- **WHEN** on Windows Ctrl+V pastes and Ctrl+C copies are on
- **THEN** the sheet lists Ctrl+Shift+V or Ctrl+V for Paste, and Ctrl+Shift+C or Ctrl+C for Copy with a note that Ctrl+C copies only while text is selected

### Requirement: Pane right-click menu
Right-clicking a terminal pane SHALL show, after any link items: Copy, Paste and Select All; Find…; New Pane, New Tab, Move to Tab ▸, Move to New Window and Move to Window ▸ (as pane-tiling says); Zen Mode, and Minimize Pane when the tab has more than one pane; Settings… and Keyboard Shortcuts…; then Close Pane, the groups set off by separators. Each item with a shortcut SHALL show the platform's keys for it.

#### Scenario: Shortcut hints
- **WHEN** the user right-clicks a pane on Windows
- **THEN** New Pane shows Ctrl+Shift+T, Find… shows Ctrl+Shift+F and Close Pane shows Ctrl+Shift+W

#### Scenario: One pane
- **WHEN** the shown tab has one pane and the user right-clicks it
- **THEN** the menu has no Zen Mode or Minimize Pane item

### Requirement: macOS menu bar
On macOS the menu bar SHALL hold the app menu, Shell, Edit, View, Window and Help menus. Shell SHALL hold New Window, Move to New Window, Move to Window ▸, New Pane, Close Pane, Open Heynote, the focus items with Focus the Pane That Needs You, Move Pane ▸ (Left, Right, Up, Down), Minimize Pane, Restore Last Minimized Pane and the tab items.

#### Scenario: Shell menu
- **WHEN** the user opens the Shell menu on macOS
- **THEN** it lists the pane, focus, minimize and tab items, each with the keymap's keys

### Requirement: macOS View and Help menus
The View menu SHALL hold Zen Mode, Larger Text, Smaller Text, Reset Text Size and Reset Layout. The Help menu SHALL hold Keyboard Shortcuts, tiili Website and Release Notes, the last two opening the project site and the releases page in the browser. Each item SHALL show the same keys as the keymap.

#### Scenario: View menu
- **WHEN** the user chooses View › Reset Layout
- **THEN** the shown tab's rows and columns return to equal sizes, as with ⌃⌘0

#### Scenario: Help menu
- **WHEN** the user chooses Help › Keyboard Shortcuts
- **THEN** the Keyboard Shortcuts sheet opens in the focused window

### Requirement: Keyboard in the HTML right-click menu
The HTML right-click menu (the minimized badges' menu, and every menu in the browser preview) SHALL open with its first item focused. Down and Up SHALL move between items, wrapping, Home and End SHALL go to the first and last, Enter or Space SHALL choose the focused item, and Escape SHALL close the menu and give the focus back to where it was. A submenu SHALL show as its label with its items indented under it.

#### Scenario: Choose from the keyboard
- **WHEN** the user right-clicks a minimized badge, presses Down twice and Enter
- **THEN** the third item is carried out and the menu closes

#### Scenario: Escape
- **WHEN** an HTML menu is open and the user presses Escape
- **THEN** the menu closes and the element focused before it has the focus again
