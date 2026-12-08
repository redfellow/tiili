//! Settings → Integrations: tiili's integrations with coding agents, turned on and off from the app. Each one's
//! files are embedded in the binary, so an install needs nothing but tiili and the agent:
//!
//! - `omp-subagent-panes`: the Oh My Pi extension in `integrations/subagent-panes/omp/`, written to
//!   `<app data>/integrations/omp-subagent-panes` and linked with `omp plugin link` into the default profile and
//!   every named one ([`OmpFolders`]), and at startup into profiles made since; turned off with
//!   `omp plugin uninstall tiili-subagent-panes` in each, then the folder is removed.
//! - `claude-skill`: the tiili-tiles Claude Code skill in `~/.claude/skills/tiili-tiles` (src/claude_skill.rs).
//! - `claude-subagent-panes`: Claude Code `SubagentStart` and `SubagentStop` hooks running `tiili claude-hook`, added
//!   to and removed from `~/.claude/settings.json` without touching the user's other settings (src/claude_hook.rs).
//!
//! Nothing here installs or removes an integration unless the user saves the tab with its box changed; on a new app
//! version [`refresh_installed`] rewrites the files of those already installed. Tools are looked up and run with a
//! search path of the shell's `PATH` then the app's ([`search_path`]), because an app started from the Dock or a
//! desktop launcher does not get the `PATH` a terminal has. The shell is asked both as an interactive login shell,
//! which reads the files that set up a terminal (`~/.zshrc`, where many put `~/.local/bin` on `PATH`), and as a
//! plain login shell, in case the interactive one fails or hangs. Commands go through a [`Runner`], so tests fake
//! `omp`.

use std::ffi::{OsStr, OsString};
use std::fs;
use std::io::{self, Read};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::mpsc;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

use crate::{claude_hook, claude_skill};

/// The omp extension's files, as shipped in `integrations/subagent-panes/omp/`.
pub const OMP_FILES: &[(&str, &str)] = &[
    (
        "package.json",
        include_str!("../../integrations/subagent-panes/omp/package.json"),
    ),
    (
        "index.ts",
        include_str!("../../integrations/subagent-panes/omp/index.ts"),
    ),
];

/// The omp extension's package name, which `omp plugin list` shows and `omp plugin uninstall` takes.
pub const OMP_PLUGIN: &str = "tiili-subagent-panes";

/// How long the login shell gets to print its `PATH` before the app's own is used alone. The interactive and plain
/// login shells are asked at the same time, so this is the longest the search path takes.
pub const LOGIN_SHELL_TIMEOUT: Duration = Duration::from_secs(3);

/// One integration as the Integrations tab lists it.
pub struct Integration {
    /// What the tab and [`apply`] call it.
    pub id: &'static str,
    pub name: &'static str,
    pub description: &'static str,
    /// The agent's command, which must be on the search path for the integration to be turned on.
    pub tool: &'static str,
    /// The agent's name, for telling the user what to install.
    pub agent: &'static str,
}

pub const OMP_SUBAGENT_PANES: &str = "omp-subagent-panes";
pub const CLAUDE_SKILL: &str = "claude-skill";
pub const CLAUDE_SUBAGENT_PANES: &str = "claude-subagent-panes";

/// Every integration, in the order the tab lists them.
pub const INTEGRATIONS: &[Integration] = &[
    Integration {
        id: OMP_SUBAGENT_PANES,
        name: "Oh My Pi subagent panes",
        description: "When omp runs in a tiili pane, each subagent it starts gets a pane of its own beside it that \
                      shows the subagent's work as it happens, and the pane offers to resume omp's session when tiili \
                      reopens. Linked into every omp profile.",
        tool: "omp",
        agent: "Oh My Pi",
    },
    Integration {
        id: CLAUDE_SKILL,
        name: "Claude Code tiili-tiles skill",
        description: "Teaches Claude Code to open and arrange tiili panes with the tiili command.",
        tool: "claude",
        agent: "Claude Code",
    },
    Integration {
        id: CLAUDE_SUBAGENT_PANES,
        name: "Claude Code subagent panes",
        description: "When Claude Code runs in a tiili pane, each subagent it starts gets a pane of its own beside it \
                      that shows the subagent's work as it happens, and the pane offers to resume Claude Code's \
                      session when tiili reopens. Adds three hooks to ~/.claude/settings.json.",
        tool: "claude",
        agent: "Claude Code",
    },
];

