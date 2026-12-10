//! Follows what runs in each pane: the title a program sets itself (OSC 0 or 2) and, on macOS
//! and Linux, the name of the pseudo-terminal's foreground process. A title counts only while the
//! foreground process that was in front when it arrived stays there, so a stale title never lingers.

use std::time::{Duration, Instant};

use crate::resume::{Record, Resume};

/// An OSC's introducer: `ESC ]`.
const OSC: &[u8] = b"\x1b]";
/// An unterminated OSC longer than this is dropped rather than buffered.
const MAX_OSC: usize = 4096;

/// Finds window titles (OSC 0 and OSC 2) in a program's output, including ones split across chunks.
#[derive(Default)]
pub struct TitleScanner {
    /// The unfinished end of the previous chunk: an OSC still waiting for its terminator, or an
    /// `ESC` that may start one.
    carry: Vec<u8>,
}

fn find(haystack: &[u8], needle: &[u8]) -> Option<usize> {
    haystack.windows(needle.len()).position(|w| w == needle)
}

/// Calls `each` with the body of every complete OSC in `carry` followed by `data`, in order, and keeps in `carry`
/// what may still become one: an OSC of at most `max` bytes waiting for its terminator, or a trailing `ESC`.
fn scan_osc(carry: &mut Vec<u8>, data: &[u8], max: usize, mut each: impl FnMut(&[u8])) {
    if carry.is_empty() && !data.contains(&0x1b) {
        return;
    }
    let mut buf = std::mem::take(carry);
    buf.extend_from_slice(data);
    let mut pos = 0;
    while let Some(start) = find(&buf[pos..], OSC).map(|i| pos + i) {
        let body = start + OSC.len();
        // Ends at BEL or ESC \\; any other escape abandons it.
        let Some(end) = buf[body..].iter().position(|&b| b == 0x07 || b == 0x1b) else {
            if buf.len() - start <= max {
                *carry = buf[start..].to_vec();
            }
            return;
        };
        let end = body + end;
        let terminator = match (buf[end], buf.get(end + 1)) {
            (0x07, _) => 1,
            (_, Some(b'\\')) => 2,
            (_, None) => {
                *carry = buf[start..].to_vec();
                return;
            }
            (_, Some(_)) => 0,
        };
        if terminator > 0 {
            each(&buf[body..end]);
        }
        pos = end + terminator;
    }
    // Keep a trailing ESC that could start an introducer split off by the chunk boundary.
    if buf[pos..].ends_with(b"\x1b") {
        *carry = vec![0x1b];
    }
}

/// The title an OSC's body sets, for `0;title` and `2;title`; `None` for every other OSC.
fn title_of(body: &[u8]) -> Option<String> {
    let rest = body
        .strip_prefix(b"0;")
        .or_else(|| body.strip_prefix(b"2;"))?;
    Some(String::from_utf8_lossy(rest).into_owned())
}

impl TitleScanner {
    /// Scans the next chunk of output and returns the last complete title in it.
    pub fn feed(&mut self, data: &[u8]) -> Option<String> {
        let mut found = None;
        scan_osc(&mut self.carry, data, MAX_OSC, |body| {
            if let Some(title) = title_of(body) {
                found = Some(title);
            }
        });
        found
    }
}

/// The OSC body tiili's shell integration sends before running a command line: `1337;TiiliCmd=` and the line in
/// base64. An empty line means no command runs.
const COMMAND_LINE: &[u8] = b"1337;TiiliCmd=";
/// The OSC body tiili's zsh and bash integration send before every prompt (OSC 7): no command runs any more.
const PROMPT_MARK: &[u8] = b"7;";
/// A command line reported in more than this many bytes is dropped.
const MAX_COMMAND_LINE: usize = 65536;

/// Follows the command line running in a pane, as tiili's shell integration reports it: set when the shell
/// starts a command, cleared at the next prompt.
#[derive(Default)]
pub struct CommandLineScanner {
    carry: Vec<u8>,
    line: Option<String>,
    resume: Option<Record>,
}

