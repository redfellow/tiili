# pane-attention Specification

## Purpose
Show which tiili terminal pane is waiting for the user, from the bell and notification escape codes, in the pane, the top bar, the OS and desktop notifications.

## Requirements

### Requirement: Attention signals
A terminal pane SHALL hear BEL, OSC 9 (except ConEmu `9;<n>;…` codes such as `9;4` and `9;9`), OSC 777 `notify;<title>;<body>` and basic OSC 99 as attention signals, with a BEL that only ends an OSC not counted. An OSC 9 and a BEL arriving together SHALL count as one signal keeping the message. Heynote panes SHALL never be marked.

#### Scenario: OSC 9 message
- **WHEN** an unfocused pane receives `ESC ] 9 ; Build done BEL`
- **THEN** the pane is marked with the message `Build done`

#### Scenario: ConEmu progress ignored
- **WHEN** a pane receives `ESC ] 9 ; 4 ; 1 ; 50 BEL`
- **THEN** the pane is not marked

### Requirement: Attention message safety
Message text SHALL have control characters removed and be shown as plain text, and a report over 4096 bytes SHALL be ignored. One pane SHALL fire at most once every 2 seconds.

#### Scenario: Hostile file
- **WHEN** the user cats a file holding a thousand BELs in an unfocused pane
- **THEN** the pane is marked once and at most one notification is sent

### Requirement: Needs-you state
A pane SHALL be marked only when it is not the focused pane in the front window. Focusing it in the front window SHALL clear the mark at once, as SHALL its exit or close. The mark SHALL move with the pane to another window. A bell in the pane the user is looking at SHALL do nothing.

#### Scenario: Focus clears
- **WHEN** a marked pane is focused in the front window
- **THEN** its mark clears

#### Scenario: Mark moves
- **WHEN** a marked pane is moved to another window
- **THEN** it is still marked there and still counted

### Requirement: Attention look
A marked pane's chip SHALL show a small brick at its start, before the place text, in the pane's tint label colour (accent on the neutral chip), pulse once when the mark arrives (not under prefers-reduced-motion), and show the message in its tooltip with the chip text unchanged. The marked pane SHALL not be dimmed or desaturated, and nothing SHALL be drawn on its top edge. The window title SHALL not change.

#### Scenario: Marked chip
- **WHEN** an unfocused pane in `api` running `claude` is marked with `Waiting for input`
- **THEN** its chip shows the brick then `api · claude`, its tooltip includes `Waiting for input`, and its content is at full opacity

### Requirement: Attention count and next pane
The top bar SHALL show the count of marked panes across all windows; clicking it SHALL do the same as the shortcut. Cmd+J on macOS and Ctrl+Shift+J on Windows and Linux SHALL focus the oldest marked pane in any window and bring that window to the front. tiili SHALL never move focus by itself.

#### Scenario: Click the count
- **WHEN** two panes are marked and the user clicks the count in the top bar
- **THEN** the oldest marked pane's window comes to the front with that pane focused, and the count shows 1

#### Scenario: Next pane in another window
- **WHEN** the oldest marked pane is in another window and the user presses the shortcut
- **THEN** that window comes to the front with that pane focused, and the count drops by one

### Requirement: Attention outside tiili
When no tiili window is in front, a new mark SHALL badge the app icon with the count of marked panes (macOS Dock badge, Windows taskbar brick overlay per window, Linux launcher badge where supported) and request user attention once (Dock bounce, taskbar flash, urgency hint), or until the user returns when Bounce/flash is "Until I return", or not when it is "Never". The badge SHALL follow the count and nothing SHALL be shown at OS level while a tiili window is in front.

#### Scenario: Agent finishes while in another app
- **WHEN** tiili is in the background and two panes are marked
- **THEN** the app icon shows 2 and attention was requested once per mark

### Requirement: Desktop notifications
With Notify set to Messages, an OSC 9, 777 or 99 message SHALL send a desktop notification titled with the chip's `<place> · <command>` and with the message as body; with "Messages and bells" bells SHALL send one too; Off sends none. A pane SHALL send at most one until its mark clears, and marks within about 2 seconds SHALL be summarised as `N panes need you`.

#### Scenario: Three panes at once
- **WHEN** three panes send messages within a second
- **THEN** one notification `3 panes need you` is shown

### Requirement: Notification clicks
Where the platform delivers a notification click to the app, clicking SHALL focus that pane and bring its window to the front; otherwise it SHALL bring tiili forward. macOS SHALL ask permission at the first notification, not at startup.

#### Scenario: Click a notification
- **WHEN** the user clicks a pane's notification on a platform that delivers clicks
- **THEN** that pane's window comes to the front with the pane focused

### Requirement: Attention in Zen mode
Hidden panes SHALL still be marked by attention signals. While any hidden pane in a Zen window is marked, the lit Zen icon SHALL show a small dot. The next-pane shortcut SHALL show the marked pane in Zen.

#### Scenario: Bell in a hidden pane
- **WHEN** Zen is on and a hidden pane rings the bell
- **THEN** the Zen icon shows a dot, and ⌘J shows that pane in Zen and the dot goes

### Requirement: Attention in background tabs
A background tab with marked panes SHALL show a brick and the count of its marked panes in the tab strip, and no output-activity mark. The next-pane shortcut SHALL show the tab holding the marked pane before focusing it.

#### Scenario: Mark in a background tab
- **WHEN** a pane in a hidden tab rings the bell and the user presses ⌘J
- **THEN** the tab showed a brick and `1`, and now it is shown with that pane focused and the mark cleared

### Requirement: Attention from the command line
`tiili attention [MSG]` SHALL mark the caller's own pane as an attention signal with MSG as the message, through the same safety, rate limit and needs-you rules as escape-code signals. `tiili attention --clear` SHALL clear the caller's mark. It SHALL never act on another pane or move focus.

#### Scenario: Agent asks for the user
- **WHEN** a process in an unfocused pane runs `tiili attention "Review ready"`
- **THEN** the pane is marked with `Review ready`, counted, and a notification is sent as for OSC 9

#### Scenario: Focused pane
- **WHEN** the caller's pane is the focused pane in the front window
- **THEN** nothing is marked

#### Scenario: Agent clears
- **WHEN** a marked pane's process runs `tiili attention --clear`
- **THEN** its mark clears

### Requirement: Attention for minimized panes
A minimized pane SHALL be marked, counted, notified and reached by the attention shortcut as any other unfocused pane. When its process exits with a non-zero code while minimized, it SHALL be marked with the message `exited with code N`.

#### Scenario: Crash while minimized
- **WHEN** a minimized pane's process exits with code 1 while the window is in the background
- **THEN** the pane is marked `exited with code 1`, the attention count rises, and the app icon is badged

#### Scenario: Clean exit
- **WHEN** a minimized pane's process exits with code 0
- **THEN** no mark is added
