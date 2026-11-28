# Tasks

- [x] 1.1 Split `Integration status from disk` in `openspec/specs/agent-integrations/spec.md`: move the PATH-resolution sentence into a new `### Requirement: Tool lookup on PATH` right after it, and move the scenario `Tool on a PATH set in the shell's interactive files` under the new requirement. Keep each requirement's text at or under 500 characters and give each at least one scenario.
  - proof: `openspec validate agent-integrations --type spec --strict`
  - proof: `openspec validate --all --strict`
