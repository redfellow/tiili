# Subagent panes

When a coding agent running in a tiili pane starts a subagent, tiili opens a new pane beside it that shows the
subagent's work live: its task, tool calls, short tool results and replies. When the subagent finishes, the pane
says so and closes by itself 3 seconds later (any key closes it sooner, Ctrl-C at any time).

The subagent still runs inside its agent as before. The pane only reads the subagent's transcript file, so the
agent's own subagent features (worktrees, budgets, results, its own subagent view) work as usual. The pane is
read-only: to steer a subagent, use the agent's own UI.

Supported now: **Claude Code** (`claude`) and **Oh My Pi** (`omp`).

The same integrations also let a pane resume its agent's session after tiili quits, crashes or restarts: see
[Resume after relaunch](#resume-after-relaunch).

## Needs

- tiili, with the agent running inside a tiili pane (the pane gives it `TIILI_SOCKET` and puts `tiili` on `PATH`).
  The viewer is `tiili follow`, part of tiili itself: nothing else, Node included, is needed.

## Claude Code

Turn on **Claude Code subagent panes** in tiili's Settings → Integrations and save. tiili adds three hooks to
`~/.claude/settings.json`, `SessionStart`, `SubagentStart` and `SubagentStop`, and changes nothing else in the file;
unticking it takes them out again. All run the same command:

```sh
[ -z "$TIILI_SOCKET" ] || tiili claude-hook --pid "$PPID"
```

Outside a tiili pane it does nothing, so Claude Code sessions elsewhere are untouched. Then start `claude` in a tiili
pane. Each subagent (the Agent tool, including background ones) gets a pane titled after its agent type and the
start of its id. Claude Code's own helper agents, which come without an agent type, do not. To turn it off inside
tiili, set `TIILI_SUBAGENT_PANES=0` (resume keeps working). Claude Code holds back hooks in a folder until you accept its trust dialog for
it.

How it works: on `SubagentStart`, `tiili claude-hook` reads the hook's JSON on stdin and runs

```sh
tiili open --key claude-subagent-<id> --title "<agent type> · <id>" --cwd <cwd> -- \
  tiili follow <session>/subagents/agent-<id>.jsonl --done <marker> --pid <claude pid>
```

with the marker in a `tiili-claude-subagents` folder in the temp folder. A Claude Code transcript has no end record
of its own, so on `SubagentStop` the hook creates the marker, and the pane says the subagent finished and closes. On
Windows, where hooks run in Git Bash and `$PPID` is not a Windows process id, the marker alone ends it.

## Oh My Pi

Turn on **Oh My Pi subagent panes** in tiili's Settings → Integrations and save. tiili writes the extension it
carries to `integrations/omp-subagent-panes` in its app data folder and runs `omp plugin link` on it, for the default
profile and for each profile in `~/.omp/profiles` (`omp --profile <name> plugin link …`); a profile made later gets
it the next time tiili starts. Unticking it runs `omp plugin uninstall tiili-subagent-panes` in each profile that has
it and removes the folder. When tiili updates, it rewrites the folder with the new version's extension.

From a checkout you can instead link this folder (keep the checkout where it is; the link points at it), or load it
for one run:

```sh
omp plugin link /path/to/tiili/integrations/subagent-panes/omp
omp -e /path/to/tiili/integrations/subagent-panes/omp/index.ts
```

Then start `omp` in a tiili pane. Each subagent (the `task` tool, eval `agent()`, `/tan` clones; not the advisor)
gets a pane titled after the agent and its id. Outside tiili the extension does nothing. To turn the subagent panes
off inside tiili, set `TIILI_SUBAGENT_PANES=0` (resume keeps working).

How it works: omp runs every extension again in each subagent session, so `session_start` fires once per subagent
with `ctx.agent.kind === "sub"`. The extension then runs

```sh
tiili open --key omp-subagent-<id> --title "<agent> · <id>" --cwd <cwd> -- tiili follow <session file> --pid <omp pid>
```

`--key` keeps it to one pane per subagent. The viewer stops when omp writes the subagent's `session_exit` record, or
when the omp process is gone.

## Resume after relaunch

tiili never runs a program again by itself when it reopens. A pane that was running a command shows
`— was running: <command> —`, and Up then Enter runs it again. For an agent that would start a new session, so with
these integrations on the agent tells tiili which session it is in, and tiili offers that instead:

```text
— was running: omp · resume: omp --restore /Users/me/.omp/agent/sessions/…/2026-12-07T21-56-25Z_01a2….jsonl —
```

Up puts the resume command on the prompt; Enter runs it. Several agents in one folder each get their own session.

- **Oh My Pi**: `omp --restore <session file>`, with `--profile <name>` when omp ran a profile. `--restore` resumes
  the session and goes on with the turn and subagents its last run left unfinished. The extension reports when omp
  starts and again on `/new`, `/resume`, fork and branch. A run without a UI (`omp -p`) reports nothing.
- **Claude Code**: `claude --resume <session id>`, reported by the `SessionStart` hook, so also after `/clear`.
  Flags `claude` was started with (a permission mode, a model) are not carried over.

The command is saved in tiili's session file as soon as the agent reports it, so it is there after a crash too. It
is dropped when the agent exits while tiili runs, when its session file no longer exists, and when **Restore
scrollback and commands** is off. A remote pane never offers one.

Under the hood both call

```sh
tiili set-resume [--pid PID] [--file SESSION_FILE] -- COMMAND [ARG...]
```

which any program in a pane can use. While the process given with `--pid` runs, reports from other processes are
ignored, so an agent that another agent starts (`claude -p` from a script) does not take the pane over; on macOS and
Linux a process that is not in the pane's foreground is ignored too. On Windows Claude Code's hook has no usable
process id, so there the latest report wins.

## The viewer on its own

```sh
tiili follow FILE [--title TEXT] [--pid PID] [--done MARKER]
```

`FILE` is an Oh My Pi session file or a Claude Code transcript (`.jsonl`). It waits for the file to appear and
follows it. It stops at an Oh My Pi `session_exit` record, when `MARKER` exists, or when process `PID` has exited,
then exits 3 seconds later (sooner on a key press), which closes its pane. Terminal control sequences in the
transcript are stripped before printing.
