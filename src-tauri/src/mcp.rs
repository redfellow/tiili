//! `tiili mcp`: a Model Context Protocol server on stdin and stdout, for coding agents that do not run in a tiili
//! pane (Claude Code in a desktop app, an editor's agent). It offers five tools: `list_panes`, `read_pane`,
//! `send_to_pane`, `open_pane` and `close_pane`. It finds the running app through the discovery file the app writes
//! (see [`crate::control_server::ControlServer::advertise`]) and sends that file's agent token, with which the app
//! takes only reads and sends of panes the user shared with agents from the pane's menu, opens while the user shares
//! every pane with agents, and closes of shared panes such an agent opened.
//!
//! Messages are JSON-RPC 2.0, one per line. Only what the tools need is answered: `initialize`, `ping`,
//! `tools/list` and `tools/call`; notifications are read and ignored.

use std::io::{BufRead, Write};
use std::path::{Path, PathBuf};

use serde_json::{json, Value};

use crate::control::{
    parse_reply, request_line, CliError, Op, PaneInfo, Reply, MAX_READ_LINES, OUTSIDE,
};
use crate::control_server::{discovery_dir, Discovery};

/// The MCP version answered when the client asks for none.
const PROTOCOL_VERSION: &str = "2025-06-18";

/// What the server tells the agent when it connects.
const INSTRUCTIONS: &str = "tiili is the terminal the user works in; its panes run shells, servers, logs and other \
agents. list_panes shows every pane; read_pane and send_to_pane work only on panes the user shared with agents \
(shared true). For any other pane, ask the user to right-click it in tiili and choose Share with Agents. open_pane \
starts a program in a new pane of the focused window, and works only while the user shares every pane with agents \
(tiili's settings); close_pane closes a pane open_pane opened, while it is still shared. Never type into a pane or start a program the user did not ask you to, and never type passwords \
or other secrets.";

/// Sends one request to the running app and reads its reply.
pub trait Reach {
    fn request(&self, op: &Op) -> Result<Reply, CliError>;
}

/// The running app, found afresh for every request through the discovery files in `dir`, newest first.
pub struct Discovered {
    pub dir: PathBuf,
}

impl Discovered {
    /// The discovery files in `dir` that read, newest first.
    fn candidates(&self) -> Vec<Discovery> {
        let Ok(entries) = std::fs::read_dir(&self.dir) else {
            return Vec::new();
        };
        let mut found: Vec<(std::time::SystemTime, Discovery)> = entries
            .flatten()
            .filter(|e| {
                let name = e.file_name();
                let name = name.to_string_lossy();
                name.starts_with("agent-") && name.ends_with(".json")
            })
            .filter_map(|e| {
                let modified = e.metadata().and_then(|m| m.modified()).ok()?;
                let text = std::fs::read(e.path()).ok()?;
                let discovery: Discovery = serde_json::from_slice(&text).ok()?;
                Some((modified, discovery))
            })
            .collect();
        found.sort_by_key(|(modified, _)| std::cmp::Reverse(*modified));
        found.into_iter().map(|(_, d)| d).collect()
    }
}

impl Reach for Discovered {
    fn request(&self, op: &Op) -> Result<Reply, CliError> {
        // The CLI's hints speak of the pane `tiili` runs in; outside one the fix is starting tiili.
        let unreachable = |why: String| CliError::FromApp {
            error: Box::new(CliError::Unreachable(why)),
            suggestion:
                "start tiili; a tiili older than tiili mcp cannot be reached from outside its panes"
                    .to_string(),
        };
        let candidates = self.candidates();
        if candidates.is_empty() {
            return Err(unreachable(format!(
                "{}: no running tiili app advertises itself there",
                self.dir.display()
            )));
        }
        let mut last = String::new();
        // An app that crashed leaves its file behind: the next newest is tried.
        for discovery in candidates {
            let line = request_line(&discovery.token, OUTSIDE, op);
            match crate::cli::ask(Path::new(&discovery.endpoint), &line) {
                Ok(reply) => return parse_reply(&reply),
                Err(e) => last = format!("{}: {e}", discovery.endpoint),
            }
        }
        Err(unreachable(last))
    }
}

/// Serves MCP on `input` and `out` until the input ends, reaching the app through `app`.
pub fn serve(input: impl BufRead, out: &mut dyn Write, app: &dyn Reach) {
    for line in input.lines() {
        let Ok(line) = line else { return };
        if line.trim().is_empty() {
            continue;
        }
        if let Some(reply) = answer(&line, app) {
            if writeln!(out, "{reply}").and_then(|()| out.flush()).is_err() {
                return;
            }
        }
    }
}