impl CommandLineScanner {
    /// Scans the next chunk of the shell's output.
    pub fn feed(&mut self, data: &[u8]) {
        let line = &mut self.line;
        let resume = &mut self.resume;
        scan_osc(&mut self.carry, data, MAX_COMMAND_LINE, |body| {
            if body.starts_with(PROMPT_MARK) {
                *line = None;
            } else if let Some(encoded) = body.strip_prefix(COMMAND_LINE) {
                // Only a shell sends this, so the agent that recorded a resume command has left. (Not so for OSC 7:
                // an agent that changes folder prints it too.)
                *resume = None;
                let decoded = std::str::from_utf8(encoded)
                    .ok()
                    .and_then(crate::cwd::base64_decode)
                    .map(|bytes| String::from_utf8_lossy(&bytes).trim().to_string());
                *line = decoded.filter(|l| !l.is_empty());
            }
        });
    }

    /// The command line running now, `None` at the prompt or when the shell does not report it.
    pub fn line(&self) -> Option<&str> {
        self.line.as_deref()
    }

    /// The resume command recorded since the shell last reported a command line.
    pub fn resume(&self) -> Option<&Record> {
        self.resume.as_ref()
    }

    /// Records `record`, or drops the one held.
    pub fn set_resume(&mut self, record: Option<Record>) {
        self.resume = record;
    }
}

/// What runs in a pane, for the line a restored pane shows: the command line its shell reported and, where
/// that is unknown, the foreground program's name.
#[derive(Clone, Debug, Default, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Running {
    pub command: Option<String>,
    pub program: Option<String>,
    /// What resumes the agent that runs, when one recorded it.
    pub resume: Option<Resume>,
}

/// The pseudo-terminal's foreground process group and the name of its leader.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Foreground {
    pub pgid: i32,
    pub name: String,
}

/// Called whenever a pane's command changes.
pub type CommandFn = Box<dyn FnMut(&str) + Send>;

/// How long a title a program set waits after the last reported change before it is reported in turn. A title that
/// changes faster (a progress count, a spinner [`still_title`] does not know) is reported about once per this, the
/// latest one winning, instead of relabelling the pane, the window and its menus on every frame.
pub const TITLE_SETTLE: Duration = Duration::from_secs(1);

/// Whether `c` is a frame of a spinner that agents and other programs animate in their window titles: braille
/// patterns (`⠋⠙⠹`…), circle quarters and phases (`◐◓`, `○◔◑◕●`) and the dingbat asterisks and stars (`✢✳✶✻✽`).
fn is_spinner_frame(c: char) -> bool {
    matches!(c, '\u{2800}'..='\u{28FF}' | '\u{25CB}' | '\u{25CF}' | '\u{25D0}'..='\u{25D5}' | '\u{2722}'..='\u{273D}')
}

/// `title` without the spinner frames programs animate in it, its spaces collapsed, so a title whose only change is
/// its spinner's next frame stays the same. A title of nothing but a spinner keeps it, rather than going empty and
/// handing the title back.
pub fn still_title(title: &str) -> String {
    let words: Vec<&str> = title
        .split(|c: char| c.is_whitespace() || is_spinner_frame(c))
        .filter(|w| !w.is_empty())
        .collect();
    if words.is_empty() {
        title.trim().to_string()
    } else {
        words.join(" ")
    }
}

/// One pane's command: the title the foreground program set, else the foreground process's name,
/// else the shell's name.
pub struct CommandTracker {
    scanner: TitleScanner,
    shell: String,
    foreground: Option<Foreground>,
    /// The latest title, with the foreground process group that was in front when it arrived
    /// (`None` when that could not be read).
    title: Option<(Option<i32>, String)>,
    last: Option<String>,
    /// When the command was last reported.
    reported: Option<Instant>,
    /// A title change held back by [`TITLE_SETTLE`], reported by the next output or poll after it.
    held: bool,
    on_change: CommandFn,
}

