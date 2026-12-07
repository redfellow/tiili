//! Which panes are working: a pane works while it is away from its shell ([`at_shell`]) and it printed output in the
//! last [`WORKING_WINDOW`]. Pure, so it is testable without a window or a pseudo-terminal; the app feeds it from each
//! pane's output and foreground reports, and the running app icon shows the working frames while any pane works.
//! Also which panes are busy ([`busy`]), so that closing one can ask first.

use std::collections::HashMap;
use std::time::{Duration, Instant};

use crate::command::Running;
use crate::pty::SessionId;

/// Whether a pane whose shell reports `running` is at its shell. Where the foreground can be read (`reads_foreground`,
/// macOS and Linux) that is whether no other program is in front: the command line can lag behind the prompt there.
/// Elsewhere (Windows) it is also whether no command line runs, so panes running a command can work there too.
pub fn at_shell(running: &Running, reads_foreground: bool) -> bool {
    running.program.is_none() && (reads_foreground || running.command.is_none())
}

/// What keeps a pane busy, so that closing it asks first (when the user wants that), named as the close dialog
/// shows it; `None` when the pane is at its shell. A pane started with a program of its own instead of a shell
/// (`launched`, as `tiili open -- claude` does) is busy while that program runs. Otherwise the pane is busy when it
/// is away from its shell ([`at_shell`]), named by the command line its shell reported, else the program in front.
pub fn busy(launched: Option<&str>, running: &Running, reads_foreground: bool) -> Option<String> {
    if let Some(program) = launched {
        return Some(program.to_string());
    }
    if at_shell(running, reads_foreground) {
        return None;
    }
    running.command.clone().or_else(|| running.program.clone())
}

/// What a pane started with `argv` instead of a shell is called while it runs: the program's file name, then its
/// arguments.
pub fn launched_name(argv: &[String]) -> Option<String> {
    let (program, args) = argv.split_first()?;
    let name = std::path::Path::new(program)
        .file_name()
        .map_or_else(|| program.clone(), |n| n.to_string_lossy().into_owned());
    Some(
        std::iter::once(name)
            .chain(args.iter().cloned())
            .collect::<Vec<_>>()
            .join(" "),
    )
}

/// Processes Windows starts beside a console program that are no program of the user's: the console host and WSL's
/// helper.
const CONSOLE_HELPERS: [&str; 3] = ["conhost.exe", "openconsole.exe", "wslhost.exe"];

/// The name of the first of `processes` (each its parent's id and its executable's file name) whose parent is
/// `shell`, without `.exe` and leaving out the console's own helpers: on Windows, where the foreground cannot be
/// read, a shell with a child is running something.
pub fn first_child(
    processes: impl IntoIterator<Item = (u32, String)>,
    shell: u32,
) -> Option<String> {
    processes
        .into_iter()
        .filter(|(parent, _)| *parent == shell)
        .map(|(_, name)| name)
        .find(|name| !CONSOLE_HELPERS.contains(&name.to_ascii_lowercase().as_str()))
        .map(|name| match name.len().checked_sub(4) {
            Some(at) if name.is_char_boundary(at) && name[at..].eq_ignore_ascii_case(".exe") => {
                name[..at].to_string()
            }
            _ => name,
        })
}

/// The first program the Windows process `shell` started that still runs (see [`first_child`]).
#[cfg(windows)]
pub fn shell_child(shell: u32) -> Option<String> {
    use windows_sys::Win32::Foundation::{CloseHandle, INVALID_HANDLE_VALUE};
    use windows_sys::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
        TH32CS_SNAPPROCESS,
    };
    // SAFETY: a snapshot of the process list; the handle is checked and closed below.
    let snapshot = unsafe { CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) };
    if snapshot == INVALID_HANDLE_VALUE {
        return None;
    }
    let mut processes = Vec::new();
    let mut entry = PROCESSENTRY32W {
        dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
        ..Default::default()
    };
    // SAFETY: `entry` is a PROCESSENTRY32W with its size set, as both calls require.
    let mut more = unsafe { Process32FirstW(snapshot, &mut entry) } != 0;
    while more {
        let name = &entry.szExeFile;
        let len = name.iter().position(|&c| c == 0).unwrap_or(name.len());
        processes.push((
            entry.th32ParentProcessID,
            String::from_utf16_lossy(&name[..len]),
        ));
        // SAFETY: as above.
        more = unsafe { Process32NextW(snapshot, &mut entry) } != 0;
    }
    // SAFETY: the snapshot handle is open and closed once.
    unsafe { CloseHandle(snapshot) };
    first_child(processes, shell)
}