/// `tiili mcp`: serves MCP on stdin and stdout with the app found in [`discovery_dir`].
pub fn run(out: &mut dyn Write) {
    let app = Discovered {
        dir: discovery_dir(),
    };
    serve(std::io::stdin().lock(), out, &app);
}

/// The answer to one message, `None` for a notification.
pub fn answer(line: &str, app: &dyn Reach) -> Option<Value> {
    let message: Value = match serde_json::from_str(line) {
        Ok(message) => message,
        Err(e) => return Some(failure(Value::Null, -32700, &format!("parse error: {e}"))),
    };
    let id = message.get("id").cloned()?;
    let method = message.get("method").and_then(Value::as_str).unwrap_or("");
    let params = message.get("params").cloned().unwrap_or(Value::Null);
    let result = match method {
        "initialize" => json!({
            "protocolVersion": params
                .get("protocolVersion")
                .and_then(Value::as_str)
                .unwrap_or(PROTOCOL_VERSION),
            "capabilities": { "tools": {} },
            "serverInfo": { "name": "tiili", "version": env!("CARGO_PKG_VERSION") },
            "instructions": INSTRUCTIONS,
        }),
        "ping" => json!({}),
        "tools/list" => json!({ "tools": tools() }),
        "tools/call" => call(&params, app),
        _ => return Some(failure(id, -32601, &format!("no method {method}"))),
    };
    Some(json!({ "jsonrpc": "2.0", "id": id, "result": result }))
}

fn failure(id: Value, code: i64, message: &str) -> Value {
    json!({ "jsonrpc": "2.0", "id": id, "error": { "code": code, "message": message } })
}

/// The tools, as `tools/list` describes them.
fn tools() -> Value {
    json!([
        {
            "name": "list_panes",
            "description": "List every pane of every open tiili window: its id, window, tab, folder, repository, \
                what runs in it, and shared, whether the user shared it with agents. Only shared panes can be read or \
                typed into.",
            "inputSchema": { "type": "object", "properties": {}, "additionalProperties": false },
            "annotations": { "readOnlyHint": true },
        },
        {
            "name": "read_pane",
            "description": "Read a shared tiili pane's text as plain lines, without colours: its screen, or with \
                lines its last lines of scrollback and screen.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "pane": { "type": "integer", "description": "the pane's id, from list_panes" },
                    "lines": {
                        "type": "integer",
                        "minimum": 1,
                        "maximum": MAX_READ_LINES,
                        "description": "read this many last lines instead of the screen",
                    },
                },
                "required": ["pane"],
                "additionalProperties": false,
            },
            "annotations": { "readOnlyHint": true },
        },
        {
            "name": "send_to_pane",
            "description": "Type text into a shared tiili pane, as if the user typed it, and with enter press Enter \
                after it, so a shell runs it. Read the pane afterwards to see what happened. \\u0003 is Ctrl+C.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "pane": { "type": "integer", "description": "the pane's id, from list_panes" },
                    "text": { "type": "string", "description": "what to type; may be empty with enter" },
                    "enter": { "type": "boolean", "description": "press Enter after the text (default false)" },
                },
                "required": ["pane"],
                "additionalProperties": false,
            },
            "annotations": { "destructiveHint": true },
        },
        {
            "name": "open_pane",
            "description": "Open a new pane in the focused tiili window running command, in folder cwd, and answer its \
                id. The pane is shared with agents, so read_pane and send_to_pane reach it. Only while the user shares \
                every pane with agents in tiili's settings. The command is looked up on this server's PATH.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "command": {
                        "type": "array",
                        "items": { "type": "string" },
                        "minItems": 1,
                        "description": "the program and its arguments, such as [\"npm\", \"run\", \"dev\"]",
                    },
                    "cwd": { "type": "string", "description": "the absolute folder to run it in (default: home)" },
                    "title": { "type": "string", "description": "the pane's title (default: what runs in it)" },
                },
                "required": ["command"],
                "additionalProperties": false,
            },
            "annotations": { "destructiveHint": true },
        },
        {
            "name": "close_pane",
            "description": "Close a tiili pane that open_pane opened, ending what runs in it, without asking the user. \
                Only while the pane is still shared with agents; a pane the user opened is never closed.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "pane": { "type": "integer", "description": "the pane's id, as open_pane answered it" },
                },
                "required": ["pane"],
                "additionalProperties": false,
            },
            "annotations": { "destructiveHint": true },
        },
    ])
}

