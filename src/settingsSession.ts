import type { Settings } from "./settings";

/** The settings dialogue's draft: edits preview the draft, Save commits it, Cancel returns to the saved settings. */
export interface SettingsSession {
  /** The settings last saved (or loaded), which Cancel returns to. */
  readonly saved: Settings;
  /** The settings being previewed. */
  readonly draft: Settings;
  /** Makes `next` the draft; returns whether it differs from the previous draft and so must be applied. */
  edit(next: Settings): boolean;
  /** Drops the draft and returns the saved settings, to be applied again. */
  cancel(): Settings;
  /** Makes `written` the saved settings once it is in the settings file; the draft is left as it is. */
  commit(written: Settings): void;
  /**
   * Makes `next`, saved elsewhere, the saved settings, and keeps the user's unsaved edits on top of it (see
   * {@link rebase}); returns the new draft.
   */
  adopt(next: Settings): Settings;
}

/** Whether two settings are equal by value. */
export const same = (a: Settings, b: Settings) => JSON.stringify(a) === JSON.stringify(b);

/** Whether the session has unsaved changes: its draft differs from the saved settings by value. */
export const dirty = (session: SettingsSession) => !same(session.draft, session.saved);

/** Whether saving `written` over `saved` turns Restore scrollback and commands off, so what was kept is deleted. */
export const turnsOffRestore = (saved: Settings, written: Settings) =>
  saved.behaviour.restoreScrollback && !written.behaviour.restoreScrollback;

/**
 * Settings read from the form while the user is typing: the scrollback stays the draft's until its field is
 * committed (left or Enter), since the partial numbers on the way to 50 000 clamp to 1 000 and would cut every open
 * pane's history.
 */
export function whileTyping(read: Settings, draft: Settings): Settings {
  return { ...read, behaviour: { ...read.behaviour, scrollback: draft.behaviour.scrollback } };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function rebaseValue(saved: unknown, draft: unknown, next: unknown): unknown {
  if (isRecord(saved) && isRecord(draft) && isRecord(next)) {
    return Object.fromEntries(Object.keys(next).map((key) => [key, rebaseValue(saved[key], draft[key], next[key])]));
  }
  return JSON.stringify(draft) === JSON.stringify(saved) ? next : draft;
}

/**
 * The draft once settings saved elsewhere (`next`: an edge drag's Zen width, the splash's opt-out, another window's
 * Save) replace `saved`: each setting the user changed in `draft` keeps the draft's value, and every other one takes
 * `next`'s.
 */
export function rebase(saved: Settings, draft: Settings, next: Settings): Settings {
  return rebaseValue(saved, draft, next) as Settings;
}

export function createSettingsSession(saved: Settings): SettingsSession {
  let baseline = saved;
  let draft = saved;
  return {
    get saved() { return baseline; },
    get draft() { return draft; },
    edit(next) {
      if (same(next, draft)) return false;
      draft = next;
      return true;
    },
    cancel() {
      draft = baseline;
      return baseline;
    },
    commit(written) {
      baseline = written;
    },
    adopt(next) {
      draft = rebase(baseline, draft, next);
      baseline = next;
      return draft;
    },
  };
}
