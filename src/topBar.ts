import type { Platform } from "./keymap";
import { createMinimizedBar, type BadgeHooks, type MinimizedBar } from "./minimizedBar";
import { stripKeyTarget, type TabEntry, type TabStrip } from "./tabs";

/** What the tab strip asks of its window. */
export interface TabStripOptions {
  /** Shows tab `index`. */
  onShow: (index: number) => void;
  /** Moves tab `from` to strip index `to`. */
  onReorder: (from: number, to: number) => void;
  /** Names tab `index` `name`; empty brings the automatic label back. Also called with undefined when a rename ends unchanged. */
  onRename: (index: number, name: string | undefined) => void;
  /** Opens tab `index`'s right-click menu. */
  onMenu: (index: number, event: MouseEvent) => void;
  /** Closes tab `index`, asking first when it holds more than one pane. */
  onClose: (index: number) => void;
}

export interface TopBarOptions {
  platform: Platform;
  /** True when the bar sits in the macOS overlay title bar, beside the native window buttons. */
  overlay: boolean;
  onNewPane: () => void;
  onNewTab: () => void;
  onHeynote: () => void;
  onResetLayout: () => void;
  onSettings: () => void;
  /** Opens the Keyboard Shortcuts sheet, as its shortcut does. */
  onShortcuts: () => void;
  /** Shows the count of panes that need you; off where the backend keeps no attention marks. */
  attentionCount?: boolean;
  /** The count's click: focuses the oldest pane that needs you, as the next-pane shortcut does. */
  onAttention: () => void;
  /** The window's tab strip, on the bar's left. */
  tabs: TabStripOptions;
  /** The window's minimized-pane badges, after the tab strip. */
  badges: BadgeHooks;
}

/**
 * What the top bar shows after it is made: the count of panes that need you, across all windows, the window's tabs
 * and its minimized panes' badges.
 */
export interface TopBar {
  setAttentionCount: (count: number) => void;
  tabs: TabStrip;
  badges: MinimizedBar;
}

/** How far the pointer moves on a tab before it is dragged rather than clicked, in pixels. */
const DRAG_THRESHOLD = 4;
/** Two clicks on the same tab this close together, in milliseconds, are a double-click, which renames it. */
const DOUBLE_CLICK_MS = 500;

/**
 * The tab strip in `strip`: one entry per tab in strip order, the shown one highlighted, each labelled in its focused
 * pane's tint with a brick and count when its panes need the user, and a close ✕ while the pointer or keyboard is on
 * it. Hidden with one tab. Clicking shows a tab, dragging reorders, right-clicking opens its menu, and double-clicking
 * or the menu's Rename… turns its label into a field until Enter or Escape. The strip is a tab list: arrow keys, Home
 * and End move the keyboard between tabs, Enter or Space shows one, Delete closes it and Escape goes back to the pane.
 */
