// @harvaaja-test-tier: fast
//! Claude Code subagent panes: reading the hook input, the pane it opens, the done markers, and adding tiili's
//! hooks to `~/.claude/settings.json` and taking them out again without touching the user's own settings.

use std::fs;
use std::path::{Path, PathBuf};

use serde_json::{json, Value};
use tiili_lib::claude_hook::{
    has_hooks, mark_started, mark_stopped, marker_home, open_args, parse, resume_args, set_hooks,
    settings_path, with_hooks, without_hooks, Hook, Markers, HOOK_COMMAND, HOOK_MARK,
};
use tiili_lib::integrations::{apply, status, Change, Env, Ran, Runner, CLAUDE_SUBAGENT_PANES};

/// A scratch folder, removed afterwards.
struct Scratch(PathBuf);

impl Scratch {
    fn new(name: &str) -> Self {
        let dir =
            std::env::temp_dir().join(format!("tiili-claude-hook-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        Self(dir)
    }
}

impl Drop for Scratch {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

fn markers(dir: &Path, id: &str) -> Markers {
    Markers {
        started: dir.join(format!("{id}.started")),
        done: dir.join(format!("{id}.done")),
    }
}

/// Claude Code reports its session: SessionStart, on startup or after /clear, records `claude --resume <id>` with
/// the transcript and Claude Code's process; one inside a subagent, or with an unsafe id, records nothing.
#[test]
fn a_session_start_records_how_to_resume_it() {
    let dir = Path::new("/m");
    let input = |extra: Value| {
        let mut input = json!({
            "session_id": "9b2c-41aa",
            "transcript_path": "/p/9b2c-41aa.jsonl",
            "cwd": "/work",
            "hook_event_name": "SessionStart",
            "source": "clear",
        });
        input
            .as_object_mut()
            .unwrap()
            .extend(extra.as_object().unwrap().clone());
        input.to_string()
    };
    let hook = parse(&input(json!({})), dir);
    assert_eq!(
        hook,
        Hook::Session {
            id: "9b2c-41aa".into(),
            file: Some("/p/9b2c-41aa.jsonl".into()),
        }
    );
    assert_eq!(
        resume_args(&hook, Some(42)).unwrap(),
        [
            "set-resume",
            "--pid",
            "42",
            "--file",
            "/p/9b2c-41aa.jsonl",
            "--",
            "claude",
            "--resume",
            "9b2c-41aa"
        ]
    );
    assert_eq!(
        resume_args(&hook, None).unwrap()[..2],
        ["set-resume", "--file"]
    );
    assert_eq!(parse(&input(json!({"agent_id": "a1"})), dir), Hook::Ignore);
    assert_eq!(
        parse(&input(json!({"session_id": "x;rm"})), dir),
        Hook::Ignore
    );
    assert_eq!(resume_args(&Hook::Ignore, None), None);
}

/// SubagentStart opens a pane keyed to the subagent that follows its transcript; SubagentStop marks it done; helper
/// agents with no type, unsafe ids and other events are ignored. (Shapes as Claude Code sent them.)
#[test]
fn hook_input_becomes_a_start_a_stop_or_nothing() {
    let dir = Path::new("/m");
    let start = json!({
        "session_id": "s1",
        "transcript_path": "/p/s1.jsonl",
        "cwd": "/work",
        "agent_id": "a68a814dc4450571f",
        "agent_type": "Explore",
        "hook_event_name": "SubagentStart",
    });
    let expected = Hook::Start {
        key: "claude-subagent-a68a814dc4450571f".to_string(),
        title: "Explore · a68a814d".to_string(),
        cwd: Some("/work".to_string()),
        file: PathBuf::from("/p/s1/subagents/agent-a68a814dc4450571f.jsonl"),
        markers: markers(dir, "a68a814dc4450571f"),
    };
    assert_eq!(parse(&start.to_string(), dir), expected);

    let mut own_path = start.clone();
    own_path["agent_transcript_path"] = json!("/q/agent.jsonl");
    let Hook::Start { file, .. } = parse(&own_path.to_string(), dir) else {
        panic!("a start");
    };
    assert_eq!(file, PathBuf::from("/q/agent.jsonl"));

    let mut stop = start.clone();
    stop["hook_event_name"] = json!("SubagentStop");
    stop["agent_type"] = json!("");
    assert_eq!(
        parse(&stop.to_string(), dir),
        Hook::Stop(markers(dir, "a68a814dc4450571f"))
    );

    let ignored: Vec<(&str, Value)> = vec![
        ("helper agent", {
            let mut v = start.clone();
            v["agent_type"] = json!("");
            v
        }),
        ("unsafe id", {
            let mut v = start.clone();
            v["agent_id"] = json!("../x");
            v
        }),
        ("other event", {
            let mut v = start.clone();
            v["hook_event_name"] = json!("Stop");
            v
        }),
        ("no transcript", {
            let mut v = start.clone();
            v.as_object_mut().unwrap().remove("transcript_path");
            v
        }),
    ];
    for (name, input) in ignored {
        assert_eq!(parse(&input.to_string(), dir), Hook::Ignore, "{name}");
    }
    assert_eq!(parse("not json", dir), Hook::Ignore);
}

/// The pane is opened with the subagent's key and title in its folder, running `tiili follow` on the transcript with
/// the done marker and, when given, Claude Code's process.
#[test]
fn a_start_opens_a_keyed_pane_running_tiili_follow() {
    let hook = Hook::Start {
        key: "claude-subagent-a1".to_string(),
        title: "Explore · a1".to_string(),
        cwd: Some("/work".to_string()),
        file: PathBuf::from("/p/agent-a1.jsonl"),
        markers: markers(Path::new("/m"), "a1"),
    };
    let done = Path::new("/m").join("a1.done");
    let done = done.to_string_lossy();
    let mut expected = vec![
        "open",
        "--key",
        "claude-subagent-a1",
        "--title",
        "Explore · a1",
        "--cwd",
        "/work",
        "--",
        "tiili",
        "follow",
        "/p/agent-a1.jsonl",
        "--title",
        "Explore · a1",
        "--done",
        &done,
    ];
    assert_eq!(open_args(&hook, None).unwrap(), expected);
    expected.extend(["--pid", "42"]);
    assert_eq!(open_args(&hook, Some(42)).unwrap(), expected);
    assert_eq!(open_args(&Hook::Ignore, None), None);
}

/// A stop marks the subagent done only when its pane was opened; a resumed subagent's old done marker is cleared.
#[test]
fn done_markers_follow_start_and_stop() {
    let scratch = Scratch::new("markers");
    let dir = scratch.0.join("markers");
    let marks = markers(&dir, "a1");

    mark_stopped(&marks).unwrap();
    assert!(!marks.done.exists(), "a stop with no pane leaves nothing");

    mark_started(&marks).unwrap();
    assert!(marks.started.exists() && !marks.done.exists());
    mark_stopped(&marks).unwrap();
    assert!(marks.done.exists() && !marks.started.exists());

    // Resumed: the old done marker goes, so the new pane does not end at once.
    mark_started(&marks).unwrap();
    assert!(!marks.done.exists());
}

/// A private directory and exclusive files keep another user's planted marker links from truncating unrelated
/// files. All targets here are harmless scratch files; both marker operations must fail without changing them.
#[cfg(unix)]
#[test]
fn planted_marker_links_never_change_their_targets() {
    use std::os::unix::fs::symlink;
    for (name, at_stop, hard_link) in [
        ("started-link", false, false),
        ("done-link-start", false, false),
        ("done-link-stop", true, false),
        ("started-hardlink", false, true),
        ("done-hardlink", true, true),
    ] {
        let scratch = Scratch::new(name);
        let marks = markers(&scratch.0.join("markers"), "a1");
        let target = scratch.0.join("unrelated.txt");
        fs::write(&target, "keep this text").unwrap();
        mark_started(&marks).unwrap();
        let planted = if name.starts_with("started") {
            &marks.started
        } else {
            &marks.done
        };
        let _ = fs::remove_file(planted);
        if hard_link {
            fs::hard_link(&target, planted).unwrap();
        } else {
            symlink(&target, planted).unwrap();
        }
        let result = if at_stop {
            mark_stopped(&marks)
        } else {
            mark_started(&marks)
        };
        assert!(result.is_err(), "{name} must be refused");
        assert_eq!(
            fs::read_to_string(&target).unwrap(),
            "keep this text",
            "{name}"
        );
    }
}

/// Refuse an existing shared directory or a link to one, and create new directories/files privately even when the
/// process's umask would allow access. No existing directory's permissions are silently repaired.
#[cfg(unix)]
#[test]
fn marker_directories_must_already_be_private_and_not_links() {
    use std::os::unix::fs::{symlink, PermissionsExt};
    let scratch = Scratch::new("unsafe-directories");
    let shared = scratch.0.join("shared");
    fs::create_dir(&shared).unwrap();
    fs::set_permissions(&shared, fs::Permissions::from_mode(0o777)).unwrap();
    let marks = markers(&shared, "a1");
    assert!(mark_started(&marks).is_err());
    assert!(mark_stopped(&marks).is_err());
    assert!(!marks.started.exists());
    assert_eq!(
        fs::metadata(&shared).unwrap().permissions().mode() & 0o777,
        0o777
    );

    let link = scratch.0.join("redirect");
    symlink(&shared, &link).unwrap();
    assert!(mark_started(&markers(&link, "a1")).is_err());
    assert!(mark_stopped(&markers(&link, "a1")).is_err());

    let private = scratch.0.join("private");
    let marks = markers(&private, "a1");
    mark_started(&marks).unwrap();
    assert_eq!(
        fs::metadata(&private).unwrap().permissions().mode() & 0o777,
        0o700
    );
    assert_eq!(
        fs::metadata(&marks.started).unwrap().permissions().mode() & 0o777,
        0o600
    );
    // Duplicate starts, stops and a resumed ID all replace only valid markers.
    mark_started(&marks).unwrap();
    mark_stopped(&marks).unwrap();
    mark_stopped(&marks).unwrap();
    mark_started(&marks).unwrap();
    assert!(marks.started.is_file());
    assert!(!marks.done.exists());
}

/// The user's settings and hooks stay as they were, in their order: tiili's hooks are added once, replaced on a
/// second add, and taking them out gives back the settings it started from.
#[test]
fn hooks_are_added_and_removed_around_the_users_settings() {
    let users = json!({
        "model": "opus",
        "hooks": {
            "SubagentStop": [{"matcher": "Explore", "hooks": [{"type": "command", "command": "say done"}]}],
            "PreToolUse": [{"hooks": [{"type": "command", "command": "lint"}]}],
        },
        "permissions": {"allow": ["Bash(ls)"]},
    });
    assert!(!has_hooks(&users));
    let added = with_hooks(users.clone());
    assert!(has_hooks(&added));
    let start = &added["hooks"]["SubagentStart"];
    assert_eq!(start.as_array().unwrap().len(), 1, "{added:#}");
    assert_eq!(start[0]["hooks"][0]["command"], HOOK_COMMAND);
    assert_eq!(start[0]["hooks"][0]["async"], true);
    let session = &added["hooks"]["SessionStart"];
    assert_eq!(session[0]["hooks"][0]["command"], HOOK_COMMAND);
    assert_eq!(
        session[0]["hooks"][0]["async"], true,
        "Claude Code's start never waits on it"
    );
    let stop = added["hooks"]["SubagentStop"].as_array().unwrap();
    assert_eq!(stop.len(), 2, "the user's stop hook stays: {added:#}");
    assert_eq!(stop[0]["hooks"][0]["command"], "say done");
    assert!(stop[1]["hooks"][0].get("async").is_none());

    assert_eq!(with_hooks(added.clone()), added, "adding twice adds once");
    assert_eq!(without_hooks(added), users);
    assert_eq!(without_hooks(with_hooks(json!({}))), json!({}));
    assert!(HOOK_COMMAND.contains(HOOK_MARK));
}

/// In the file only the `hooks` entry changes: every other entry keeps its place and its text. The file is created
/// when missing, and one that is not a JSON object is reported and left as it was.
#[test]
fn settings_file_is_created_or_left_alone_when_unreadable() {
    let scratch = Scratch::new("settings");
    let home = scratch.0.join("home");
    let path = settings_path(&home);

    assert_eq!(set_hooks(&home, false).unwrap(), path);
    assert!(!path.exists(), "turning off writes no file");
    set_hooks(&home, true).unwrap();
    let written: Value = serde_json::from_str(&fs::read_to_string(&path).unwrap()).unwrap();
    assert!(has_hooks(&written));
    set_hooks(&home, false).unwrap();
    assert_eq!(fs::read_to_string(&path).unwrap().trim(), "{}");

    let users = "{\n  \"model\": \"opus\",\n  \"env\": {\"B\": \"2\", \"A\": \"1\"},\n  \"hooks\": {\"Stop\": [{\"hooks\": [{\"type\": \"command\", \"command\": \"say\"}]}]},\n  \"alwaysThinkingEnabled\": true\n}\n";
    fs::write(&path, users).unwrap();
    set_hooks(&home, true).unwrap();
    let text = fs::read_to_string(&path).unwrap();
    let at = |needle: &str| {
        text.find(needle)
            .unwrap_or_else(|| panic!("{needle} in {text}"))
    };
    assert!(
        at("\"model\"") < at("\"env\"") && at("\"env\"") < at("\"hooks\""),
        "{text}"
    );
    assert!(at("\"hooks\"") < at("\"alwaysThinkingEnabled\""), "{text}");
    assert!(
        text.contains("\"env\": {\"B\": \"2\", \"A\": \"1\"}"),
        "{text}"
    );
    assert!(
        text.contains(HOOK_MARK) && text.contains("\"say\""),
        "{text}"
    );
    set_hooks(&home, false).unwrap();
    let back: Value = serde_json::from_str(&fs::read_to_string(&path).unwrap()).unwrap();
    assert_eq!(back, serde_json::from_str::<Value>(users).unwrap());
    assert!(fs::read_to_string(&path)
        .unwrap()
        .contains("{\"B\": \"2\", \"A\": \"1\"}"));

    for broken in ["{ not json", "[1, 2]", r#"{"hooks": []}"#] {
        fs::write(&path, broken).unwrap();
        let err = set_hooks(&home, true).unwrap_err();
        assert_eq!(err.kind(), std::io::ErrorKind::InvalidData, "{broken}");
        assert_eq!(fs::read_to_string(&path).unwrap(), broken);
    }
}

/// A runner that is never needed: the Claude Code row runs nothing.
struct NoRunner;

impl Runner for NoRunner {
    fn run(
        &self,
        _: &Path,
        args: &[&str],
        _: &std::ffi::OsStr,
        _: &[(String, std::ffi::OsString)],
    ) -> std::io::Result<Ran> {
        panic!("ran {args:?}");
    }
}

/// Settings → Integrations: the Claude Code subagent panes row is ticked when the hooks are in the settings, and
/// saving it adds or removes them.
#[test]
fn the_integration_row_installs_and_removes_the_hooks() {
    let scratch = Scratch::new("row");
    let home = scratch.0.join("home");
    let env = Env {
        app_data: scratch.0.join("app-data"),
        home: Some(home.clone()),
        path: Vec::new(),
        vars: Vec::new(),
        runner: &NoRunner,
    };
    let row = |env: &Env| {
        status(env)
            .into_iter()
            .find(|row| row.id == CLAUDE_SUBAGENT_PANES)
            .unwrap()
    };
    let before = row(&env);
    assert!(!before.installed && !before.available, "{before:?}");
    assert_eq!(before.location, settings_path(&home).display().to_string());

    let change = |on| {
        apply(
            &env,
            &[Change {
                id: CLAUDE_SUBAGENT_PANES.to_string(),
                on,
            }],
        )
    };
    assert!(change(true)[0].ok);
    assert!(row(&env).installed);
    assert!(change(false)[0].ok);
    assert!(!row(&env).installed);

    fs::write(settings_path(&home), "{ broken").unwrap();
    let failed = &change(true)[0];
    assert!(!failed.ok);
    assert!(
        failed.fix.as_deref().unwrap().contains("valid JSON"),
        "{failed:?}"
    );
}

/// Refresh on app update: hooks an older tiili added are replaced with this version's; none are added when absent.
#[test]
fn a_new_version_rewrites_installed_hooks_only() {
    let scratch = Scratch::new("refresh");
    let (app_data, home) = (scratch.0.join("app-data"), scratch.0.join("home"));
    tiili_lib::integrations::refresh_installed(&app_data, Some(&home), "0.2.0").unwrap();
    assert!(!settings_path(&home).exists());

    let old = json!({"hooks": {"SubagentStart": [{"hooks": [{"type": "command", "command": "tiili claude-hook --old"}]}]}});
    fs::create_dir_all(settings_path(&home).parent().unwrap()).unwrap();
    fs::write(settings_path(&home), old.to_string()).unwrap();
    tiili_lib::integrations::refresh_installed(&app_data, Some(&home), "0.3.0").unwrap();
    let now: Value =
        serde_json::from_str(&fs::read_to_string(settings_path(&home)).unwrap()).unwrap();
    assert_eq!(now, with_hooks(json!({})));
}

#[test]
fn marker_home_prefers_the_profile_on_windows_and_home_elsewhere() {
    let env = |name: &str| match name {
        "HOME" => Some("/c/Users/me".into()),
        "USERPROFILE" => Some(r"C:\Users\me".into()),
        _ => None,
    };
    let expected = if cfg!(windows) {
        r"C:\Users\me"
    } else {
        "/c/Users/me"
    };
    assert_eq!(marker_home(&env), Some(PathBuf::from(expected)));
    let only_home = |name: &str| (name == "HOME").then(|| "/home/me".into());
    assert_eq!(marker_home(&only_home), Some(PathBuf::from("/home/me")));
    assert_eq!(marker_home(&|_: &str| Some("".into())), None);
}