/// What a command run through a [`Runner`] gave back.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Ran {
    pub success: bool,
    pub stdout: String,
    pub stderr: String,
}

/// Runs external commands: the real one starts a process, tests record what would have run.
pub trait Runner {
    /// Runs `program` (a path [`Env::find`] gave) with `args`, `PATH` set to `path` and each of `vars` set, and
    /// waits for it.
    fn run(
        &self,
        program: &Path,
        args: &[&str],
        path: &OsStr,
        vars: &[(String, OsString)],
    ) -> io::Result<Ran>;
}

/// The [`Runner`] that starts real processes, without a console window on Windows.
pub struct SystemRunner;

impl Runner for SystemRunner {
    fn run(
        &self,
        program: &Path,
        args: &[&str],
        path: &OsStr,
        vars: &[(String, OsString)],
    ) -> io::Result<Ran> {
        let mut command = Command::new(program);
        command.args(args).env("PATH", path).stdin(Stdio::null());
        command.envs(vars.iter().map(|(name, value)| (name, value)));
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x0800_0000;
            command.creation_flags(CREATE_NO_WINDOW);
        }
        let output = command.output()?;
        Ok(Ran {
            success: output.status.success(),
            stdout: String::from_utf8_lossy(&output.stdout).into_owned(),
            stderr: String::from_utf8_lossy(&output.stderr).into_owned(),
        })
    }
}

/// Where integrations go and how tools are found and run.
pub struct Env<'a> {
    /// The app data folder; the omp extension goes in its `integrations/omp-subagent-panes`.
    pub app_data: PathBuf,
    /// The user's home folder, under which the Claude Code skill goes; `None` when it is not known.
    pub home: Option<PathBuf>,
    /// The folders tools are looked up in, in order, and the `PATH` they run with.
    pub path: Vec<PathBuf>,
    /// The user's shell's values of [`OMP_VARS`], which decide where omp keeps its profiles and plugins: an app
    /// started from the Dock or a desktop launcher does not have them. omp runs with them set.
    pub vars: Vec<(String, OsString)>,
    pub runner: &'a dyn Runner,
}

impl Env<'_> {
    /// The first program named `tool` in the search path: on Windows `tool.exe`, `tool.cmd`, `tool.bat` or
    /// `tool.com`, elsewhere an executable file named `tool`.
    pub fn find(&self, tool: &str) -> Option<PathBuf> {
        self.path
            .iter()
            .flat_map(|dir| program_names(tool).map(move |name| dir.join(name)))
            .find(|candidate| is_program(candidate))
    }

    fn joined_path(&self) -> OsString {
        std::env::join_paths(&self.path).unwrap_or_default()
    }

    fn omp_dir(&self) -> PathBuf {
        omp_dir(&self.app_data)
    }

    /// The value of variable `name` among [`Env::vars`], when set and not empty.
    fn var(&self, name: &str) -> Option<&OsStr> {
        self.vars
            .iter()
            .find(|(n, value)| n == name && !value.is_empty())
            .map(|(_, value)| value.as_os_str())
    }
}

fn program_names(tool: &str) -> impl Iterator<Item = String> + '_ {
    let extensions: &[&str] = if cfg!(windows) {
        &[".exe", ".cmd", ".bat", ".com"]
    } else {
        &[""]
    };
    extensions.iter().map(move |ext| format!("{tool}{ext}"))
}

fn is_program(path: &Path) -> bool {
    let Ok(meta) = fs::metadata(path) else {
        return false;
    };
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        meta.is_file() && meta.permissions().mode() & 0o111 != 0
    }
    #[cfg(not(unix))]
    {
        meta.is_file()
    }
}