function tabStrip(strip: HTMLElement, options: TabStripOptions): TabStrip {
  strip.className = "top-bar-tabs";
  strip.hidden = true;
  strip.setAttribute("role", "tablist");
  strip.setAttribute("aria-label", "Tabs");
  let entries: TabEntry[] = [];
  let shown = 0;
  let renaming: number | undefined;
  let lastClick: { index: number; at: number } | undefined;

  const entryAt = (x: number, y: number): number | undefined => {
    const tab = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-tab-index]");
    return tab && strip.contains(tab) ? Number(tab.dataset.tabIndex) : undefined;
  };

  const tabAt = (index: number) => strip.querySelector<HTMLElement>(`[role="tab"][data-tab-index="${index}"]`);

  /** The tab that has the keyboard, if one does. */
  const focusedTab = (): number | undefined => {
    const active = document.activeElement;
    if (!(active instanceof HTMLElement) || active.getAttribute("role") !== "tab" || !strip.contains(active)) {
      return undefined;
    }
    return Number(active.dataset.tabIndex);
  };

  /** Gives tab `index` the keyboard; it alone is reached by Tab, as one stop for the whole strip. */
  const focusTab = (index: number) => {
    strip.querySelectorAll<HTMLElement>('[role="tab"]').forEach((tab) => (tab.tabIndex = -1));
    const tab = tabAt(index);
    if (!tab) return;
    tab.tabIndex = 0;
    tab.focus();
  };

  const render = () => {
    // A tab with the keyboard keeps it through the redraw.
    const focused = focusedTab();
    const stop = focused !== undefined && focused < entries.length ? focused : shown;
    strip.hidden = entries.length < 2;
    strip.replaceChildren(
      ...entries.map((entry, index) => {
        const tab = document.createElement("div");
        tab.className = "top-bar-tab";
        tab.dataset.tabIndex = String(index);
        tab.toggleAttribute("data-shown", index === shown);
        tab.setAttribute("role", "tab");
        tab.setAttribute("aria-selected", String(index === shown));
        tab.setAttribute("aria-keyshortcuts", "Delete");
        tab.tabIndex = index === stop ? 0 : -1;
        if (entry.tint !== undefined) {
          tab.dataset.tint = String(entry.tint);
          tab.style.setProperty("--tab-tint", `var(--tint-${entry.tint})`);
          tab.style.setProperty("--tab-tint-on", `var(--tint-${entry.tint}-on)`);
        }
        if (entry.attention > 0) {
          const brick = document.createElement("span");
          brick.className = "pane-chip-brick";
          brick.setAttribute("aria-hidden", "true");
          const count = document.createElement("span");
          count.className = "top-bar-tab-count";
          count.textContent = String(entry.attention);
          tab.append(brick, count);
        }
        if (index === renaming) tab.append(renameField(index, entry.label));
        else {
          const label = document.createElement("span");
          label.className = "top-bar-tab-label";
          label.textContent = entry.label;
          tab.append(label, closeButton(index));
          tab.title = entry.label;
          tab.setAttribute(
            "aria-label",
            entry.attention > 0 ? `${entry.label}, ${needYou(entry.attention)}` : entry.label,
          );
          listen(tab, index);
        }
        return tab;
      }),
    );
    if (focused !== undefined && stop === focused) tabAt(focused)?.focus();
  };

  /** Tab `index`'s close ✕, for the pointer; the keyboard closes the tab with Delete. */
  const closeButton = (index: number): HTMLElement => {
    const close = document.createElement("button");
    close.type = "button";
    close.className = "top-bar-tab-close";
    close.tabIndex = -1;
    close.title = "Close tab";
    close.setAttribute("aria-hidden", "true");
    close.innerHTML = ICONS.close;
    // Not the tab's own press: no show, drag or focus change.
    close.addEventListener("pointerdown", (event) => {
      event.stopPropagation();
      event.preventDefault();
    });
    close.addEventListener("click", (event) => {
      event.stopPropagation();
      options.onClose(index);
    });
    return close;
  };

  const startRename = (index: number) => {
    if (!entries[index]) return;
    renaming = index;
    render();
  };

  const renameField = (index: number, label: string): HTMLInputElement => {
    const field = document.createElement("input");
    field.className = "top-bar-tab-rename";
    field.value = label;
    field.setAttribute("aria-label", "Tab name");
    let done = false;
    const finish = (name: string | undefined) => {
      if (done) return;
      done = true;
      renaming = undefined;
      render();
      options.onRename(index, name);
    };
    field.addEventListener("keydown", (event) => {
      // The field's keys are its own: no pane or tab shortcut acts on them.
      event.stopPropagation();
      if (event.key === "Enter") finish(field.value);
      else if (event.key === "Escape") finish(undefined);
    });
    field.addEventListener("blur", () => finish(field.value));
    requestAnimationFrame(() => {
      field.focus();
      field.select();
    });
    return field;
  };

  const listen = (tab: HTMLElement, index: number) => {
    tab.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      options.onMenu(index, event);
    });
    tab.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      // Keeps the keyboard in the focused pane.
      event.preventDefault();
      const start = { x: event.clientX, y: event.clientY };
      let dragging = false;
      tab.setPointerCapture(event.pointerId);
      const move = (e: PointerEvent) => {
        if (!dragging && Math.hypot(e.clientX - start.x, e.clientY - start.y) < DRAG_THRESHOLD) return;
        dragging = true;
        tab.toggleAttribute("data-dragging", true);
        const over = entryAt(e.clientX, e.clientY);
        strip.querySelectorAll<HTMLElement>("[data-tab-index]").forEach((other) => {
          other.toggleAttribute("data-drop-target", over !== index && Number(other.dataset.tabIndex) === over);
        });
      };
      const up = (e: PointerEvent) => {
        tab.removeEventListener("pointermove", move);
        tab.removeEventListener("pointerup", up);
        tab.removeEventListener("pointercancel", up);
        if (!dragging) {
          const at = performance.now();
          if (e.type === "pointerup" && lastClick?.index === index && at - lastClick.at < DOUBLE_CLICK_MS) {
            // The first click already showed the tab.
            lastClick = undefined;
            startRename(index);
            return;
          }
          lastClick = { index, at };
          options.onShow(index);
          return;
        }
        lastClick = undefined;
        // The capture keeps the dragged tab under the pointer for hit tests, so look past it.
        tab.style.pointerEvents = "none";
        const to = e.type === "pointerup" ? entryAt(e.clientX, e.clientY) : undefined;
        tab.style.pointerEvents = "";
        render();
        if (to !== undefined && to !== index) options.onReorder(index, to);
      };
      tab.addEventListener("pointermove", move);
      tab.addEventListener("pointerup", up);
      tab.addEventListener("pointercancel", up);
    });
  };

  strip.addEventListener("keydown", (event) => {
    const index = focusedTab();
    // The rename field's keys stay its own, and modified keys are shortcuts.
    if (index === undefined || event.target !== tabAt(index) || event.metaKey || event.ctrlKey || event.altKey) return;
    const target = stripKeyTarget(event.key, index, entries.length);
    if (target !== undefined) focusTab(target);
    else if (event.key === "Enter" || event.key === " ") options.onShow(index);
    else if (event.key === "Delete") options.onClose(index);
    else if (event.key === "Escape") options.onShow(shown);
    else return;
    event.preventDefault();
    event.stopPropagation();
  });

  return {
    update: (next, nextShown) => {
      entries = next;
      shown = nextShown;
      // A rename in progress keeps its field until it ends.
      if (renaming === undefined) render();
    },
    rename: startRename,
  };
}

