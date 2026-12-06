# Fix failing checks: cargo-test-host-card & cargo-test-host

## Why

`4d87213` "Let tiili mcp close a pane an outside agent opened (#293)" changed what the agent token can do. `parse_request_with` in `src-tauri/src/control.rs` now accepts `Op::Close` from an outside agent, and the app checks it against the panes outside agents opened. That commit updated the unit test in `control.rs`. It did not update the host test `an_agent_outside_finds_the_app_and_only_reads_and_sends` in `src-tauri/tests/control_server.rs`, which still expects a close sent with the agent token to be refused with `not_shared`. Over the real socket, the test's `Recorder` handler now receives that close and answers `Done`, so line 544 fails. The sandbox skips host tests, so the failure only appeared in the host checks.

## What Changes

- Bring the host test in line with the new rule:
  - A close sent with the agent token now reaches the handler as caller `OUTSIDE` and is answered `Done`.
  - An op the agent token still may not use, `Op::List`, is refused with `not_shared` before it reaches the handler.
  - Update the doc comment and the expected record of what reached the handler to match.
- No app code changes. #293 intended the new behaviour (see its commit message, the `control.rs` module docs and the unit test `the_agent_token_only_reads_sends_opens_and_closes_from_outside`).

## Acceptance

- `cargo test --manifest-path src-tauri/Cargo.toml --test control_server -- --include-ignored` passes on the host. The `cargo-test-host-card` and `cargo-test-host` checks run it.
- In the sandbox, the `control_server` target compiles and clippy is clean for it.

## Citations

- `src-tauri/tests/control_server.rs:510-555`
- `src-tauri/src/control.rs` `parse_request_with` (the outside op whitelist now includes `Op::Close { .. }`)
- `git show 4d87213`

## Assumptions

- The refusal check uses `Op::List`, which the unit test in `control.rs` also lists as refused. Alternative: `Op::Minimize`.
- The test also asserts that the close now reaches the handler, not just drops the old refusal. Alternative: delete the close assertion and keep no refusal check.