/// The result of a `tools/call`: the tool's text, or its error as a tool error the agent can read.
fn call(params: &Value, app: &dyn Reach) -> Value {
    let name = params.get("name").and_then(Value::as_str).unwrap_or("");
    let args = params.get("arguments").cloned().unwrap_or(json!({}));
    let outcome = match name {
        "list_panes" => list(app),
        "read_pane" => pane(&args).and_then(|target| {
            let lines = match args.get("lines") {
                None | Some(Value::Null) => None,
                Some(n) => Some(
                    n.as_u64()
                        .and_then(|n| u32::try_from(n).ok())
                        .filter(|n| (1..=MAX_READ_LINES).contains(n))
                        .ok_or_else(|| {
                            CliError::Usage(format!("lines must be from 1 to {MAX_READ_LINES}"))
                        })?,
                ),
            };
            match app.request(&Op::Read { target, lines })? {
                Reply::Text(text) if text.is_empty() => Ok("(the pane shows nothing)".to_string()),
                Reply::Text(text) => Ok(text),
                _ => Err(CliError::BadReply("tiili sent no text".into())),
            }
        }),
        "send_to_pane" => pane(&args).and_then(|target| {
            let text = args
                .get("text")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string();
            let enter = args.get("enter").and_then(Value::as_bool).unwrap_or(false);
            if text.is_empty() && !enter {
                return Err(CliError::Usage(
                    "nothing to type: give text, or enter".into(),
                ));
            }
            app.request(&Op::Send {
                target,
                text,
                enter,
            })?;
            Ok(format!(
                "typed into pane {target}{}",
                if enter { " and pressed Enter" } else { "" }
            ))
        }),
        "open_pane" => open(&args).and_then(|op| match app.request(&op)? {
            Reply::Opened { pane, .. } => Ok(format!("opened pane {pane}")),
            _ => Err(CliError::BadReply("tiili sent no pane".into())),
        }),
        "close_pane" => pane(&args).and_then(|target| {
            app.request(&Op::Close { target })?;
            Ok(format!("closed pane {target}"))
        }),
        _ => Err(CliError::Usage(format!("no tool {name}"))),
    };
    match outcome {
        Ok(text) => json!({ "content": [{ "type": "text", "text": text }] }),
        Err(error) => json!({
            "content": [{
                "type": "text",
                "text": format!("{} ({})\nhint: {}", error.message(), error.code(), error.suggestion()),
            }],
            "isError": true,
        }),
    }
}

/// `open_pane`'s arguments as an open, with this server's `PATH`.
fn open(args: &Value) -> Result<Op, CliError> {
    let command: Vec<String> = args
        .get("command")
        .and_then(Value::as_array)
        .and_then(|words| {
            words
                .iter()
                .map(|w| w.as_str().map(str::to_string))
                .collect()
        })
        .filter(|words: &Vec<String>| words.first().is_some_and(|w| !w.is_empty()))
        .ok_or_else(|| CliError::Usage("command must be the program and its arguments".into()))?;
    let text = |name: &str| -> Result<Option<String>, CliError> {
        match args.get(name) {
            None | Some(Value::Null) => Ok(None),
            Some(Value::String(s)) if !s.is_empty() => Ok(Some(s.clone())),
            Some(_) => Err(CliError::Usage(format!("{name} must be a string"))),
        }
    };
    let cwd = text("cwd")?;
    if cwd.as_deref().is_some_and(|c| !Path::new(c).is_absolute()) {
        return Err(CliError::Usage("cwd must be an absolute folder".into()));
    }
    Ok(Op::Open {
        cwd,
        title: text("title")?,
        command,
        path: std::env::var("PATH").ok(),
        key: None,
        minimized: false,
    })
}

/// The `pane` argument.
fn pane(args: &Value) -> Result<u32, CliError> {
    args.get("pane")
        .and_then(Value::as_u64)
        .and_then(|p| u32::try_from(p).ok())
        .filter(|&p| p != OUTSIDE)
        .ok_or_else(|| CliError::Usage("pane must be a pane id from list_panes".into()))
}

/// `list_panes`: every pane as JSON, with what an agent outside the panes needs.
fn list(app: &dyn Reach) -> Result<String, CliError> {
    let Reply::Listed(panes) = app.request(&Op::Panes)? else {
        return Err(CliError::BadReply("tiili sent no panes".into()));
    };
    let panes: Vec<Value> = panes.iter().map(pane_entry).collect();
    Ok(serde_json::to_string_pretty(&panes).unwrap_or_default())
}

