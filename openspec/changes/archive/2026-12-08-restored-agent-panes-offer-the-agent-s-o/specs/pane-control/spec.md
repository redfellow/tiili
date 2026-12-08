# Spec Delta

## ADDED Requirements

### Requirement: Record a resume command
`tiili set-resume [--pid PID] [--file PATH] -- COMMAND [ARG...]` SHALL record the command as the resume command of the pane it runs in, replacing that pane's earlier one. It SHALL affect no other pane. A command that is empty, too long or holds control characters SHALL be refused with a coded error.

#### Scenario: Report
- **WHEN** a program in a pane runs `tiili set-resume -- claude --resume abc`
- **THEN** the pane's saved entry holds that command

#### Scenario: Control characters
- **WHEN** an argument holds a newline
- **THEN** the command fails with a coded error and the pane keeps what it had

### Requirement: Nested agents do not take over
While the process that recorded a pane's resume command runs, a report naming another process SHALL be ignored. On macOS and Linux a report naming a process that is not in the pane's foreground SHALL be ignored too. An ignored report SHALL still exit 0.

#### Scenario: Helper agent
- **WHEN** a pane's Claude Code starts `claude -p` in a script
- **THEN** the pane still offers the outer session

#### Scenario: Same agent, new session
- **WHEN** the same omp process switches session and reports again
- **THEN** the new command replaces the old one