/// The search path: the folders of each `PATH` in `paths` in order (the shell's first, then the app's), each folder
/// once.
pub fn search_path(paths: &[Option<&OsStr>]) -> Vec<PathBuf> {
    let mut dirs: Vec<PathBuf> = Vec::new();
    for dir in paths.iter().flatten().flat_map(std::env::split_paths) {
        if !dir.as_os_str().is_empty() && !dirs.contains(&dir) {
            dirs.push(dir);
        }
    }
    dirs
}

/// Marks the line with the `PATH` among whatever the shell's startup files print.
const PATH_MARK: &str = "tiili-path:";
/// Marks each line with one of [`OMP_VARS`], `tiili-env:NAME=value`.
const VAR_MARK: &str = "tiili-env:";

/// The variables omp reads for where it keeps its profiles and plugins, besides `HOME`.
pub const OMP_VARS: &[&str] = &["PI_CONFIG_DIR", "XDG_DATA_HOME"];

/// What a login shell sets up: its `PATH` and the values of [`OMP_VARS`] it sets.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct ShellEnv {
    pub path: Option<OsString>,
    pub vars: Vec<(String, OsString)>,
}

/// What a login shell `shell` sets up, interactive or not, or `None` when it fails, prints nothing or takes longer
/// than `timeout` (it is then killed). Only the last marked line of each counts, so startup files that print are
/// harmless. The command works in fish as in POSIX shells.
pub fn login_shell_env(shell: &Path, interactive: bool, timeout: Duration) -> Option<ShellEnv> {
    let flags: &[&str] = if interactive { &["-l", "-i"] } else { &["-l"] };
    let mut script = format!(r#"printf '\n{PATH_MARK}%s\n' "$PATH""#);
    for name in OMP_VARS {
        script.push_str(&format!(r#"; printf '{VAR_MARK}{name}=%s\n' "${name}""#));
    }
    let mut child = Command::new(shell)
        .args(flags)
        .args(["-c", &script])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .ok()?;
    let mut stdout = child.stdout.take()?;
    let (sent, got) = mpsc::channel();
    std::thread::spawn(move || {
        let mut text = String::new();
        let read = stdout.read_to_string(&mut text);
        let _ = sent.send(read.map(|_| text));
    });
    let Ok(Ok(text)) = got.recv_timeout(timeout) else {
        let _ = child.kill();
        let _ = child.wait();
        return None;
    };
    if !child.wait().ok()?.success() {
        return None;
    }
    let last = |mark: &str| {
        let line = text.lines().rev().find(|line| line.contains(mark))?;
        let (_, value) = line.rsplit_once(mark)?;
        Some(value.trim().to_string())
    };
    let path = last(PATH_MARK)
        .filter(|path| !path.is_empty())
        .map(OsString::from);
    path.as_ref()?;
    let vars = OMP_VARS
        .iter()
        .filter_map(|name| {
            let value = last(&format!("{VAR_MARK}{name}="))?;
            (!value.is_empty()).then(|| (name.to_string(), OsString::from(value)))
        })
        .collect();
    Some(ShellEnv { path, vars })
}

/// The `PATH` a login shell `shell` sets up (see [`login_shell_env`]).
pub fn login_shell_path(shell: &Path, interactive: bool, timeout: Duration) -> Option<OsString> {
    login_shell_env(shell, interactive, timeout)?.path
}

/// The search path this machine gives and the [`OMP_VARS`] tools run with: on macOS and Linux the `PATH` of the
/// user's shell (`$SHELL`, else `/bin/sh`) as an interactive login shell, then as a plain login shell, then the
/// app's, and the variables of the first of those shells that answered, else the app's; on Windows the app's, which
/// already come from the registry.
pub fn system_env() -> (Vec<PathBuf>, Vec<(String, OsString)>) {
    let app = std::env::var_os("PATH");
    let (interactive, login) = if cfg!(unix) {
        let shell = std::env::var_os("SHELL")
            .filter(|shell| !shell.is_empty())
            .map_or_else(|| PathBuf::from("/bin/sh"), PathBuf::from);
        std::thread::scope(|scope| {
            let interactive = scope.spawn(|| login_shell_env(&shell, true, LOGIN_SHELL_TIMEOUT));
            let login = login_shell_env(&shell, false, LOGIN_SHELL_TIMEOUT);
            (interactive.join().ok().flatten(), login)
        })
    } else {
        (None, None)
    };
    let path = |shell: &Option<ShellEnv>| shell.as_ref().and_then(|s| s.path.clone());
    let dirs = search_path(&[
        path(&interactive).as_deref(),
        path(&login).as_deref(),
        app.as_deref(),
    ]);
    let vars = match interactive.or(login) {
        Some(shell) => shell.vars,
        None => OMP_VARS
            .iter()
            .filter_map(|name| Some((name.to_string(), std::env::var_os(name)?)))
            .filter(|(_, value)| !value.is_empty())
            .collect(),
    };
    (dirs, vars)
}

/// Where the omp extension goes: `<app data>/integrations/omp-subagent-panes`.
pub fn omp_dir(app_data: &Path) -> PathBuf {
    app_data.join("integrations").join(OMP_SUBAGENT_PANES)
}

/// One integration's row in the tab.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Status {
    pub id: String,
    pub name: String,
    pub description: String,
    /// The folder it installs to.
    pub location: String,
    /// Whether it is installed now.
    pub installed: bool,
    /// Whether it can be turned on: its tool is on the search path and its folder is known. One that is installed
    /// can be turned off either way.
    pub available: bool,
    /// Why it is not available, and what to do about it.
    pub reason: Option<String>,
}

/// Every integration's row, read from disk and the search path. The omp one counts as installed when its folder
/// is there and `omp plugin list` names it (or that list could not be read).
pub fn status(env: &Env) -> Vec<Status> {
    INTEGRATIONS
        .iter()
        .map(|integration| {
            let tool = env.find(integration.tool);
            let (location, installed) = match integration.id {
                OMP_SUBAGENT_PANES => {
                    let dir = env.omp_dir();
                    let installed = dir.join("package.json").is_file()
                        && tool
                            .as_deref()
                            .and_then(|omp| omp_lists_plugin(env, omp))
                            .unwrap_or(true);
                    (Some(dir), installed)
                }
                CLAUDE_SUBAGENT_PANES => {
                    let settings = env.home.as_deref().map(claude_hook::settings_path);
                    let installed = env.home.as_deref().is_some_and(claude_hook::installed);
                    (settings, installed)
                }
                _ => {
                    let skill = env.home.as_deref().map(claude_skill::skill_path);
                    let installed = skill.as_deref().is_some_and(Path::is_file);
                    (
                        skill.and_then(|path| path.parent().map(Path::to_path_buf)),
                        installed,
                    )
                }
            };
            let reason = if location.is_none() {
                Some(
                    "Your home folder is not known: HOME (or USERPROFILE on Windows) is not set. Set it and \
                     restart tiili."
                        .to_string(),
                )
            } else if tool.is_none() {
                Some(format!(
                    "{} is not on PATH. Install {}, then reopen Settings.",
                    integration.tool, integration.agent
                ))
            } else {
                None
            };
            Status {
                id: integration.id.to_string(),
                name: integration.name.to_string(),
                description: integration.description.to_string(),
                location: location.map_or_else(String::new, |dir| dir.display().to_string()),
                installed,
                available: reason.is_none(),
                reason,
            }
        })
        .collect()
}

/// Whether `omp plugin list --json` names the extension; `None` when the list could not be read.
fn omp_lists_plugin(env: &Env, omp: &Path) -> Option<bool> {
    let ran = env
        .runner
        .run(
            omp,
            &["plugin", "list", "--json"],
            &env.joined_path(),
            &env.vars,
        )
        .ok()
        .filter(|ran| ran.success)?;
    let list: serde_json::Value = serde_json::from_str(&ran.stdout).ok()?;
    Some(names_plugin(&list))
}

fn names_plugin(value: &serde_json::Value) -> bool {
    match value {
        serde_json::Value::Object(map) => {
            map.get("name").and_then(|name| name.as_str()) == Some(OMP_PLUGIN)
                || map.values().any(names_plugin)
        }
        serde_json::Value::Array(items) => items.iter().any(names_plugin),
        _ => false,
    }
}

/// One box the user changed: turn integration `id` on or off.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct Change {
    pub id: String,
    pub on: bool,
}

/// What came of one [`Change`]: `error` and a `fix` to try when it failed.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Outcome {
    pub id: String,
    pub ok: bool,
    pub error: Option<String>,
    pub fix: Option<String>,
}

