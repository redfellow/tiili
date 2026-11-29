# notices Specification

## Purpose

Tell the user in plain words when something they asked for went wrong, in a strip outside the panes, so an error
never lands in a pane's terminal on top of a running program, and never shows only in the console.

## Requirements

### Requirement: Errors show as notices outside the panes
When an action the user asked for fails (copy, paste, opening Settings, a new pane, tab or window, closing or moving a
pane or tab, opening a link, applying or saving a setting), tiili SHALL show a notice saying what failed in plain words,
with the raw error as its tooltip and in the console. Such errors SHALL NOT be written into a pane's terminal. Only a
shell that could not start SHALL say so in its own pane's terminal, and only a window that could not open any pane
SHALL show the error in place of the panes.

#### Scenario: Paste with nothing to paste
- **WHEN** vim runs full screen in the focused pane and the user pastes while the clipboard holds an image
- **THEN** a notice reads "Couldn't paste: the clipboard is empty or not text." and nothing is written into the pane

#### Scenario: Settings window fails to open
- **WHEN** the user clicks the Settings button and the settings window cannot open
- **THEN** a notice reads "Couldn't open Settings."

### Requirement: Notice strip
Notices SHALL show at the bottom centre of the window, above the panes, in the brand tokens' surface colours, an error
marked with the accent colour. A notice SHALL never take the keyboard from the focused pane: neither it nor its
dismiss button SHALL be a keyboard stop, and clicking them SHALL leave the focus where it is. An error notice SHALL
have the alert role and an info notice the status role.

#### Scenario: Dismissing keeps the keyboard in the pane
- **WHEN** an error notice shows and the user clicks its ×
- **THEN** the notice goes and the next key typed reaches the focused pane's shell

### Requirement: Notice timing and stacking
An info notice SHALL go after 5 seconds and an error notice after 10 seconds or when dismissed; while the pointer is
over a notice it SHALL stay. The same message again SHALL replace the notice showing it rather than add another, and at
most three notices SHALL show, the oldest giving way.

#### Scenario: A repeated error does not stack
- **WHEN** the user presses paste three times with nothing on the clipboard
- **THEN** one notice shows
