//! Quiet mode: while nobody is using the computer, or no tiili window can be seen, tiili does less of its own work.
//! Pane output is handed to the windows in fewer, larger batches ([`output_frame`]), so a program that keeps redrawing
//! (an agent's shimmering status line, a spinner) makes the webview draw a couple of frames a second instead of thirty;
//! the Dock icon holds still; and the panes' folders and programs are read less often ([`poll_interval`]). Nothing is
//! dropped: every byte still reaches its terminal, only later. The windows hear [`QUIET_EVENT`] and stop their own
//! decorative animations.
//!
//! Quiet starts once the system has seen no keyboard or mouse input for [`QUIET_AFTER`] (macOS, where the system says
//! so), or once every tiili window is hidden (minimised, covered or on another Space, as each window's page reports
//! it). It ends with the next input: at once for typing into a pane ([`input`]), within a second for any other.
//! `TIILI_QUIET_AFTER=10` ([`QUIET_AFTER_VAR`]) makes it start after ten idle seconds instead, to try it out.

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Duration;

use tauri::{AppHandle, Emitter, Manager, Runtime};

/// How long the system has to go without input before tiili goes quiet.
pub const QUIET_AFTER: Duration = Duration::from_secs(5 * 60);

/// How often at most pane output is handed to the windows while quiet; see [`crate::sink::OUTPUT_FRAME`] otherwise.
pub const QUIET_FRAME: Duration = Duration::from_millis(500);

/// How often each pane's folder and foreground program are read while quiet; see [`crate::cwd::POLL_INTERVAL`]
/// otherwise.
pub const QUIET_POLL: Duration = Duration::from_secs(3);

/// How often the watcher looks at the input idle time and the windows.
const WATCH_INTERVAL: Duration = Duration::from_secs(1);

/// App event telling every window whether tiili is quiet, with a `bool` payload.
pub const QUIET_EVENT: &str = "quiet";

static QUIET: AtomicBool = AtomicBool::new(false);

/// Whether tiili is quiet now.
pub fn is_quiet() -> bool {
    QUIET.load(Ordering::Relaxed)
}

/// How often at most a pane's output is handed to its window now.
pub fn output_frame() -> Duration {
    if is_quiet() {
        QUIET_FRAME
    } else {
        crate::sink::OUTPUT_FRAME
    }
}

/// How long a pane's poll waits before reading its folder and program again.
pub fn poll_interval() -> Duration {
    if is_quiet() {
        QUIET_POLL
    } else {
        crate::cwd::POLL_INTERVAL
    }
}

/// Names a number of seconds to use instead of [`QUIET_AFTER`], for trying quiet mode without waiting five minutes.
pub const QUIET_AFTER_VAR: &str = "TIILI_QUIET_AFTER";

/// How long the system has to go without input before tiili goes quiet: [`QUIET_AFTER`], or the seconds
/// [`QUIET_AFTER_VAR`] names.
fn quiet_after() -> Duration {
    static AFTER: std::sync::OnceLock<Duration> = std::sync::OnceLock::new();
    *AFTER.get_or_init(|| {
        std::env::var(QUIET_AFTER_VAR)
            .ok()
            .and_then(|v| v.trim().parse::<u64>().ok())
            .map_or(QUIET_AFTER, Duration::from_secs)
    })
}

/// Whether tiili should be quiet: the system has gone without input for `idle` (`None` where that cannot be read)
/// of at least `after`, or every window is hidden (`false` with no windows reported).
pub fn should_be_quiet(idle: Option<Duration>, after: Duration, all_hidden: bool) -> bool {
    all_hidden || idle.is_some_and(|idle| idle >= after)
}

/// Which windows' pages are hidden, by window label.
#[derive(Default)]
pub struct WindowVisibility(Mutex<HashMap<String, bool>>);

impl WindowVisibility {
    fn set(&self, label: &str, hidden: bool) {
        if let Ok(mut map) = self.0.lock() {
            map.insert(label.to_string(), hidden);
        }
    }

    /// Window `label` has closed.
    pub fn forget(&self, label: &str) {
        if let Ok(mut map) = self.0.lock() {
            map.remove(label);
        }
    }