/** The count of panes that need you, in words. */
function needYou(count: number): string {
  return count === 1 ? "1 pane needs you" : `${count} panes need you`;
}

interface TopBarButton {
  name: string;
  /** The shortcut that does the same: macOS first, then Windows and Linux; none for Heynote. */
  shortcut?: [mac: string, other: string];
  icon: string;
  action: () => void;
}

const SVG_OPEN =
  '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" ' +
  'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';

const ICONS = {
  newPane: `${SVG_OPEN}<path d="M8 3v10M3 8h10"/></svg>`,
  // A tab's outline, its label raised on the left, with a plus inside.
  newTab: `${SVG_OPEN}<path d="M2.5 13.5v-10h5v2h6v8z"/><path d="M8 7.5v4M6 9.5h4"/></svg>`,
  close: '<svg viewBox="0 0 10 10" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.5" ' +
    'stroke-linecap="round" aria-hidden="true"><path d="M2.5 2.5l5 5M7.5 2.5l-5 5"/></svg>',
  // A note page with a folded corner and a plus.
  heynote:
    `${SVG_OPEN}<path d="M9.5 2.5h-6v11h9v-8z"/><path d="M9.5 2.5v3h3"/><path d="M8 7.5v4M6 9.5h4"/></svg>`,
  resetLayout:
    `${SVG_OPEN}<rect x="2.5" y="2.5" width="4.5" height="4.5" rx="0.5"/><rect x="9" y="2.5" width="4.5" ` +
    'height="4.5" rx="0.5"/><rect x="2.5" y="9" width="4.5" height="4.5" rx="0.5"/><rect x="9" y="9" ' +
    'width="4.5" height="4.5" rx="0.5"/></svg>',
  // A keyboard: its outline, a row of keys and the space bar.
  shortcuts:
    `${SVG_OPEN}<rect x="1.5" y="4" width="13" height="8" rx="1.5"/><path d="M4.5 6.75h0M7 6.75h0M9.5 6.75h0M12 ` +
    '6.75h0M5.5 9.5h5"/></svg>',
  settings:
    `${SVG_OPEN}<circle cx="8" cy="8" r="2"/><path d="M8 1.5v1.8M8 12.7v1.8M1.5 8h1.8M12.7 8h1.8M3.4 3.4l1.3 ` +
    '1.3M11.3 11.3l1.3 1.3M3.4 12.6l1.3-1.3M11.3 4.7l1.3-1.3"/><circle cx="8" cy="8" r="4.3"/></svg>',
};

/**
 * Fills `bar`, the window's top bar, with the New pane, New tab, Heynote, Reset layout, Keyboard shortcuts and
 * Settings buttons on its right, led by the count of panes that need you (hidden at zero), which goes to the oldest of them when clicked, and
 * the window's tab strip on its left followed by its minimized panes' badges; each pane closes from its own title row.
 * Each button's popover tooltip names it with the platform's shortcut. In the macOS overlay title bar the bar leaves room for the native window buttons and shows the
 * title, which moves out of the tabs' and badges' way; dragging the bar moves the window.
 */
