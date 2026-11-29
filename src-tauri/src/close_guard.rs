//! Asks before a window closes or the app quits while something runs in its panes: the close or quit waits, and
//! the window's frontend is asked (`close-confirm`) whether it may go. The frontend knows the "Confirm before
//! closing" setting and which of its panes are busy; it shows the question when it has to, then answers with
//! `close_confirmed`, which closes the window or quits. Only windows whose frontend has said it listens are held, so
//! a window whose page never loaded still closes.

use std::collections::HashSet;
use std::sync::{Mutex, MutexGuard};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State, WebviewWindow};

use crate::pty::SessionRegistry;

/// Asks a window's frontend whether it may close (`"window"`) or the app may quit (`"app"`).
pub const CONFIRM_EVENT: &str = "close-confirm";

/// Which windows are asked before they close, and which closes and quits were already allowed.
#[derive(Debug, Default)]
pub struct CloseGuard {
    /// Windows whose frontend answers [`CONFIRM_EVENT`].
    listening: Mutex<HashSet<String>>,
    /// Windows whose next close their frontend allowed.
    allowed: Mutex<HashSet<String>>,
    /// Set once quitting was allowed or went ahead; from then on nothing is held.
    quitting: Mutex<bool>,
}

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(|e| e.into_inner())
}

impl CloseGuard {
    /// Window `label`'s frontend answers [`CONFIRM_EVENT`] from now on.
    pub fn listen(&self, label: &str) {
        lock(&self.listening).insert(label.to_string());
    }

    /// Window `label` is gone.
    pub fn forget(&self, label: &str) {
        lock(&self.listening).remove(label);
        lock(&self.allowed).remove(label);
    }

    /// Window `label`'s frontend allowed its next close.
    pub fn allow_close(&self, label: &str) {
        lock(&self.allowed).insert(label.to_string());
    }

    /// Quitting goes ahead without asking from now on.
    pub fn allow_quit(&self) {
        *lock(&self.quitting) = true;
    }

    /// Whether window `label`'s close waits for its frontend: it listens, and neither this close nor quitting was
    /// allowed. An allowed close is used up.
    pub fn holds_close(&self, label: &str) -> bool {
        if *lock(&self.quitting) || lock(&self.allowed).remove(label) {
            return false;
        }
        lock(&self.listening).contains(label)
    }

    /// The window to ask whether the app may quit: `focused` when it listens, else any window that does; `None`
    /// when quitting goes ahead, because it was allowed, it is a restart, or no window listens. Once `None`, it
    /// stays `None`: the app is ending. `code` is the exit's code, `None` when the last window closed.
    pub fn holds_quit(&self, code: Option<i32>, focused: Option<&str>) -> Option<String> {
        let mut quitting = lock(&self.quitting);
        let listening = lock(&self.listening);
        let asker = (!*quitting && code.is_some_and(|c| c != tauri::RESTART_EXIT_CODE))
            .then(|| {
                focused
                    .filter(|label| listening.contains(*label))
                    .map(str::to_string)
                    .or_else(|| {
                        let mut labels: Vec<_> = listening.iter().cloned().collect();
                        labels.sort();
                        labels.into_iter().next()
                    })
            })
            .flatten();
        if asker.is_none() {
            *quitting = true;
        }
        asker
    }
}

/// A window is about to close: returns whether the close waits for its frontend, which is then asked.
pub fn close_requested(window: &tauri::Window) -> bool {
    let label = window.label();
    if crate::settings::is_settings_window(label)
        || !window.state::<CloseGuard>().holds_close(label)
    {
        return false;
    }
    window
        .app_handle()
        .emit_to(label, CONFIRM_EVENT, "window")
        .is_ok()
}

