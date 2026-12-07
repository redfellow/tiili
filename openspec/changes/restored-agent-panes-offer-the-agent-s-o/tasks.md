# Tasks

## 1. Recording

- [ ] 1.1 Add the `set-resume` control op and CLI command with validation and help/describe entries; verify with `cargo test` cases for parsing, refusal and round trip
- [ ] 1.2 Store the record per session with the owner and foreground rules, and return it from `running()`; verify with unit tests for helper, same-pid and dead-owner reports
- [ ] 1.3 Drop the record on each "agent gone" signal in design.md, covering Windows; verify with unit tests per signal

## 2. Saving and restoring

- [ ] 2.1 Carry the record to the frontend, save it in the pane entry and omit it when the setting is off; verify with `session.test.ts` and a test that a report schedules a save
- [ ] 2.2 Drop a record whose transcript is missing when the session is loaded; verify with a Rust test
- [ ] 2.3 Build the preface and quoted history line, local panes only, minimized included; verify with `session.test.ts` including paths with spaces and quotes

## 3. Integrations

- [ ] 3.1 Add the `SessionStart` hook and its handling, independent of `TIILI_SUBAGENT_PANES`; verify with `claude_hook.rs` and `cli.rs` tests, including upgrade of existing hooks
- [ ] 3.2 Report from the omp extension on start, switch and branch; verify in a real omp run in a pane with `/new`, `/resume`, fork, a profile and `omp -p`
- [ ] 3.3 Link, unlink and catch up omp profiles; verify with `integrations.rs` tests using the fake runner
- [ ] 3.4 Update the integration descriptions, `integrations/subagent-panes/README.md` and user docs that describe restore; verify the docs-sync tests pass

## 4. Integration check

- [ ] 4.1 Run the full tests, typecheck and clippy, then in a dev build quit and relaunch with omp and Claude Code panes and confirm Up then Enter resumes each session