impl CommandTracker {
    /// A tracker for a pane running `shell`; reports the shell's name at once.
    pub fn new(shell: String, on_change: CommandFn) -> Self {
        let mut tracker = Self {
            scanner: TitleScanner::default(),
            shell,
            foreground: None,
            title: None,
            last: None,
            reported: None,
            held: false,
            on_change,
        };
        tracker.update(Instant::now(), false);
        tracker
    }

    /// Scans the program's output for titles; `foreground` reads who is in front when one arrives.
    pub fn feed_output(&mut self, data: &[u8], foreground: impl FnOnce() -> Option<Foreground>) {
        self.feed_output_at(Instant::now(), data, foreground);
    }

    /// [`feed_output`](Self::feed_output) at `now`. A new title is reported at once unless the last report was under
    /// [`TITLE_SETTLE`] ago; then it is held, and whatever output or poll comes once that has passed reports it.
    pub fn feed_output_at(
        &mut self,
        now: Instant,
        data: &[u8],
        foreground: impl FnOnce() -> Option<Foreground>,
    ) {
        let Some(title) = self.scanner.feed(data).map(|t| still_title(&t)) else {
            if self.held {
                self.update(now, true);
            }
            return;
        };
        // The same title again, such as a spinner's next frame: nothing to read or report.
        if self
            .title
            .as_ref()
            .is_some_and(|(_, shown)| *shown == title)
        {
            if self.held {
                self.update(now, true);
            }
            return;
        }
        self.set_foreground(foreground());
        let pgid = self.foreground.as_ref().map(|f| f.pgid);
        // An empty title is how programs hand the title back.
        self.title = (!title.is_empty()).then_some((pgid, title));
        self.update(now, true);
    }

    /// The foreground process read from the pseudo-terminal, `None` where it cannot be read.
    pub fn report_foreground(&mut self, foreground: Option<Foreground>) {
        self.report_foreground_at(Instant::now(), foreground);
    }

    /// [`report_foreground`](Self::report_foreground) at `now`; reports at once, a held title included.
    pub fn report_foreground_at(&mut self, now: Instant, foreground: Option<Foreground>) {
        self.set_foreground(foreground);
        self.update(now, false);
    }

    fn set_foreground(&mut self, next: Option<Foreground>) {
        let Some(next) = next else {
            return;
        };
        if let Some((pgid, _)) = &mut self.title {
            match (*pgid, &self.foreground) {
                // A title seen before the foreground was first known belongs to the first one.
                (None, None) => *pgid = Some(next.pgid),
                (Some(seen), _) if seen != next.pgid => self.title = None,
                _ => {}
            }
        }
        self.foreground = Some(next);
    }

    /// What the pane runs now.
    pub fn current(&self) -> String {
        let pgid = self.foreground.as_ref().map(|f| f.pgid);
        match (&self.title, &self.foreground) {
            (Some((seen, title)), _) if *seen == pgid => title.clone(),
            (_, Some(fg)) if !fg.name.is_empty() => fg.name.clone(),
            _ => self.shell.clone(),
        }
    }

    /// Reports the command if it changed; a `settle`d report waits until [`TITLE_SETTLE`] after the last one.
    fn update(&mut self, now: Instant, settle: bool) {
        let next = self.current();
        if self.last.as_ref() == Some(&next) {
            self.held = false;
            return;
        }
        if settle
            && self
                .reported
                .is_some_and(|at| now.duration_since(at) < TITLE_SETTLE)
        {
            self.held = true;
            return;
        }
        (self.on_change)(&next);
        self.last = Some(next);
        self.reported = Some(now);
        self.held = false;
    }
}