/// Why a change failed and what to try.
struct Failure {
    error: String,
    fix: String,
}

/// Applies each change on its own, in order: a failure leaves the others applied.
pub fn apply(env: &Env, changes: &[Change]) -> Vec<Outcome> {
    changes
        .iter()
        .map(|change| {
            let result = match change.id.as_str() {
                OMP_SUBAGENT_PANES if change.on => install_omp(env),
                OMP_SUBAGENT_PANES => uninstall_omp(env),
                CLAUDE_SKILL => change_skill(env, change.on),
                CLAUDE_SUBAGENT_PANES => change_claude_hooks(env, change.on),
                _ => Err(Failure {
                    error: format!("There is no integration called {}.", change.id),
                    fix: "Reopen Settings and try again.".to_string(),
                }),
            };
            match result {
                Ok(()) => Outcome {
                    id: change.id.clone(),
                    ok: true,
                    error: None,
                    fix: None,
                },
                Err(failure) => Outcome {
                    id: change.id.clone(),
                    ok: false,
                    error: Some(failure.error),
                    fix: Some(failure.fix),
                },
            }
        })
        .collect()
}

fn find_omp(env: &Env) -> Result<PathBuf, Failure> {
    env.find("omp").ok_or_else(|| Failure {
        error: "omp is not on PATH.".to_string(),
        fix: "Install Oh My Pi, check that omp runs in a new terminal, then reopen Settings."
            .to_string(),
    })
}

