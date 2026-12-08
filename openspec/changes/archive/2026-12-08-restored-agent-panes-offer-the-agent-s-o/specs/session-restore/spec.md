# Spec Delta

## ADDED Requirements

### Requirement: Agent resume command offered
When a local pane's agent has recorded a resume command, the restored pane SHALL show `— was running: <command> · resume: <resume command> —`, and where history is seeded the resume command SHALL be the newest entry instead of the command line. Nothing SHALL run until the user runs it. A remote pane SHALL show and seed none.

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
- **THEN** the pane offers `npm run dev` and no resume command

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
- **THEN** after relaunch Up gives `omp`