    /// Whether at least one window reported and all that did are hidden.
    fn all_hidden(&self) -> bool {
        self.0
            .lock()
            .map(|map| !map.is_empty() && map.values().all(|hidden| *hidden))
            .unwrap_or(false)
    }
}

/// Window `label` has the focus, so it can be seen, whatever its page last reported.
pub fn focused<R: Runtime>(app: &AppHandle<R>, label: &str) {
    if let Some(visibility) = app.try_state::<WindowVisibility>() {
        visibility.set(label, false);
    }
    refresh(app);
}

/// The calling window's page became hidden or visible.
#[tauri::command]
pub fn window_visibility(app: AppHandle, window: tauri::WebviewWindow, hidden: bool) {
    if let Some(visibility) = app.try_state::<WindowVisibility>() {
        visibility.set(window.label(), hidden);
    }
    refresh(&app);
}

/// Someone typed into a pane: quiet ends at once, so the echo does not wait for a quiet frame.
pub fn input<R: Runtime>(app: &AppHandle<R>) {
    if is_quiet() {
        set(app, false);
    }
}

/// Starts the watcher that moves tiili in and out of quiet.
pub fn start<R: Runtime>(app: &AppHandle<R>) {
    let app = app.clone();
    let _ = std::thread::Builder::new()
        .name("quiet-watch".into())
        .spawn(move || loop {
            refresh(&app);
            std::thread::sleep(WATCH_INTERVAL);
        });
}

fn refresh<R: Runtime>(app: &AppHandle<R>) {
    let all_hidden = app
        .try_state::<WindowVisibility>()
        .is_some_and(|v| v.all_hidden());
    set(
        app,
        should_be_quiet(input_idle(), quiet_after(), all_hidden),
    );
}

fn set<R: Runtime>(app: &AppHandle<R>, quiet: bool) {
    if QUIET.swap(quiet, Ordering::SeqCst) == quiet {
        return;
    }
    if !quiet {
        // Output held for a quiet frame goes now, and the batches go back to display frames.
        crate::sink::wake_batches();
    }
    crate::app_icon::apply(app);
    let _ = app.emit(QUIET_EVENT, quiet);
}

/// How long the system has gone without keyboard or mouse input, where it says.
#[cfg(target_os = "macos")]
fn input_idle() -> Option<Duration> {
    #[link(name = "CoreGraphics", kind = "framework")]
    extern "C" {
        fn CGEventSourceSecondsSinceLastEventType(state: i32, event_type: u32) -> f64;
    }
    /// kCGEventSourceStateHIDSystemState: the input the hardware delivered, whichever app it went to.
    const HID_SYSTEM_STATE: i32 = 1;
    /// kCGAnyInputEventType.
    const ANY_INPUT: u32 = u32::MAX;
    let seconds = unsafe { CGEventSourceSecondsSinceLastEventType(HID_SYSTEM_STATE, ANY_INPUT) };
    (seconds.is_finite() && seconds >= 0.0).then(|| Duration::from_secs_f64(seconds))
}

/// Elsewhere tiili does not read the idle time; only hidden windows make it quiet.
#[cfg(not(target_os = "macos"))]
fn input_idle() -> Option<Duration> {
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn quiet_after_long_idle_or_with_every_window_hidden() {
        let minute = Duration::from_secs(60);
        let cases = [
            ("in use, a window shown", Some(minute), false, false),
            ("idle long enough", Some(QUIET_AFTER), false, true),
            ("idle time unknown, a window shown", None, false, false),
            (
                "every window hidden while in use",
                Some(Duration::ZERO),
                true,
                true,
            ),
            ("every window hidden, idle time unknown", None, true, true),
        ];
        for (name, idle, hidden, expected) in cases {
            assert_eq!(
                should_be_quiet(idle, QUIET_AFTER, hidden),
                expected,
                "{name}"
            );
        }
    }

    #[test]
    fn all_hidden_needs_a_report_and_every_window_hidden() {
        let visibility = WindowVisibility::default();
        assert!(!visibility.all_hidden(), "no windows reported");
        visibility.set("main", true);
        assert!(visibility.all_hidden());
        visibility.set("w2", false);
        assert!(!visibility.all_hidden(), "one is still shown");
        visibility.forget("w2");
        assert!(visibility.all_hidden(), "the shown one closed");
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn the_system_reports_an_idle_time() {
        assert!(input_idle().is_some());
    }
}