export function createTopBar(bar: HTMLElement, options: TopBarOptions): TopBar {
  const { platform } = options;
  bar.classList.add("top-bar");
  bar.toggleAttribute("data-overlay", options.overlay);
  bar.setAttribute("data-tauri-drag-region", "");
  bar.replaceChildren();

  let title: HTMLElement | undefined;
  if (options.overlay) {
    title = document.createElement("span");
    title.className = "top-bar-title";
    title.textContent = "tiili";
    title.setAttribute("data-tauri-drag-region", "");
    bar.append(title);
  }

  const strip = document.createElement("div");
  const tabs = tabStrip(strip, options.tabs);
  const badgeBar = document.createElement("div");
  bar.append(strip, badgeBar);

  const buttons: TopBarButton[] = [
    { name: "New pane", shortcut: ["⌘T", "Ctrl+Shift+T"], icon: ICONS.newPane, action: options.onNewPane },
    { name: "New tab", shortcut: ["⇧⌘T", "Ctrl+Alt+Shift+T"], icon: ICONS.newTab, action: options.onNewTab },
    { name: "Heynote", icon: ICONS.heynote, action: options.onHeynote },
    {
      name: "Reset layout",
      shortcut: ["⌃⌘0", "Ctrl+Alt+Shift+0"],
      icon: ICONS.resetLayout,
      action: options.onResetLayout,
    },
    { name: "Keyboard shortcuts", shortcut: ["⌘/", "Ctrl+Shift+/"], icon: ICONS.shortcuts, action: options.onShortcuts },
    { name: "Settings", shortcut: ["⌘,", "Ctrl+,"], icon: ICONS.settings, action: options.onSettings },
  ];

  const group = document.createElement("div");
  group.className = "top-bar-actions";

  // The attention count: a brick and the number of marked panes. Clicking it goes to the oldest, as the shortcut does.
  const count = document.createElement("button");
  const countNumber = document.createElement("span");
  const countTip = document.createElement("span");
  if (options.attentionCount) {
    count.type = "button";
    count.className = "top-bar-button top-bar-attention";
    count.hidden = true;
    // Like the other buttons, it leaves the keyboard in the focused pane.
    count.tabIndex = -1;
    count.addEventListener("mousedown", (event) => event.preventDefault());
    count.addEventListener("click", options.onAttention);
    const brick = document.createElement("span");
    brick.className = "pane-chip-brick";
    brick.setAttribute("aria-hidden", "true");
    countNumber.className = "top-bar-attention-count";
    const tip = document.createElement("span");
    tip.className = "top-bar-tooltip";
    tip.setAttribute("role", "tooltip");
    const keys = document.createElement("kbd");
    keys.textContent = platform === "macos" ? "⌘J" : "Ctrl+Shift+J";
    tip.append(countTip, keys);
    count.append(brick, countNumber, tip);
    group.append(count);
  }

  for (const { name, shortcut, icon, action } of buttons) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "top-bar-button";
    button.setAttribute("aria-label", name);
    // Not a keyboard target: the terminal keeps the keyboard, and clicks leave its focus alone.
    button.tabIndex = -1;
    button.addEventListener("mousedown", (event) => event.preventDefault());
    button.addEventListener("click", action);
    button.innerHTML = icon;
    // A styled popover instead of the native title tooltip: it shows at once on hover and names the shortcut.
    const tip = document.createElement("span");
    tip.className = "top-bar-tooltip";
    tip.setAttribute("role", "tooltip");
    const label = document.createElement("span");
    label.textContent = name;
    tip.append(label);
    if (shortcut) {
      const keys = document.createElement("kbd");
      keys.textContent = platform === "macos" ? shortcut[0] : shortcut[1];
      tip.append(keys);
    }
    button.append(tip);
    group.append(button);
  }
  bar.append(group);
  const badges = createMinimizedBar(badgeBar, { bar, strip, actions: group, title }, options.badges);

  return {
    setAttentionCount: (n) => {
      count.hidden = n <= 0;
      countNumber.textContent = String(n);
      countTip.textContent = `${needYou(n)}: go to ${n === 1 ? "it" : "the oldest"}`;
      count.setAttribute("aria-label", countTip.textContent);
    },
    tabs,
    badges,
  };
}