/// How long after its last output a pane with a program in front still counts as working.
pub const WORKING_WINDOW: Duration = Duration::from_secs(3);

/// What is known about one pane.
#[derive(Clone, Copy, Debug)]
struct Pane {
    /// Whether the shell itself is in front; a pane starts with its shell there.
    is_shell_foreground: bool,
    last_output: Option<Instant>,
}

impl Default for Pane {
    fn default() -> Self {
        Self {
            is_shell_foreground: true,
            last_output: None,
        }
    }
}

/// Every open pane's foreground and latest output.
#[derive(Debug, Default)]
pub struct Working {
    panes: HashMap<SessionId, Pane>,
}

impl Working {
    /// Pane `id` printed output at `now`.
    pub fn output(&mut self, id: SessionId, now: Instant) {
        self.panes.entry(id).or_default().last_output = Some(now);
    }

    /// Pane `id`'s foreground is now its shell (`is_shell`) or another program.
    pub fn foreground(&mut self, id: SessionId, is_shell: bool) {
        self.panes.entry(id).or_default().is_shell_foreground = is_shell;
    }

    /// Pane `id` has closed.
    pub fn remove(&mut self, id: SessionId) {
        self.panes.remove(&id);
    }

    /// Whether some pane is working at `now`.
    pub fn any_working(&self, now: Instant) -> bool {
        self.panes.values().any(|pane| {
            !pane.is_shell_foreground
                && pane
                    .last_output
                    .is_some_and(|at| now.saturating_duration_since(at) <= WORKING_WINDOW)
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// One pane's history, then whether anything is working.
    enum Step {
        Output(Duration),
        Foreground(bool),
        /// What runs, and whether the platform reads the foreground.
        Reported(Running, bool),
        Remove,
    }
    use Step::*;

    #[test]
    fn working_follows_the_foreground_and_the_last_output() {
        let start = Instant::now();
        let at = |secs: f32| start + Duration::from_secs_f32(secs);
        // (case, steps on pane 1 with output at the given offsets, checked at, working)
        let running = |command: Option<&str>, program: Option<&str>| Running {
            command: command.map(str::to_string),
            program: program.map(str::to_string),
            resume: None,
        };
        let cases: [(&str, Vec<Step>, f32, bool); 11] = [
            (
                "Quiet foreground program: shell in front with output is idle",
                vec![Foreground(true), Output(Duration::ZERO)],
                1.0,
                false,
            ),
            (
                "Script running: a program with recent output is working",
                vec![Foreground(false), Output(Duration::from_secs(1))],
                2.0,
                true,
            ),
            (
                "Quiet foreground program: a program quiet for over 3 s is idle",
                vec![Foreground(false), Output(Duration::ZERO)],
                3.5,
                false,
            ),
            (
                "a closed pane is idle",
                vec![Foreground(false), Output(Duration::ZERO), Remove],
                0.5,
                false,
            ),
            (
                "a pane that has printed nothing is idle",
                vec![Foreground(false)],
                0.5,
                false,
            ),
            (
                "Script running: a reported command line without a known foreground (Windows) is working",
                vec![
                    Reported(running(Some("npm run build"), None), false),
                    Output(Duration::ZERO),
                ],
                1.0,
                true,
            ),
            (
                "Script running: a foreground program without a command line is working",
                vec![
                    Reported(running(None, Some("python")), true),
                    Output(Duration::ZERO),
                ],
                1.0,
                true,
            ),
            (
                "Quiet foreground program: no command line and the shell in front is idle",
                vec![Reported(running(None, None), false), Output(Duration::ZERO)],
                1.0,
                false,
            ),
            (
                "Quiet foreground program: a reported command quiet for over 3 s is idle",
                vec![
                    Reported(running(Some("vim notes.md"), None), false),
                    Output(Duration::ZERO),
                ],
                3.5,
                false,
            ),
            (
                "Quiet foreground program: a stale command line with the shell back in front (macOS, Linux) is idle",
                vec![
                    Reported(running(Some("make"), None), true),
                    Output(Duration::ZERO),
                ],
                1.0,
                false,
            ),
            (
                "a new pane starts with its shell in front",
                vec![Output(Duration::ZERO)],
                0.5,
                false,
            ),
        ];
        for (case, steps, check, expected) in cases {
            let mut working = Working::default();
            for step in steps {
                match step {
                    Output(offset) => working.output(1, start + offset),
                    Foreground(is_shell) => working.foreground(1, is_shell),
                    Reported(running, reads) => working.foreground(1, at_shell(&running, reads)),
                    Remove => working.remove(1),
                }
            }
            assert_eq!(working.any_working(at(check)), expected, "{case}");
        }
    }

    #[test]
    fn busy_panes_are_named_by_what_runs() {
        let running = |command: Option<&str>, program: Option<&str>| Running {
            command: command.map(str::to_string),
            program: program.map(str::to_string),
            resume: None,
        };
        // (case, launched program, what runs, reads the foreground, busy as)
        let cases = [
            (
                "idle shell (macOS, Linux)",
                None,
                running(None, None),
                true,
                None,
            ),
            (
                "idle shell (Windows)",
                None,
                running(None, None),
                false,
                None,
            ),
            (
                "a build in front is named by its command line",
                None,
                running(Some("npm run build"), Some("node")),
                true,
                Some("npm run build"),
            ),
            (
                "a program without a command line is named by its process",
                None,
                running(None, Some("claude")),
                true,
                Some("claude"),
            ),
            (
                "a stale command line with the shell back in front is idle (macOS, Linux)",
                None,
                running(Some("make"), None),
                true,
                None,
            ),
            (
                "a reported command line is busy where the foreground is unknown (Windows)",
                None,
                running(Some("cargo build"), None),
                false,
                Some("cargo build"),
            ),
            (
                "a shell's child is busy where the foreground is unknown (Windows)",
                None,
                running(None, Some("node")),
                false,
                Some("node"),
            ),
            (
                "a pane started with a coding agent is busy while it runs",
                Some("claude --resume"),
                running(None, None),
                true,
                Some("claude --resume"),
            ),
        ];
        for (case, launched, running, reads, expected) in cases {
            assert_eq!(
                busy(launched, &running, reads).as_deref(),
                expected,
                "{case}"
            );
        }
    }

    #[test]
    fn launched_programs_are_named_by_file_name_and_arguments() {
        let argv = |words: &[&str]| words.iter().map(|w| w.to_string()).collect::<Vec<_>>();
        assert_eq!(
            launched_name(&argv(&["/opt/bin/claude", "--resume"])).as_deref(),
            Some("claude --resume")
        );
        assert_eq!(
            launched_name(&argv(&["npm", "run", "dev"])).as_deref(),
            Some("npm run dev")
        );
        assert_eq!(launched_name(&[]), None);
    }

    #[test]
    fn the_first_child_of_the_shell_names_what_runs() {
        let processes = |list: &[(u32, &str)]| {
            list.iter()
                .map(|(p, n)| (*p, n.to_string()))
                .collect::<Vec<_>>()
        };
        // (case, processes as (parent, name), shell's id, what runs)
        let cases = [
            (
                "no children: idle",
                processes(&[(1, "explorer.exe"), (7, "node.exe")]),
                5,
                None,
            ),
            (
                "a child program, named without .exe",
                processes(&[(1, "x.exe"), (5, "node.exe")]),
                5,
                Some("node"),
            ),
            (
                "console helpers are left out",
                processes(&[(5, "conhost.exe"), (5, "OpenConsole.exe")]),
                5,
                None,
            ),
            (
                "WSL's helper is left out",
                processes(&[(5, "wslhost.exe"), (5, "CARGO.EXE")]),
                5,
                Some("CARGO"),
            ),
            (
                "a name without .exe stays whole",
                processes(&[(5, "make")]),
                5,
                Some("make"),
            ),
        ];
        for (case, list, shell, expected) in cases {
            assert_eq!(first_child(list, shell).as_deref(), expected, "{case}");
        }
    }

    #[test]
    fn one_working_pane_is_enough() {
        let now = Instant::now();
        let mut working = Working::default();
        working.foreground(1, true);
        working.output(1, now);
        working.foreground(2, false);
        working.output(2, now);
        assert!(working.any_working(now));
        working.remove(2);
        assert!(!working.any_working(now));
    }
}
