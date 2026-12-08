# Spec Delta

## MODIFIED Requirements

### Requirement: Integrations install only when asked
tiili SHALL install or uninstall an integration only when the user saves the Integrations tab with its checkbox changed. Startup, first run and app updates SHALL never install or uninstall one; linking an already installed Oh My Pi integration into a new omp profile is not an install.

#### Scenario: First run
- **WHEN** tiili starts for the first time with `omp` and `claude` on PATH
- **THEN** no integration is installed

### Requirement: Oh My Pi subagent panes integration
Turning it on SHALL write the app's bundled omp extension to an `integrations/omp-subagent-panes` folder in the app data dir and run `omp plugin link` on it for the default profile and every named profile; turning it off SHALL run omp's plugin uninstall for each and remove the folder. It SHALL need only tiili and omp.

#### Scenario: Turn on
- **WHEN** the user ticks Oh My Pi subagent panes and saves, with a profile `work`
- **THEN** the folder holds the extension and it was linked for the default profile and for `work`

#### Scenario: Turn off
- **WHEN** the user unticks it and saves
- **THEN** no profile lists the extension and the folder is gone

### Requirement: Claude Code subagent panes integration
Turning it on SHALL add tiili's `SessionStart`, `SubagentStart` and `SubagentStop` command hooks, which run `tiili claude-hook`, to `~/.claude/settings.json`, replacing any it added before; turning it off SHALL remove them. Either SHALL change only the file's `hooks` entry, and SHALL leave a file that is not a JSON object as it is and show an error and a fix. Its box SHALL be ticked when the file holds tiili's `SubagentStart` hook.

#### Scenario: Turn on beside the user's hooks
- **WHEN** `~/.claude/settings.json` has the user's own settings and a `SubagentStop` hook, and the user ticks Claude Code subagent panes and saves
- **THEN** the file has tiili's three hooks as well, the user's hook and every other entry are unchanged and in place, and unticking and saving gives back the same settings

#### Scenario: Settings file is broken
- **WHEN** `~/.claude/settings.json` is not valid JSON and the user ticks Claude Code subagent panes and saves
- **THEN** the file is unchanged and the row shows the error and a fix

### Requirement: Claude Code subagent hook stays quiet elsewhere
Outside a tiili pane, or for any input other than a session's start or a subagent's start or stop, `tiili claude-hook` SHALL do nothing, print nothing and exit 0. With `TIILI_SUBAGENT_PANES=0` it SHALL ignore subagents.

#### Scenario: Outside tiili
- **WHEN** Claude Code with the hooks installed runs outside a tiili pane and starts a subagent
- **THEN** no pane opens and the hook prints nothing and succeeds

#### Scenario: Subagent panes off
- **WHEN** `TIILI_SUBAGENT_PANES=0` and Claude Code starts in a pane
- **THEN** the session is still recorded and no subagent pane opens

## ADDED Requirements

### Requirement: Claude Code reports its session
On `SessionStart` in a tiili pane, `tiili claude-hook` SHALL record `claude --resume <session id>` as the pane's resume command, with the session's transcript.

#### Scenario: Clear
- **WHEN** the user runs `/clear`
- **THEN** the pane's resume command names the new session

### Requirement: Oh My Pi reports its session
The extension SHALL record `omp --restore <session file>` for the pane when the main agent's session starts, switches or branches, adding `--profile <name>` when omp runs a named profile. `TIILI_SUBAGENT_PANES=0` SHALL not stop this.

#### Scenario: New session
- **WHEN** the user runs `/new` in omp
- **THEN** the pane's resume command names the new session file

### Requirement: Profiles made later
With the Oh My Pi integration on, tiili SHALL link it into any omp profile that lacks it when tiili starts.

#### Scenario: New profile
- **WHEN** the integration is on, the user creates a profile `work` and tiili is restarted
- **THEN** omp in `work` loads the extension