/// The name a program goes by: the last part of `path`, without a leading `-` (login shells) or,
/// on Windows, its `.exe`.
pub fn program_name(path: &str) -> String {
    let base = path.rsplit(['/', '\\']).next().unwrap_or(path);
    let base = base.strip_prefix('-').unwrap_or(base);
    let lower = base.to_ascii_lowercase();
    if lower.ends_with(".exe") {
        base[..base.len() - 4].to_string()
    } else {
        base.to_string()
    }
}

/// The name of process `pid`, or `None` when it cannot be read.
#[cfg(target_os = "macos")]
pub fn process_name(pid: i32) -> Option<String> {
    libproc::libproc::proc_pid::name(pid)
        .ok()
        .map(|n| program_name(&n))
        .filter(|n| !n.is_empty())
}

/// The name of process `pid`, or `None` when it cannot be read.
#[cfg(target_os = "linux")]
pub fn process_name(pid: i32) -> Option<String> {
    std::fs::read_to_string(format!("/proc/{pid}/comm"))
        .ok()
        .map(|n| program_name(n.trim_end()))
        .filter(|n| !n.is_empty())
}

/// The name of process `pid`: never readable here, so panes show the shell's name.
#[cfg(not(any(target_os = "linux", target_os = "macos")))]
pub fn process_name(_pid: i32) -> Option<String> {
    None
}

/// Whether the `SigCgt` (caught signals) mask in a `/proc/<pid>/status` text has `signal` set; `None` when the
/// text has no readable mask.
pub fn sigcgt_catches(status: &str, signal: i32) -> Option<bool> {
    let bit = u32::try_from(signal).ok()?.checked_sub(1)?;
    let mask = status
        .lines()
        .find_map(|line| line.strip_prefix("SigCgt:"))
        .and_then(|hex| u64::from_str_radix(hex.trim(), 16).ok())?;
    Some(mask.checked_shr(bit)? & 1 == 1)
}

/// Whether process `pid` has a handler for `signal` (so the signal does not end it), or `None` when that cannot be
/// read.
#[cfg(target_os = "linux")]
pub fn catches_signal(pid: u32, signal: i32) -> Option<bool> {
    sigcgt_catches(
        &std::fs::read_to_string(format!("/proc/{pid}/status")).ok()?,
        signal,
    )
}

/// Whether process `pid` has a handler for `signal` (so the signal does not end it), or `None` when that cannot be
/// read: `kp_proc.p_sigcatch` of its `kinfo_proc` from sysctl.
#[cfg(target_os = "macos")]
pub fn catches_signal(pid: u32, signal: i32) -> Option<bool> {
    // libc has no kinfo_proc for Apple: its size and the offsets used, the same on arm64 and x86_64 (LP64).
    const SIZE: usize = 648;
    const PID_AT: usize = 40;
    const SIGCATCH_AT: usize = 236;
    let pid = libc::c_int::try_from(pid).ok()?;
    let bit = u32::try_from(signal).ok()?.checked_sub(1)?;
    let mut mib = [libc::CTL_KERN, libc::KERN_PROC, libc::KERN_PROC_PID, pid];
    let mut buf = [0u8; SIZE];
    let mut len = SIZE;
    // SAFETY: buf holds `len` writable bytes; sysctl writes at most that many and reports how many.
    let ok = unsafe {
        libc::sysctl(
            mib.as_mut_ptr(),
            4,
            buf.as_mut_ptr().cast(),
            &mut len,
            std::ptr::null_mut(),
            0,
        )
    } == 0;
    let word = |at: usize| buf[at..at + 4].try_into().ok().map(u32::from_ne_bytes);
    // A missing process gives no record; a record for another pid means the layout is not the one assumed.
    if !ok || len != SIZE || word(PID_AT)? != pid as u32 {
        return None;
    }
    Some(word(SIGCATCH_AT)?.checked_shr(bit)? & 1 == 1)
}

/// Whether process `pid` has a handler for `signal`: never readable here.
#[cfg(not(any(target_os = "linux", target_os = "macos")))]
pub fn catches_signal(_pid: u32, _signal: i32) -> Option<bool> {
    None
}

