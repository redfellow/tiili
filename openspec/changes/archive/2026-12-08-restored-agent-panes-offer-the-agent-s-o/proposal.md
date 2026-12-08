# Proposal

## Why

A restored pane that was running a coding agent offers the command that started it (`omp`, `claude`), which begins a new session. The user has to find the right session id for each pane by hand, and the agents' own "continue latest" options pick the same session for every pane in a folder.

## What Changes

- Agents tell tiili the session they are in, through a new `tiili set-resume` command, and again when the session changes.
  - Oh My Pi: the bundled extension reports `omp [--profile <name>] --restore <session file>`.
  - Claude Code: a new `SessionStart` hook reports `claude --resume <session id>`.
- A restored pane shows the resume command and offers it as the newest history entry. Nothing runs by itself.
- The command is kept in `session.json`, so it survives a crash, and is dropped once the agent has exited.
- Reports from agents nested inside the pane's agent do not replace its session.
- The omp integration is linked into every omp profile, not only the default one.
- Both integrations' descriptions in Settings mention resuming. Installed ones gain it on app update.

Out of scope: keeping the flags an agent was started with (other than omp's `--profile`), remote panes, and announcing the command with an escape sequence.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `session-restore`: a restored agent pane offers the agent's resume command.
- `agent-integrations`: both integrations report the session; the omp one covers every profile.
- `pane-control`: a command with which a program in a pane records its resume command.

## Impact

`src-tauri/src/` (`control.rs`, `control_server.rs`, `control_app.rs`, `cli.rs`, `claude_hook.rs`, `integrations.rs`, `pty.rs`, `command.rs`, `session*.rs`), `src/` (`session.ts`, `panes.ts`, backends), `integrations/subagent-panes/`. `session.json` gains an optional field; older files and older tiili versions are unaffected.