fn pane_entry(p: &PaneInfo) -> Value {
    json!({
        "id": p.id,
        "shared": p.shared,
        "window": p.window,
        "tab": p.tab,
        "title": p.title.as_deref().unwrap_or(&p.label),
        "cwd": p.cwd,
        "host": p.host,
        "repo": p.repo.as_ref().map(|r| &r.name),
        "running": p.running.as_ref().and_then(|r| r.command.clone().or_else(|| r.program.clone())),
        "minimized": p.minimized,
        "attention": p.attention.as_ref().map(|a| a.message.clone().unwrap_or_default()),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Mutex;

    /// An app with panes 3 (shared) and 4 (not), recording what it is asked.
    #[derive(Default)]
    struct FakeApp(Mutex<Vec<Op>>);

    impl Reach for FakeApp {
        fn request(&self, op: &Op) -> Result<Reply, CliError> {
            self.0.lock().unwrap().push(op.clone());
            match op {
                Op::Panes => Ok(Reply::Listed(vec![
                    PaneInfo {
                        id: 3,
                        shared: true,
                        window: "main".into(),
                        cwd: "/work".into(),
                        label: "work".into(),
                        ..PaneInfo::default()
                    },
                    PaneInfo {
                        id: 4,
                        label: "home".into(),
                        ..PaneInfo::default()
                    },
                ])),
                Op::Read { target: 3, .. } => Ok(Reply::Text("$ ls\na b\n".into())),
                Op::Open { .. } => Ok(Reply::Opened {
                    pane: 12,
                    reused: false,
                }),
                Op::Send { target: 3, .. } | Op::Close { target: 12 } => Ok(Reply::Done),
                Op::Read { target, .. } | Op::Send { target, .. } => Err(CliError::FromApp {
                    error: Box::new(CliError::NotShared(format!(
                        "pane {target} is not shared with agents"
                    ))),
                    suggestion: "ask the user to share the pane".into(),
                }),
                _ => Err(CliError::NotShared("no".into())),
            }
        }
    }

    fn ask(app: &FakeApp, message: Value) -> Value {
        answer(&message.to_string(), app).expect("a request is answered")
    }

    fn tool(app: &FakeApp, name: &str, arguments: Value) -> Value {
        ask(
            app,
            json!({ "jsonrpc": "2.0", "id": 9, "method": "tools/call", "params": { "name": name, "arguments": arguments } }),
        )["result"]
            .clone()
    }

    #[test]
    fn initialize_echoes_the_version_and_offers_tools() {
        let app = FakeApp::default();
        let reply = ask(
            &app,
            json!({ "jsonrpc": "2.0", "id": 1, "method": "initialize", "params": { "protocolVersion": "2025-03-26" } }),
        );
        assert_eq!(reply["id"], 1);
        assert_eq!(reply["result"]["protocolVersion"], "2025-03-26");
        assert!(reply["result"]["capabilities"]["tools"].is_object());
        assert_eq!(reply["result"]["serverInfo"]["name"], "tiili");
        let names: Vec<String> = ask(
            &app,
            json!({ "jsonrpc": "2.0", "id": 2, "method": "tools/list" }),
        )["result"]["tools"]
            .as_array()
            .unwrap()
            .iter()
            .map(|t| t["name"].as_str().unwrap().to_string())
            .collect();
        assert_eq!(
            names,
            [
                "list_panes",
                "read_pane",
                "send_to_pane",
                "open_pane",
                "close_pane"
            ]
        );
    }

    #[test]
    fn notifications_get_no_answer_and_unknown_methods_an_error() {
        let app = FakeApp::default();
        assert_eq!(
            answer(
                r#"{"jsonrpc":"2.0","method":"notifications/initialized"}"#,
                &app
            ),
            None
        );
        let reply = ask(
            &app,
            json!({ "jsonrpc": "2.0", "id": "x", "method": "resources/list" }),
        );
        assert_eq!(reply["error"]["code"], -32601);
        assert_eq!(answer("{", &app).unwrap()["error"]["code"], -32700);
    }

    #[test]
    fn tools_reach_the_app_as_reads_and_sends() {
        let app = FakeApp::default();
        let listed = tool(&app, "list_panes", json!({}));
        let panes: Value =
            serde_json::from_str(listed["content"][0]["text"].as_str().unwrap()).unwrap();
        assert_eq!(panes[0]["id"], 3);
        assert_eq!(panes[0]["shared"], true);
        assert_eq!(panes[1]["title"], "home");

        let read = tool(&app, "read_pane", json!({ "pane": 3, "lines": 50 }));
        assert_eq!(read["content"][0]["text"], "$ ls\na b\n");
        assert!(read.get("isError").is_none());

        let sent = tool(
            &app,
            "send_to_pane",
            json!({ "pane": 3, "text": "ls", "enter": true }),
        );
        assert_eq!(
            sent["content"][0]["text"],
            "typed into pane 3 and pressed Enter"
        );

        assert_eq!(
            *app.0.lock().unwrap(),
            [
                Op::Panes,
                Op::Read {
                    target: 3,
                    lines: Some(50)
                },
                Op::Send {
                    target: 3,
                    text: "ls".into(),
                    enter: true
                },
            ]
        );
    }

    #[test]
    fn refusals_and_bad_arguments_are_tool_errors_with_a_hint() {
        let app = FakeApp::default();
        let refused = tool(&app, "read_pane", json!({ "pane": 4 }));
        assert_eq!(refused["isError"], true);
        let text = refused["content"][0]["text"].as_str().unwrap();
        assert!(text.contains("not_shared"), "{text}");
        assert!(
            text.contains("hint: ask the user to share the pane"),
            "{text}"
        );
        for (name, args) in [
            ("read_pane", json!({})),
            ("read_pane", json!({ "pane": 3, "lines": 0 })),
            ("send_to_pane", json!({ "pane": 3 })),
            ("send_to_pane", json!({ "pane": 0, "text": "x" })),
            ("open_pane", json!({})),
            ("open_pane", json!({ "command": [] })),
            ("open_pane", json!({ "command": [""] })),
            ("open_pane", json!({ "command": "omp" })),
            ("open_pane", json!({ "command": ["omp"], "cwd": "work" })),
            ("open_pane", json!({ "command": ["omp"], "title": 3 })),
            ("close_pane", json!({})),
            ("close_pane", json!({ "pane": 0 })),
            ("frobnicate", json!({})),
        ] {
            assert_eq!(
                tool(&app, name, args.clone())["isError"],
                true,
                "{name} {args}"
            );
        }
        // Only the refused read reached the app.
        assert_eq!(app.0.lock().unwrap().len(), 1);
    }

    #[test]
    fn open_pane_opens_with_this_servers_path_and_answers_the_pane() {
        let app = FakeApp::default();
        let opened = tool(
            &app,
            "open_pane",
            json!({ "command": ["omp", "--resume"], "cwd": "/work", "title": "omp" }),
        );
        assert_eq!(opened["content"][0]["text"], "opened pane 12");
        assert!(opened.get("isError").is_none());
        assert_eq!(
            *app.0.lock().unwrap(),
            [Op::Open {
                cwd: Some("/work".into()),
                title: Some("omp".into()),
                command: vec!["omp".into(), "--resume".into()],
                path: std::env::var("PATH").ok(),
                key: None,
                minimized: false,
            }]
        );
    }

    #[test]
    fn close_pane_closes_by_id_and_passes_on_a_refusal() {
        let app = FakeApp::default();
        let closed = tool(&app, "close_pane", json!({ "pane": 12 }));
        assert_eq!(closed["content"][0]["text"], "closed pane 12");
        assert!(closed.get("isError").is_none());
        assert_eq!(
            tool(&app, "close_pane", json!({ "pane": 4 }))["isError"],
            true
        );
        assert_eq!(
            *app.0.lock().unwrap(),
            [Op::Close { target: 12 }, Op::Close { target: 4 }]
        );
    }

    #[test]
    fn serve_answers_line_by_line_and_skips_notifications() {
        let app = FakeApp::default();
        let input = concat!(
            r#"{"jsonrpc":"2.0","id":1,"method":"ping"}"#,
            "\n\n",
            r#"{"jsonrpc":"2.0","method":"notifications/initialized"}"#,
            "\n",
            r#"{"jsonrpc":"2.0","id":2,"method":"ping"}"#,
            "\n"
        );
        let mut out = Vec::new();
        serve(input.as_bytes(), &mut out, &app);
        let lines: Vec<Value> = String::from_utf8(out)
            .unwrap()
            .lines()
            .map(|l| serde_json::from_str(l).unwrap())
            .collect();
        assert_eq!(lines.len(), 2);
        assert_eq!(lines[1]["id"], 2);
        assert_eq!(lines[1]["result"], json!({}));
    }

    #[test]
    fn no_discovery_file_is_unreachable() {
        let dir = std::env::temp_dir().join(format!("tiili-mcp-empty-{}", std::process::id()));
        let _ = std::fs::create_dir_all(&dir);
        let app = Discovered { dir: dir.clone() };
        assert_eq!(
            app.request(&Op::Panes).map_err(|e| e.code()),
            Err("unreachable")
        );
        let _ = std::fs::remove_dir_all(dir);
    }
}