/// Writes the bundled omp extension into `dir`, creating it, and overwriting older copies.
fn write_omp_files(dir: &Path) -> io::Result<()> {
    fs::create_dir_all(dir)?;
    for (name, text) in OMP_FILES {
        fs::write(dir.join(name), text)?;
    }
    Ok(())
}

/// Runs `omp <args>`, failing with omp's own last words and the command to run by hand.
fn run_omp(env: &Env, omp: &Path, args: &[&str]) -> Result<(), Failure> {
    let by_hand = format!("omp {}", args.join(" "));
    let fix = format!("Run `{by_hand}` in a terminal to see what omp says.");
    let ran = env
        .runner
        .run(omp, args, &env.joined_path(), &env.vars)
        .map_err(|err| Failure {
            error: format!("Could not run omp: {err}"),
            fix: fix.clone(),
        })?;
    if ran.success {
        return Ok(());
    }
    let said = [&ran.stderr, &ran.stdout]
        .into_iter()
        .flat_map(|text| text.lines().rev())
        .map(str::trim)
        .find(|line| !line.is_empty());
    Err(Failure {
        error: match said {
            Some(said) => format!("`{by_hand}` failed: {said}"),
            None => format!("`{by_hand}` failed."),
        },
        fix,
    })
}

/// Where omp keeps its profiles and plugins under `home`, as [`Env::vars`] has omp's variables: its config folder
/// (`~/.omp`, or the folder `PI_CONFIG_DIR` names under home) and, when it exists, its data folder
/// `$XDG_DATA_HOME/omp`, which then holds the plugins.
pub struct OmpFolders {
    config: PathBuf,
    data: Option<PathBuf>,
}

impl OmpFolders {
    /// omp's folders under `env`'s home, `None` without one.
    pub fn of(env: &Env) -> Option<Self> {
        let home = env.home.as_deref()?;
        let config = home.join(env.var("PI_CONFIG_DIR").unwrap_or(OsStr::new(".omp")));
        let data = env
            .var("XDG_DATA_HOME")
            .map(|dir| Path::new(dir).join("omp"))
            .filter(|dir| dir.is_dir());
        Some(Self { config, data })
    }

