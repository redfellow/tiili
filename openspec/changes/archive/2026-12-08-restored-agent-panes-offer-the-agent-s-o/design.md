# Design

## Context

See proposal.md. Today `SessionRegistry::running` (`pty.rs`) gives each saved pane its command line (from the shell integration, cleared at the prompt by `CommandLineScanner`) and foreground program. `paneRestore` (`session.ts`) turns these into the preface and the history line. Both integrations already run inside panes with `TIILI_SOCKET`/`TIILI_PANE`.

## Goals / Non-Goals

**Goals:** one report path for any agent; a stale or foreign session is never offered where tiili can tell.

**Non-Goals:** see proposal.md. A restored offer the user does not run is gone at the next quit, as the command line is today.

## Decisions

**The record lives in the Rust session registry.** `set-resume` stores `{argv, file, pid}` per session; `running()` returns it; an event to the pane's window triggers the usual debounced save. Keeping it there means pane moves need nothing extra and the clearing signals are local. Not exposed over `tiili mcp`.

**tiili decides when it is gone; agents never clear it.** Quitting tiili hangs up the agent, so `session_shutdown` or `SessionEnd` handlers would erase the record just when it is needed. It is dropped when any of these says the agent left:
- the shell integration's prompt mark (zsh, bash, fish, PowerShell);
- the recording pid is no longer alive;
- macOS/Linux: the shell itself is in the foreground (not for panes started with a command, where there is no shell);
- Windows without a pid: the shell has no running child (`working::shell_child`).

**Owner rule for nested agents.** First reporter with a live pid owns the pane. On Unix its process group must also be the pty's foreground group, which rejects helpers started in their own group. Alternative, inspecting the agent's environment or arguments, differs per agent.

**Windows Claude Code has no usable pid** (Git Bash `$PPID`, see `watchable_pid`). Such reports are accepted latest-wins.

**Transcript check happens on load.** The app drops a saved resume whose `file` does not exist while preparing `Restored`, next to the folder check, so `session.ts` stays pure.

**Argv is saved, the line is built at restore.** Words outside a safe set are single-quoted; an embedded quote is escaped `'\''` on macOS/Linux and `''` on Windows (PowerShell).

**Minimized badge keeps naming the command.** A session path does not fit a badge; the resume line shows when the pane is restored.

**omp events.** `session_start`, `session_switch` (reasons new, resume, fork) and `session_branch`, as emitted by omp 19.4.8, skipping subagents and runs without a UI (`omp -p`). Profile comes from `OMP_PROFILE`, which omp sets whenever a profile is active.

**Claude hook.** `SessionStart` is parsed before the subagent checks, ignored when it carries `agent_id`, and installed `async` so it does not delay startup. Installed users get it through `refresh_installed`.

**omp profiles.** Profiles are the folders of `profiles` in omp's config folder (`~/.omp`, or `~/$PI_CONFIG_DIR`) and in its data folder `$XDG_DATA_HOME/omp` when that exists. A profile keeps its plugins in its data-folder copy when there is one, else in its config-folder one, as omp chooses; whether it is linked is read from `plugins/node_modules/tiili-subagent-panes` there. An app started from the Dock or a launcher lacks the shell's variables, so `XDG_DATA_HOME` and `PI_CONFIG_DIR` are read from the login shell with `PATH`, used to find the profiles, and set when omp runs. Startup reads them in the background only while the omp integration is installed, then runs omp only for a profile that lacks the extension. A failure at Save names the profile and the command to run.

## Risks / Trade-offs

- [A helper agent reports in a pane whose own agent has no integration] -> the foreground-group check catches detached helpers; otherwise the helper's session is offered until it exits.
- [Windows Claude Code: nested sessions overwrite] -> documented limit.
- [A user removes the extension from one profile by hand] -> the next start links it again; untick the integration to remove it.
- [`--restore` continues the interrupted turn on Enter] -> intended; the line is shown first.
- [Any program in a pane can set the offered command] -> same trust as the command line it can already report; the command is shown before it can be run.