#[cfg(test)]
mod tests {
    #[test]
    fn a_shell_command_drops_the_resume_command_and_a_folder_report_does_not() {
        let record = Record {
            resume: Resume {
                argv: vec!["omp".into()],
                file: None,
            },
            pid: Some(4),
        };
        let mut scanner = CommandLineScanner::default();
        scanner.set_resume(Some(record.clone()));
        scanner.feed(b"\x1b]7;file:///tmp\x07");
        assert_eq!(scanner.resume(), Some(&record), "agents report folders too");
        scanner.feed(b"\x1b]1337;TiiliCmd=\x07");
        assert_eq!(scanner.resume(), None, "the shell is back");
    }

    #[test]
    fn command_line_follows_the_shells_reports() {
        const ESC: &str = "\x1b]";
        let make = format!("{ESC}1337;TiiliCmd=bWFrZQ==\x07");
        let cases: [(&str, Vec<String>, Option<&str>); 6] = [
            (
                "a reported command sets the line",
                vec![make.clone()],
                Some("make"),
            ),
            (
                "the next prompt clears it",
                vec![make.clone(), format!("{ESC}7;file:///tmp\x07")],
                None,
            ),
            (
                "an empty report (pwsh) clears it",
                vec![make.clone(), format!("{ESC}1337;TiiliCmd=\x07")],
                None,
            ),
            (
                "a report split across chunks",
                vec![
                    format!("out{ESC}1337;Tiil"),
                    "iCmd=bWFr".into(),
                    "ZQ==\x07more".into(),
                ],
                Some("make"),
            ),
            (
                "invalid base64 leaves no line",
                vec![make.clone(), format!("{ESC}1337;TiiliCmd=*not*\x07")],
                None,
            ),
            (
                "other sequences change nothing",
                vec![make, format!("{ESC}0;title\x07")],
                Some("make"),
            ),
        ];
        for (name, chunks, line) in cases {
            let mut scanner = super::CommandLineScanner::default();
            for chunk in &chunks {
                scanner.feed(chunk.as_bytes());
            }
            assert_eq!(scanner.line(), line, "{name}");
        }
    }

    #[test]
    fn caught_signals_read_from_the_sigcgt_mask() {
        // SIGUSR1 is 10 on Linux: bit 9, 0x200.
        let cases = [
            ("Name:\tzsh\nSigCgt:\t0000000000000200\n", 10, Some(true)),
            ("SigCgt:\t0000000000010002\n", 10, Some(false)),
            ("SigCgt:\t0000000000010002\n", 2, Some(true)),
            ("SigCgt:\t8000000000000000\n", 64, Some(true)),
            ("Name:\tsleep\n", 10, None),
            ("SigCgt:\tzz\n", 10, None),
            ("SigCgt:\t0000000000000200\n", 0, None),
        ];
        for (status, signal, caught) in cases {
            assert_eq!(
                super::sigcgt_catches(status, signal),
                caught,
                "{status:?} {signal}"
            );
        }
    }

    use super::*;
    use std::sync::{Arc, Mutex};