/// The app was asked to end with `code`: returns whether the exit waits for a window's frontend, which is then
/// brought to the front and asked.
pub fn exit_requested(app: &AppHandle, code: Option<i32>) -> bool {
    let focused = crate::windows::focused_label(app);
    let Some(label) = app
        .state::<CloseGuard>()
        .holds_quit(code, focused.as_deref())
    else {
        return false;
    };
    if let Some(window) = app.get_webview_window(&label) {
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
    if app.emit_to(label.as_str(), CONFIRM_EVENT, "app").is_err() {
        app.state::<CloseGuard>().allow_quit();
        return false;
    }
    true
}

/// The calling window's frontend answers [`CONFIRM_EVENT`] from now on.
#[tauri::command]
pub fn close_guard_listen(window: WebviewWindow, guard: State<'_, CloseGuard>) {
    guard.listen(window.label());
}

/// The calling window's frontend allows what it was asked: closing the window (`"window"`) or quitting (`"app"`).
#[tauri::command]
pub fn close_confirmed(
    app: AppHandle,
    window: WebviewWindow,
    guard: State<'_, CloseGuard>,
    kind: String,
) -> Result<(), String> {
    match kind.as_str() {
        "window" => {
            guard.allow_close(window.label());
            window.close().map_err(|e| e.to_string())
        }
        "app" => {
            guard.allow_quit();
            app.exit(0);
            Ok(())
        }
        _ => Err(format!("unknown close {kind}")),
    }
}

/// What runs app-wide: how many sessions are open and what keeps each busy one busy.
#[derive(Debug, Serialize)]
pub struct BusyEverywhere {
    pub open: usize,
    pub busy: Vec<String>,
}

/// What keeps each of sessions `ids` busy, in order; `None` for one at its shell (see [`SessionRegistry::busy`]).
#[tauri::command]
pub fn pty_busy(sessions: State<'_, SessionRegistry>, ids: Vec<u32>) -> Vec<Option<String>> {
    ids.into_iter().map(|id| sessions.busy(id)).collect()
}

/// What keeps the busy sessions of every window busy, for quitting.
#[tauri::command]
pub fn pty_busy_everywhere(sessions: State<'_, SessionRegistry>) -> BusyEverywhere {
    let mut ids = sessions.ids();
    ids.sort_unstable();
    BusyEverywhere {
        open: ids.len(),
        busy: ids.into_iter().filter_map(|id| sessions.busy(id)).collect(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_listening_window_waits_for_its_frontend_once_per_allowed_close() {
        let guard = CloseGuard::default();
        assert!(
            !guard.holds_close("main"),
            "a window whose page does not listen closes"
        );
        guard.listen("main");
        assert!(guard.holds_close("main"), "a listening window waits");
        guard.allow_close("main");
        assert!(!guard.holds_close("main"), "an allowed close goes ahead");
        assert!(guard.holds_close("main"), "the allowance is used up");
        guard.forget("main");
        assert!(!guard.holds_close("main"), "a forgotten window is not held");
    }

    #[test]
    fn quitting_asks_the_focused_listening_window_once() {
        /// (case, listening windows, focused window, exit code, asked window)
        type Case<'a> = (
            &'a str,
            &'a [&'a str],
            Option<&'a str>,
            Option<i32>,
            Option<&'a str>,
        );
        let cases: [Case; 5] = [
            (
                "asks the focused window",
                &["main", "w2"],
                Some("w2"),
                Some(0),
                Some("w2"),
            ),
            (
                "a focused settings window is not asked",
                &["w2", "w3"],
                Some("settings-w2"),
                Some(0),
                Some("w2"),
            ),
            ("no window listens: quits", &[], Some("main"), Some(0), None),
            ("the last window closed: quits", &["main"], None, None, None),
            (
                "a restart for an update: quits",
                &["main"],
                Some("main"),
                Some(tauri::RESTART_EXIT_CODE),
                None,
            ),
        ];
        for (case, listening, focused, code, asked) in cases {
            let guard = CloseGuard::default();
            for label in listening {
                guard.listen(label);
            }
            assert_eq!(guard.holds_quit(code, focused).as_deref(), asked, "{case}");
        }
    }

    #[test]
    fn an_allowed_or_started_quit_is_never_held_again() {
        let guard = CloseGuard::default();
        guard.listen("main");
        assert!(guard.holds_quit(Some(0), Some("main")).is_some());
        guard.allow_quit();
        assert_eq!(guard.holds_quit(Some(0), Some("main")), None);
        assert!(
            !guard.holds_close("main"),
            "windows close without asking while the app quits"
        );

        let started = CloseGuard::default();
        assert_eq!(started.holds_quit(None, None), None);
        started.listen("w2");
        assert_eq!(
            started.holds_quit(Some(0), Some("w2")),
            None,
            "the app is ending already"
        );
    }
}
