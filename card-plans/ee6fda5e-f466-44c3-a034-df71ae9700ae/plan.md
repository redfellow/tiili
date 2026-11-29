# Fix failing check: openspec

## Why
`openspec validate --all --strict` fails on hv/main because one requirement is too long. The requirement is `Integration status from disk` in `openspec/specs/agent-integrations/spec.md` (requirements[1]), and its text is over 500 characters. Strict mode treats that warning as a failure, so the `openspec` check fails and auto merges wait. The card says the sandbox caused it, but nothing in the sandbox does: the cause is the spec text, which arrived with #274 (e1cf5b3, "Find agent tools whose folder only ~/.zshrc puts on PATH").

## What Changes
- In `openspec/specs/agent-integrations/spec.md`, cut the sentence about how PATH is worked out ("On macOS and Linux, PATH SHALL mean …") out of `Integration status from disk`.
- Put that sentence in a new requirement right after it, `### Requirement: Tool lookup on PATH`. It says the same thing in the same words.
- Move the scenario `Tool on a PATH set in the shell's interactive files` under the new requirement. The scenarios `Installed outside the app`, `Tool missing` and `Turn off without the tool` stay under `Integration status from disk`.
- No code, behaviour or other spec changes.

## Acceptance
- `openspec validate agent-integrations --type spec --strict` passes.
- `openspec validate --all --strict` passes.
- Each requirement has at least one scenario, and the text of each, up to its first scenario, is at most 500 characters.

## Citations
- `openspec/specs/agent-integrations/spec.md`, `### Requirement: Integration status from disk`
- The check output on the card: `✗ spec/agent-integrations … requirements[1]: Requirement text is very long (>500 characters)`
- No test reads these requirement or scenario names. A search of `src`, `src-tauri/src`, `src-tauri/tests` and `docs` found them only in the spec.

## Assumptions
- I chose to split the requirement rather than shorten its wording. Shortening could lose the order of the PATH fallbacks.
- I edited the main spec directly rather than through an OpenSpec change with a MODIFIED and an ADDED requirement. The edit changes no behaviour, and the check has to pass on the base branch as soon as this merges.
