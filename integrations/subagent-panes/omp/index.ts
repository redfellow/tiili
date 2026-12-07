// Oh My Pi extension for tiili panes. It does two things when omp runs inside tiili:
//
// - Subagent panes: each subagent gets its own tiili pane that follows its transcript live, beside the pane omp runs
//   in. The subagent itself still runs inside omp as usual (worktrees, budgets and results are untouched); the pane
//   only reads its session file.
// - Resume: the main agent tells tiili its session with `tiili set-resume`, so after tiili quits and relaunches the
//   pane offers `omp --restore <session file>` (Up then Enter) instead of a new session.
//
// omp rebinds every extension factory to each subagent session, so `session_start` fires once per subagent with
// `ctx.agent.kind === "sub"`; its `ctx.sessionManager.getSessionFile()` is the transcript omp appends to. The pane
// runs `tiili follow` on it, which stops at omp's `session_exit` entry (or when this omp process is gone) and then
// closes the pane a few seconds later. The main agent reports its session file when it starts and again whenever it
// moves to another (`session_switch` on /new, /resume and fork, `session_branch`).
//
// Outside tiili (no TIILI_SOCKET) it does nothing. Set TIILI_SUBAGENT_PANES=0 to turn off the subagent panes only.

import path from "node:path";

import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent";

/** What reporting the session reads from a handler's context. */
interface SessionContext {
  agent?: { kind?: string };
  hasUI?: boolean;
  sessionManager: { getSessionFile(): string | undefined | null };
}

export default function tiiliSubagentPanes(pi: ExtensionAPI) {
  if (!process.env.TIILI_SOCKET) return;
  const panes = process.env.TIILI_SUBAGENT_PANES !== "0";

  // Tells tiili how to resume the main agent's session in this pane. `tiili` ignores it when another agent's process
  // already holds the pane, and drops it once this process ends while tiili runs.
  const reportResume = async (ctx: SessionContext) => {
    // A run without a UI (`omp -p`, started by a script or another agent) is not what the pane is running.
    if (ctx.agent?.kind === "sub" || !ctx.hasUI) return;
    const file = ctx.sessionManager.getSessionFile();
    if (!file) return;
    // omp sets OMP_PROFILE whenever it runs a named profile, from --profile too.
    const profile = process.env.OMP_PROFILE ? ["--profile", process.env.OMP_PROFILE] : [];
    const result = await pi.exec("tiili", [
      "set-resume",
      "--pid",
      String(process.pid),
      "--file",
      file,
      "--",
      "omp",
      ...profile,
      "--restore",
      file,
    ]);
    if (result.code !== 0) {
      pi.logger.warn("tiili: tiili set-resume failed", { code: result.code, stderr: result.stderr.trim() });
    }
  };

  pi.on("session_switch", (_event, ctx) => reportResume(ctx));
  pi.on("session_branch", (_event, ctx) => reportResume(ctx));

  pi.on("session_start", async (_event, ctx) => {
    const agent = ctx.agent;
    if (agent?.kind !== "sub") return reportResume(ctx);
    // The advisor reviews turns in the background; it is not a subagent anyone asked for.
    if (!panes || agent.id === "advisor") return;
    const file = ctx.sessionManager.getSessionFile();
    if (!file) return;

    const label = path.basename(file, ".jsonl");
    const title = label && label !== agent.name ? `${agent.name} · ${label}` : agent.name;
    const result = await pi.exec("tiili", [
      "open",
      // One pane per subagent: a second session_start for the same agent (revived, resumed) reuses it while it lives.
      "--key",
      `omp-subagent-${agent.id}`,
      "--title",
      title,
      "--cwd",
      ctx.cwd,
      "--",
      "tiili",
      "follow",
      file,
      "--title",
      title,
      "--pid",
      String(process.pid),
    ]);
    if (result.code !== 0) {
      pi.logger.warn("tiili-subagent-panes: tiili open failed", { code: result.code, stderr: result.stderr.trim() });
    }
  });
}