    /// omp's named profiles, sorted: the folders of `profiles` in the config folder and in the data folder.
    pub fn profiles(&self) -> Vec<String> {
        let mut names: Vec<String> = std::iter::once(&self.config)
            .chain(&self.data)
            .flat_map(|root| fs::read_dir(root.join("profiles")).into_iter().flatten())
            .flatten()
            .filter(|entry| entry.path().is_dir())
            .filter_map(|entry| entry.file_name().into_string().ok())
            .filter(|name| profile_name(name))
            .collect();
        names.sort();
        names.dedup();
        names
    }

    /// The folder omp keeps `profile`'s plugins in (the default profile's when `None`): its folder in the data
    /// folder when that exists, as omp chooses, else in the config folder.
    fn plugin_root(&self, profile: Option<&str>) -> PathBuf {
        let under = |root: &Path| match profile {
            Some(name) => root.join("profiles").join(name),
            None => root.to_path_buf(),
        };
        self.data
            .as_deref()
            .map(under)
            .filter(|dir| dir.is_dir())
            .unwrap_or_else(|| under(&self.config))
    }

    /// Whether omp `profile` (the default one when `None`) has the extension linked, as omp keeps its plugins on
    /// disk.
    pub fn linked(&self, profile: Option<&str>) -> bool {
        let link = self
            .plugin_root(profile)
            .join("plugins")
            .join("node_modules")
            .join(OMP_PLUGIN);
        fs::symlink_metadata(link).is_ok()
    }
}

/// Whether `name` is a profile name omp takes: a lowercase letter or digit, then up to 63 of those, `.`, `_`, `-`.
fn profile_name(name: &str) -> bool {
    let mut chars = name.chars();
    chars
        .next()
        .is_some_and(|c| c.is_ascii_lowercase() || c.is_ascii_digit())
        && name.len() <= 64
        && chars.all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || ".-_".contains(c))
}