    /// Chunks of output, and the title found after each chunk.
    type TitleCase = (
        &'static str,
        &'static [&'static [u8]],
        &'static [Option<&'static str>],
    );

    #[test]
    fn titles_in_output() {
        let cases: [TitleCase; 9] = [
            (
                "osc 0 bel",
                &[b"$ \x1b]0;vim a.txt\x07"],
                &[Some("vim a.txt")],
            ),
            (
                "osc 2 st",
                &[b"\x1b]2;red@mac: ~\x1b\\"],
                &[Some("red@mac: ~")],
            ),
            ("osc 1 is the icon", &[b"\x1b]1;icon\x07"], &[None]),
            ("osc 7 is a folder", &[b"\x1b]7;file://h/a\x07"], &[None]),
            (
                "last wins",
                &[b"\x1b]0;a\x07\x1b]7;file://h/x\x07\x1b]2;b\x07"],
                &[Some("b")],
            ),
            (
                "split body",
                &[b"x\x1b]2;lo", b"ng title\x07"],
                &[None, Some("long title")],
            ),
            (
                "split introducer",
                &[b"x\x1b", b"]0;t\x07"],
                &[None, Some("t")],
            ),
            (
                "split terminator",
                &[b"\x1b]0;t\x1b", b"\\"],
                &[None, Some("t")],
            ),
            ("abandoned", &[b"\x1b]0;t\x1b[m\x1b]2;"], &[None]),
        ];
        for (name, chunks, expected) in cases {
            let mut scanner = TitleScanner::default();
            let got: Vec<Option<String>> = chunks.iter().map(|c| scanner.feed(c)).collect();
            let want: Vec<Option<String>> = expected.iter().map(|e| e.map(String::from)).collect();
            assert_eq!(got, want, "{name}");
        }
    }

    fn fg(pgid: i32, name: &str) -> Option<Foreground> {
        Some(Foreground {
            pgid,
            name: name.into(),
        })
    }

    /// One step: a foreground report, or output with the foreground in front when it is read.
    enum Step {
        Poll(Option<Foreground>),
        Output(&'static [u8], Option<Foreground>),
    }

    #[test]
    fn command_follows_foreground_and_titles() {
        use Step::*;
        let cases: Vec<(&str, Vec<Step>, Vec<&str>)> = vec![
            ("idle shell", vec![Poll(fg(1, "zsh"))], vec!["zsh"]),
            (
                "Program running: top then back to the shell",
                vec![Poll(fg(1, "zsh")), Poll(fg(2, "top")), Poll(fg(1, "zsh"))],
                vec!["zsh", "top", "zsh"],
            ),
            (
                "Program sets its own title: until the foreground process changes",
                vec![
                    Poll(fg(1, "zsh")),
                    Output(b"\x1b]2;vim notes.md\x07", fg(2, "vim")),
                    Poll(fg(2, "vim")),
                    Poll(fg(1, "zsh")),
                ],
                vec!["zsh", "vim notes.md", "zsh"],
            ),
            (
                "shell's own title counts while it is in front",
                vec![
                    Output(b"\x1b]0;red@mac: ~\x07", None),
                    Poll(fg(1, "zsh")),
                    Poll(fg(2, "top")),
                ],
                vec!["zsh", "red@mac: ~", "top"],
            ),
            (
                "empty title hands back to the process name",
                vec![
                    Poll(fg(2, "vim")),
                    Output(b"\x1b]2;notes\x07", fg(2, "vim")),
                    Output(b"\x1b]2;\x07", fg(2, "vim")),
                ],
                vec!["zsh", "vim", "notes", "vim"],
            ),
            (
                "foreground unreadable: shell name, then titles",
                vec![Poll(None), Output(b"\x1b]0;C:\\Users\x07", None)],
                vec!["zsh", "C:\\Users"],
            ),
        ];
        for (name, steps, expected) in cases {
            let seen = Arc::new(Mutex::new(Vec::new()));
            let sink = Arc::clone(&seen);
            let mut tracker = CommandTracker::new(
                "zsh".into(),
                Box::new(move |c: &str| sink.lock().unwrap().push(c.to_string())),
            );
            // Steps further apart than the title settle, so every change is reported as it comes.
            let mut now = Instant::now();
            for step in steps {
                now += TITLE_SETTLE * 2;
                match step {
                    Poll(f) => tracker.report_foreground_at(now, f),
                    Output(data, f) => tracker.feed_output_at(now, data, || f),
                }
            }
            assert_eq!(*seen.lock().unwrap(), expected, "{name}");
        }
    }

    #[test]
    fn spinner_frames_leave_the_title_still() {
        let cases = [
            ("omp ⠙ fixing tests", "omp fixing tests"),
            ("omp ⢰ fixing tests", "omp fixing tests"),
            ("◐ build", "build"),
            ("✳ Claude Code", "Claude Code"),
            ("omp > fixing tests", "omp > fixing tests"),
            ("vim notes.md", "vim notes.md"),
            ("repo · #12", "repo · #12"),
            ("⠋", "⠋"),
            ("", ""),
        ];
        for (title, expected) in cases {
            assert_eq!(still_title(title), expected, "{title:?}");
        }
    }

    #[test]
    fn an_animated_title_is_read_and_reported_once_a_frame_changes_nothing() {
        let seen = Arc::new(Mutex::new(Vec::new()));
        let sink = Arc::clone(&seen);
        let mut tracker = CommandTracker::new(
            "zsh".into(),
            Box::new(move |c: &str| sink.lock().unwrap().push(c.to_string())),
        );
        let start = Instant::now() + TITLE_SETTLE * 2;
        tracker.report_foreground_at(start, fg(2, "omp"));
        let reads = Arc::new(Mutex::new(0));
        for (i, frame) in ["⠙", "⠸", "⢰", "⣠", "⣄", "⡆"].iter().enumerate() {
            let reads = Arc::clone(&reads);
            let at = start + TITLE_SETTLE * 2 + Duration::from_millis(250) * i as u32;
            let data = format!("\x1b]0;omp {frame} work\x07");
            tracker.feed_output_at(at, data.as_bytes(), move || {
                *reads.lock().unwrap() += 1;
                fg(2, "omp")
            });
        }
        assert_eq!(*seen.lock().unwrap(), ["zsh", "omp", "omp work"]);
        assert_eq!(
            *reads.lock().unwrap(),
            1,
            "the foreground is read for the first frame only"
        );
    }

    #[test]
    fn titles_changing_faster_than_the_settle_are_held_until_it_passes() {
        let seen = Arc::new(Mutex::new(Vec::new()));
        let sink = Arc::clone(&seen);
        let mut tracker = CommandTracker::new(
            "zsh".into(),
            Box::new(move |c: &str| sink.lock().unwrap().push(c.to_string())),
        );
        let start = Instant::now() + TITLE_SETTLE * 2;
        let step = Duration::from_millis(200);
        for i in 0..4u32 {
            let data = format!("\x1b]2;install {}%\x07", i * 25);
            tracker.feed_output_at(start + step * i, data.as_bytes(), || fg(2, "npm"));
        }
        assert_eq!(
            *seen.lock().unwrap(),
            ["zsh", "install 0%"],
            "later ones wait"
        );
        tracker.feed_output_at(start + TITLE_SETTLE, b"more output", || fg(2, "npm"));
        assert_eq!(
            *seen.lock().unwrap(),
            ["zsh", "install 0%", "install 75%"],
            "the latest lands with the next output once the settle has passed"
        );
        tracker.feed_output_at(
            start + TITLE_SETTLE + step,
            b"\x1b]2;install 100%\x07",
            || fg(2, "npm"),
        );
        tracker.report_foreground_at(start + TITLE_SETTLE + step * 2, fg(2, "npm"));
        assert_eq!(
            seen.lock().unwrap().last().map(String::as_str),
            Some("install 100%"),
            "a poll reports a held title at once"
        );
    }

    #[test]
    fn program_names() {
        let cases = [
            ("/bin/zsh", "zsh"),
            ("-zsh", "zsh"),
            (r"C:\Windows\System32\cmd.exe", "cmd"),
            ("pwsh.EXE", "pwsh"),
            ("top", "top"),
        ];
        for (path, expected) in cases {
            assert_eq!(program_name(path), expected, "{path}");
        }
    }

    #[test]
    fn name_of_this_process() {
        let found = process_name(std::process::id() as i32);
        if cfg!(any(target_os = "linux", target_os = "macos")) {
            assert!(found.is_some_and(|n| !n.is_empty()));
        } else {
            assert_eq!(found, None);
        }
    }
}
