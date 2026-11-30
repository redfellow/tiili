import type { MenuItem } from "./backend";
import { currentPlatform, type Platform } from "./keymap";
import { chordText } from "./shortcutSheet";

let closeOpen: (() => void) | undefined;

/**
 * A line of the HTML menu: an item (`sub` when it is a submenu's), a submenu's label heading its items, or a separator.
 */
export type MenuRow =
  | { kind: "item"; label: string; hint?: string; action: () => void; sub: boolean }
  | { kind: "heading"; label: string }
  | { kind: "separator" };

/**
 * `items` as the HTML menu's lines, each item with its shortcut as `platform` writes it: a submenu shows as its label
 * heading its items, set off by separators, and a nested submenu's label follows its parent's after ▸. No separator
 * starts or ends the menu or follows another.
 */
export function menuRows(items: MenuItem[], platform: Platform): MenuRow[] {
  const rows: MenuRow[] = [];
  const add = (list: MenuItem[], prefix: string) => {
    for (const item of list) {
      if ("separator" in item) {
        rows.push({ kind: "separator" });
      } else if ("items" in item) {
        if (!prefix) rows.push({ kind: "separator" });
        rows.push({ kind: "heading", label: prefix + item.label });
        add(item.items, `${prefix}${item.label} ▸ `);
        if (!prefix) rows.push({ kind: "separator" });
      } else {
        const hint = item.accelerator ? chordText(item.accelerator, platform) : undefined;
        rows.push({ kind: "item", label: item.label, action: item.action, sub: prefix !== "", ...(hint ? { hint } : {}) });
      }
    }
  };
  add(items, "");
  const clean: MenuRow[] = [];
  for (const row of rows) {
    if (row.kind === "separator" && (clean.length === 0 || clean[clean.length - 1]?.kind === "separator")) continue;
    clean.push(row);
  }
  while (clean[clean.length - 1]?.kind === "separator") clean.pop();
  return clean;
}

/**
 * The item a menu key moves to among `count` items from `current` (-1 for none): Down and Up step and wrap, Home and
 * End go to the first and last. Null for any other key, or when there are no items.
 */
export function menuKeyIndex(key: string, current: number, count: number): number | null {
  if (count === 0) return null;
  if (key === "ArrowDown") return current < 0 ? 0 : (current + 1) % count;
  if (key === "ArrowUp") return current < 0 ? count - 1 : (current - 1 + count) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}

/**
 * Shows an HTML right-click menu of `items` at (`x`, `y`), kept inside the window, with its first item focused. Up,
 * Down, Home and End move between the items, Enter or Space chooses one, and Escape closes the menu and gives the
 * keyboard back to where it was, as choosing an item does before carrying it out. A click outside it, or another menu
 * opening, closes it too. Submenus show as their label with their items under it.
 */
export function showContextMenu(items: MenuItem[], x: number, y: number, platform: Platform = currentPlatform()): void {
  closeOpen?.();

  const menu = document.createElement("div");
  menu.className = "context-menu";
  menu.setAttribute("role", "menu");
  const before = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
  const buttons: HTMLButtonElement[] = [];

  const close = (refocus: boolean) => {
    menu.remove();
    document.removeEventListener("mousedown", onOutside, true);
    document.removeEventListener("keydown", onKey, true);
    if (closeOpen === dismiss) closeOpen = undefined;
    if (refocus) before?.focus();
  };
  const dismiss = () => close(false);
  const onOutside = (event: MouseEvent) => {
    if (!menu.contains(event.target as Node)) close(false);
  };
  const onKey = (event: KeyboardEvent) => {
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = menuKeyIndex(event.key, at, buttons.length);
    // Tab does nothing: the menu keeps the keyboard until it closes.
    if (event.key !== "Escape" && event.key !== "Tab" && next === null) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === "Escape") close(true);
    else if (next !== null) buttons[next]?.focus();
  };

  for (const row of menuRows(items, platform)) {
    if (row.kind === "separator") {
      const line = document.createElement("div");
      line.className = "context-menu-separator";
      line.setAttribute("role", "separator");
      menu.append(line);
      continue;
    }
    if (row.kind === "heading") {
      const heading = document.createElement("div");
      heading.className = "context-menu-heading";
      heading.textContent = row.label;
      menu.append(heading);
      continue;
    }
    const button = document.createElement("button");
    button.type = "button";
    button.className = "context-menu-item";
    button.setAttribute("role", "menuitem");
    button.tabIndex = -1;
    button.toggleAttribute("data-sub", row.sub);
    const label = document.createElement("span");
    label.textContent = row.label;
    button.append(label);
    if (row.hint) {
      const hint = document.createElement("span");
      hint.className = "context-menu-hint";
      hint.textContent = row.hint;
      button.append(hint);
    }
    // mousedown leaves the focus alone; the pointer moves it between items, so one item is lit at a time.
    button.addEventListener("mousedown", (event) => event.preventDefault());
    button.addEventListener("mousemove", () => {
      if (document.activeElement !== button) button.focus();
    });
    // Enter and Space reach the focused button as a click.
    button.addEventListener("click", () => {
      close(true);
      row.action();
    });
    buttons.push(button);
    menu.append(button);
  }

  document.body.append(menu);
  const { width, height } = menu.getBoundingClientRect();
  menu.style.left = `${Math.max(0, Math.min(x, window.innerWidth - width))}px`;
  menu.style.top = `${Math.max(0, Math.min(y, window.innerHeight - height))}px`;

  document.addEventListener("mousedown", onOutside, true);
  document.addEventListener("keydown", onKey, true);
  closeOpen = dismiss;
  // After the right-click's own handlers, which may focus the terminal under the pointer.
  setTimeout(() => {
    if (menu.isConnected && !menu.contains(document.activeElement)) buttons[0]?.focus();
  });
}
