//! The resume command an agent in a pane records with `tiili set-resume`, which the pane offers when session restore
//! reopens it: who may record one and when it is gone. Pure, so the rules test without a pseudo-terminal; the session
//! registry ([`crate::pty`]) feeds them what it reads about processes.
//!
//! tiili alone decides that an agent has left. An agent's own shutdown report would also come when tiili quits and
//! hangs it up, which is just when the command is needed.

use serde::{Deserialize, Serialize};

/// The longest resume command or transcript path taken, in bytes.
pub const MAX_BYTES: usize = 4096;

/// A resume command as the session file keeps it.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Resume {
    /// The command and its arguments.
    pub argv: Vec<String>,
    /// The session's transcript: restore offers the command only while it exists.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub file: Option<String>,
}

/// A recorded resume command with the process that recorded it, when that is known.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Record {
    pub resume: Resume,
    pub pid: Option<u32>,
}

/// Why `argv` and `file` cannot be recorded, or `None` when they can. The command goes into a terminal line and the
/// shell's history, so it may hold no control characters.
pub fn problem(argv: &[String], file: Option<&str>) -> Option<&'static str> {
    if argv.first().is_none_or(String::is_empty) {
        return Some("no command to resume with");
    }
    let words = || argv.iter().map(String::as_str).chain(file);
    if words().map(str::len).sum::<usize>() > MAX_BYTES {
        return Some("the resume command is too long");
    }
    if words().any(|word| word.chars().any(char::is_control)) {
        return Some("the resume command holds control characters");
    }
    None
}

/// Whether a report from process `pid` is taken over what the pane holds. While the process that recorded `held` runs,
/// only it may replace it, so an agent started by that agent does not take the pane over. `in_front` says whether
/// `pid` is in the pane's foreground (`true` where that cannot be read).
pub fn accepts(
    held: Option<&Record>,
    pid: Option<u32>,
    alive: impl Fn(u32) -> bool,
    in_front: bool,
) -> bool {
    if pid.is_some() && !in_front {
        return false;
    }
    match held.and_then(|record| record.pid) {
        Some(owner) if alive(owner) => pid == Some(owner),
        _ => true,
    }
}

/// Whether the agent that recorded `record` has left its pane: its process ended, or the pane is back at its shell
/// (`at_shell`: the shell is in front, or on Windows, for a record with no process, the shell runs nothing).
pub fn gone(record: &Record, alive: impl Fn(u32) -> bool, at_shell: bool) -> bool {
    at_shell || record.pid.is_some_and(|pid| !alive(pid))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn record(pid: Option<u32>) -> Record {
        Record {
            resume: Resume {
                argv: vec!["omp".into()],
                file: None,
            },
            pid,
        }
    }

    #[test]
    fn a_running_owner_alone_replaces_its_record() {
        let held = record(Some(10));
        let alive = |_| true;
        assert!(
            !accepts(Some(&held), Some(11), alive, true),
            "a helper agent"
        );
        assert!(
            !accepts(Some(&held), None, alive, true),
            "a report with no process"
        );
        assert!(
            accepts(Some(&held), Some(10), alive, true),
            "the same agent"
        );
        assert!(
            accepts(Some(&held), Some(11), |_| false, true),
            "a dead owner"
        );
        assert!(accepts(None, Some(11), alive, true), "the first report");
        assert!(
            accepts(Some(&record(None)), None, alive, true),
            "with no process the latest wins"
        );
    }

    #[test]
    fn a_process_that_is_not_in_front_records_nothing() {
        assert!(!accepts(None, Some(11), |_| true, false));
    }

    #[test]
    fn a_record_goes_when_its_process_ends_or_the_shell_is_back() {
        assert!(!gone(&record(Some(10)), |_| true, false));
        assert!(gone(&record(Some(10)), |_| false, false), "process ended");
        assert!(gone(&record(Some(10)), |_| true, true), "back at the shell");
        assert!(!gone(&record(None), |_| false, false));
        assert!(gone(&record(None), |_| false, true));
    }

    #[test]
    fn empty_long_and_control_character_commands_are_refused() {
        let argv = |words: &[&str]| words.iter().map(|w| w.to_string()).collect::<Vec<_>>();
        assert_eq!(
            problem(&argv(&["claude", "--resume", "a b"]), Some("/t")),
            None
        );
        assert!(problem(&[], None).is_some());
        assert!(problem(&argv(&[""]), None).is_some());
        assert!(problem(&argv(&["omp", "a\nb"]), None).is_some());
        assert!(problem(&argv(&["omp"]), Some("a\x1bb")).is_some());
        assert!(problem(&argv(&["omp", &"x".repeat(MAX_BYTES)]), None).is_some());
    }
}
