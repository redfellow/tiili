# session-restore Specification

## Purpose
Reopen tiili after it ends with the windows, panes, layout, folders and scrollback it had, without re-running programs.

## Requirements

### Requirement: Windows and panes reopen
On launch tiili SHALL reopen the windows open when the app last ended (quit, or closing the last window), each with its rect, maximised/fullscreen state, tiling mode, pane order, column and row sizes, focused pane, and per pane its kind, folder, font zoom and chip title. A window closed while others stayed open, or whose last pane exited, SHALL not reopen; with nothing saved one fresh window opens.

#### Scenario: Two windows reopen
- **WHEN** two windows with three and one panes are open, resized, and the user quits and relaunches
- **THEN** both windows open with the same panes, folders, sizes, order and focus

#### Scenario: Closed window forgotten
- **WHEN** the user closes the second window, then quits and relaunches
- **THEN** only the first window reopens

#### Scenario: Heynote pane
- **WHEN** a window had a Heynote pane
- **THEN** it reopens as a Heynote pane with its notes

### Requirement: Scrollback restored
When the restore setting is on, each shell pane SHALL show its saved normal-buffer scrollback, never a full-screen program's alternate screen, above a dim "restored from last session" divider. Scrollback SHALL be saved when the app ends; after a crash panes reopen without it.

#### Scenario: Scrollback above the divider
- **WHEN** a pane had output and the user quits and relaunches
- **THEN** the output shows above the divider and a new prompt below it

### Requirement: Programs are not re-run
tiili SHALL never re-run a program on restore. A pane SHALL show a dim command reminder, or a connected-host reminder for a remote pane. Output-derived command and host metadata SHALL be display only and SHALL NOT populate shell history. Only an explicit agent resume command recorded through the authenticated control channel may seed history in a local pane. A remote pane SHALL never seed history.

#### Scenario: Command reminder is display only
- **WHEN** a zsh pane was running `npm run dev` at quit and tiili relaunches
- **THEN** the pane shows `— was running: npm run dev —`, nothing runs, and tiili does not add that command to shell history

#### Scenario: Remote output claims a local host
- **WHEN** remote output reports a local host and a command before tiili quits and relaunches
- **THEN** the reported command is not added to local history, even though the saved pane has no remote host

#### Scenario: Remote command is not seeded
- **WHEN** a pane connected to a host had a recorded command at quit and tiili relaunches
- **THEN** the pane shows `— was connected to <host> —` and the command is not added to the local shell's history

### Requirement: Missing folder
A pane whose saved folder no longer exists SHALL open in the nearest existing parent folder, else home, with a short dim note.

#### Scenario: Folder deleted
- **WHEN** a pane's folder was deleted between launches
- **THEN** it opens in the nearest existing parent and shows the note

### Requirement: Session storage
The session SHALL be stored as a versioned `session.json` with one scrollback file per pane in tiili's app data folder, readable by the user only. Layout, panes and folders SHALL be written shortly after each change. An unreadable or unknown-version file SHALL be ignored.

#### Scenario: Corrupt session
- **WHEN** session.json is not valid JSON
- **THEN** tiili opens one fresh window

### Requirement: Minimized panes reopen minimized
A pane minimized when the app ended SHALL reopen minimized in its tab, with its folder, zoom, title and scrollback. Its program SHALL not run again. Its badge SHALL read `was running: <command>` when a command was recorded. Restoring it SHALL use the same reminder and history rules as other restored panes.

#### Scenario: Dev server badge after relaunch
- **WHEN** a minimized pane was running `npm run dev` at quit and tiili relaunches
- **THEN** the bar shows a badge reading `was running: npm run dev` and nothing runs

#### Scenario: Restore a command reminder
- **WHEN** the user clicks that badge
- **THEN** the pane is in the grid with its command reminder, and tiili does not add the reported command to history

### Requirement: Agent resume command offered
When a local pane's agent has recorded a resume command through the authenticated control channel, the restored pane SHALL show `— was running: <command> · resume: <resume command> —`. With command restoration enabled, it SHALL be the newest shell history entry. Output-derived commands SHALL NOT be a fallback for absent or invalid resume commands. Nothing SHALL run until the user runs it. A remote pane SHALL show and seed none.

#### Scenario: Resume an omp session
- **WHEN** two panes in one folder run omp in different sessions and the user quits and relaunches
- **THEN** each pane names its own session, nothing runs, and Up then Enter resumes that session

#### Scenario: Claude Code
- **WHEN** a pane ran `claude` at quit with the hooks installed
- **THEN** Up puts `claude --resume <id>` of that session on the prompt

#### Scenario: Minimized pane
- **WHEN** a minimized agent pane is restored from its badge after relaunch
- **THEN** it shows the same line and Up gives the resume command

#### Scenario: Remote pane
- **WHEN** a pane connected to a host has a recorded resume command
- **THEN** the pane shows `— was connected to <host> —` and nothing is added to history

### Requirement: Resume command lifetime
The resume command SHALL be saved with the pane's layout, so it survives a crash. It SHALL be dropped once the agent has exited while tiili runs. An agent ended by tiili itself quitting SHALL keep it. With Restore scrollback and commands off it SHALL not be saved.

#### Scenario: Agent exited before quit
- **WHEN** the user exits omp, runs `npm run dev` and quits
- **THEN** the pane shows `npm run dev` as a reminder, offers no resume command, and adds nothing to history

#### Scenario: Crash
- **WHEN** tiili is killed while a pane runs an agent, and relaunched
- **THEN** the pane offers the resume command

#### Scenario: Setting off
- **WHEN** Restore scrollback and commands is off
- **THEN** `session.json` holds no resume command

### Requirement: Session that cannot be resumed
When the transcript a resume command was reported with no longer exists, or was never written, the pane SHALL reopen as it would without a resume command.

#### Scenario: Agent with no messages yet
- **WHEN** the user starts omp, sends nothing and quits
- **THEN** after relaunch the pane shows `omp` as a reminder and adds nothing to history