/// `args` for omp `profile`, the default one when `None`.
fn in_profile<'a>(profile: Option<&'a str>, args: &[&'a str]) -> Vec<&'a str> {
    let mut all = match profile {
        Some(name) => vec!["--profile", name],
        None => Vec::new(),
    };
    all.extend_from_slice(args);
    all
}

/// Runs `args` in the default profile and in each of `profiles`, each on its own; the first failure, naming its
/// profile, once all have run.
fn run_in_profiles(
    env: &Env,
    omp: &Path,
    profiles: &[String],
    args: &[&str],
) -> Result<(), Failure> {
    let mut first = None;
    let every = std::iter::once(None).chain(profiles.iter().map(|name| Some(name.as_str())));
    for profile in every {
        let ran = run_omp(env, omp, &in_profile(profile, args)).map_err(|failure| match profile {
            Some(name) => Failure {
                error: format!("In the omp profile {name}: {}", failure.error),
                fix: failure.fix,
            },
            None => failure,
        });
        if let Err(failure) = ran {
            first.get_or_insert(failure);
        }
    }
    first.map_or(Ok(()), Err)
}

fn install_omp(env: &Env) -> Result<(), Failure> {
    let omp = find_omp(env)?;
    let dir = env.omp_dir();
    write_omp_files(&dir).map_err(|err| Failure {
        error: format!("Could not write {}: {err}", dir.display()),
        fix: format!("Check that you can write to {}.", dir.display()),
    })?;
    // The folder stays when linking fails, so the command in the fix works as it stands.
    let dir_arg = dir.to_string_lossy();
    let profiles = OmpFolders::of(env)
        .map(|folders| folders.profiles())
        .unwrap_or_default();
    run_in_profiles(env, &omp, &profiles, &["plugin", "link", &dir_arg])
}

/// Links the installed extension into each omp profile that lacks it, such as one made since it was turned on. Does
/// nothing when it is not installed or there is no such profile; returns the profiles linked.
pub fn link_new_profiles(env: &Env) -> Result<Vec<String>, String> {
    let dir = env.omp_dir();
    let Some(folders) = OmpFolders::of(env) else {
        return Ok(Vec::new());
    };
    if !dir.join("package.json").is_file() {
        return Ok(Vec::new());
    }
    let missing: Vec<String> = folders
        .profiles()
        .into_iter()
        .filter(|name| !folders.linked(Some(name)))
        .collect();
    if missing.is_empty() {
        return Ok(Vec::new());
    }
    let omp = find_omp(env).map_err(|failure| failure.error)?;
    let dir_arg = dir.to_string_lossy();
    let mut linked = Vec::new();
    let mut errors = Vec::new();
    for name in missing {
        match run_omp(
            env,
            &omp,
            &in_profile(Some(&name), &["plugin", "link", &dir_arg]),
        ) {
            Ok(()) => linked.push(name),
            Err(failure) => errors.push(format!("{name}: {}", failure.error)),
        }
    }
    if errors.is_empty() {
        Ok(linked)
    } else {
        Err(errors.join("; "))
    }
}

/// Unlinks the extension from omp, then removes its folder. Without omp on the search path nothing is removed, so
/// omp is not left linked to a missing folder.
fn uninstall_omp(env: &Env) -> Result<(), Failure> {
    let dir = env.omp_dir();
    let omp = env.find("omp").ok_or_else(|| Failure {
        error: "omp is not on PATH, so tiili cannot unlink the extension from it.".to_string(),
        fix: format!(
            "Put omp back on PATH and reopen Settings, or delete {} if you no longer use Oh My Pi.",
            dir.display()
        ),
    })?;
    // Profiles that never had it are left alone: omp fails to uninstall a plugin it does not have.
    let profiles: Vec<String> = OmpFolders::of(env)
        .map(|folders| {
            folders
                .profiles()
                .into_iter()
                .filter(|name| folders.linked(Some(name)))
                .collect()
        })
        .unwrap_or_default();
    run_in_profiles(env, &omp, &profiles, &["plugin", "uninstall", OMP_PLUGIN])?;
    match fs::remove_dir_all(&dir) {
        Err(err) if err.kind() != io::ErrorKind::NotFound => Err(Failure {
            error: format!(
                "omp no longer loads it, but {} could not be removed: {err}",
                dir.display()
            ),
            fix: format!("Delete {} by hand.", dir.display()),
        }),
        _ => Ok(()),
    }
}

/// Installs or removes the skill; neither needs `claude`, so a skill whose agent is gone can still be removed.
fn change_skill(env: &Env, on: bool) -> Result<(), Failure> {
    let home = env.home.as_deref().ok_or_else(|| Failure {
        error: "Your home folder is not known: HOME (or USERPROFILE on Windows) is not set."
            .to_string(),
        fix: "Set HOME (USERPROFILE on Windows) and restart tiili.".to_string(),
    })?;
    let path = claude_skill::skill_path(home);
    let dir = path.parent().unwrap_or(home).to_path_buf();
    if on {
        claude_skill::install(home)
            .map(drop)
            .map_err(|err| Failure {
                error: format!("Could not write {}: {err}", path.display()),
                fix: format!("Check that you can write to {}.", dir.display()),
            })
    } else {
        claude_skill::uninstall(home).map_err(|err| Failure {
            error: format!("Could not remove {}: {err}", dir.display()),
            fix: format!("Delete {} by hand.", dir.display()),
        })
    }
}

/// Adds or removes the hooks; neither needs `claude`, so hooks whose agent is gone can still be removed.
fn change_claude_hooks(env: &Env, on: bool) -> Result<(), Failure> {
    let home = env.home.as_deref().ok_or_else(|| Failure {
        error: "Your home folder is not known: HOME (or USERPROFILE on Windows) is not set."
            .to_string(),
        fix: "Set HOME (USERPROFILE on Windows) and restart tiili.".to_string(),
    })?;
    let path = claude_hook::settings_path(home);
    claude_hook::set_hooks(home, on)
        .map(drop)
        .map_err(|err| Failure {
            error: format!("Could not change {}: {err}", path.display()),
            fix: if err.kind() == io::ErrorKind::InvalidData {
                format!(
                    "Fix {} so it is valid JSON (Claude Code cannot read it either), then save again.",
                    path.display()
                )
            } else {
                format!("Check that you can write to {}.", path.display())
            },
        })
}

/// Where the app version that last refreshed the integrations is kept: `<app data>/integrations/version`.
pub fn version_stamp(app_data: &Path) -> PathBuf {
    app_data.join("integrations").join("version")
}

/// Run at startup: on the first launch of app `version` (the stamp holds another or none), rewrites the files of
/// each integration whose files are there with this version's (the skill and the Claude Code hooks under `home`, the
/// omp folder in `app_data`), then stamps `version`. It never installs one that is not there and never runs omp: a linked
/// folder only needs its files replaced.
pub fn refresh_installed(app_data: &Path, home: Option<&Path>, version: &str) -> io::Result<()> {
    let stamp = version_stamp(app_data);
    if fs::read_to_string(&stamp).is_ok_and(|stamped| stamped.trim() == version) {
        return Ok(());
    }
    if let Some(home) = home.filter(|home| claude_skill::skill_path(home).is_file()) {
        claude_skill::install(home)?;
    }
    if let Some(home) = home.filter(|home| claude_hook::installed(home)) {
        claude_hook::set_hooks(home, true)?;
    }
    let dir = omp_dir(app_data);
    if dir.join("package.json").is_file() {
        write_omp_files(&dir)?;
    }
    if let Some(parent) = stamp.parent() {
        fs::create_dir_all(parent)?;
    }
    fs::write(&stamp, version)
}

/// The app data folder and the home folder `tiili install-claude-skill` uses.
fn app_folders(app: &AppHandle) -> Result<(PathBuf, Option<PathBuf>), String> {
    let app_data = app.path().app_data_dir().map_err(|e| e.to_string())?;
    Ok((
        app_data,
        claude_skill::home_dir(&|name| std::env::var_os(name)),
    ))
}

/// Runs `job` with this machine's [`Env`] off the async runtime's threads, since the login shell and omp may take
/// seconds.
async fn with_env<T: Send + 'static>(
    app: AppHandle,
    job: impl FnOnce(&Env) -> T + Send + 'static,
) -> Result<T, String> {
    let (app_data, home) = app_folders(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        let (path, vars) = system_env();
        job(&Env {
            app_data,
            home,
            path,
            vars,
            runner: &SystemRunner,
        })
    })
    .await
    .map_err(|e| e.to_string())
}

