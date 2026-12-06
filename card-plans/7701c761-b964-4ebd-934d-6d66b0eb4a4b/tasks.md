## 1. Update the stale host test

- [ ] 1.1 In `src-tauri/tests/control_server.rs`, update `an_agent_outside_finds_the_app_and_only_reads_and_sends` (rename it, for example to `an_agent_outside_finds_the_app_and_only_reads_sends_and_closes`, and update its doc comment). Assert that `app.request(&Op::Close { target: 3 })` returns `Ok(Reply::Done)`. Assert that `app.request(&Op::List)` fails with code `not_shared`. Expect the recorder to hold `[(OUTSIDE, read), (OUTSIDE, send), (OUTSIDE, Op::Close { target: 3 })]`. Keep the `#[ignore = "host: ..."]` attribute.
  Tests to update: src-tauri/tests/control_server.rs
  - proof: `cargo test --manifest-path src-tauri/Cargo.toml --test control_server`
  - proof: `cargo clippy --manifest-path src-tauri/Cargo.toml --lib --test control_server -- -D warnings`
  - proof: `cargo fmt --manifest-path src-tauri/Cargo.toml --check`