/// Every integration's row, for the Integrations tab when the settings dialogue opens.
#[tauri::command]
pub async fn integrations_status(app: AppHandle) -> Result<Vec<Status>, String> {
    with_env(app, status).await
}

/// Turns each changed integration on or off, on its own, and says how each went.
#[tauri::command]
pub async fn integrations_apply(
    app: AppHandle,
    changes: Vec<Change>,
) -> Result<Vec<Outcome>, String> {
    with_env(app, move |env| apply(env, &changes)).await
}

/// [`refresh_installed`] for this app, at startup; a failure is only reported.
pub fn refresh_at_startup(app: &AppHandle) {
    let version = app.package_info().version.to_string();
    let result = app_folders(app).and_then(|(app_data, home)| {
        refresh_installed(&app_data, home.as_deref(), &version).map_err(|e| e.to_string())
    });
    if let Err(e) = result {
        eprintln!("tiili: could not refresh the installed integrations: {e}");
    }
    let Ok((app_data, home)) = app_folders(app) else {
        return;
    };
    if !omp_dir(&app_data).join("package.json").is_file() {
        return;
    }
    // Off the main thread: the login shell says where omp is and where it keeps its profiles, and linking runs omp.
    std::thread::spawn(move || {
        let (path, vars) = system_env();
        let env = Env {
            app_data,
            home,
            path,
            vars,
            runner: &SystemRunner,
        };
        if let Err(e) = link_new_profiles(&env) {
            eprintln!("tiili: could not link the omp extension into a profile: {e}");
        }
    });
}
