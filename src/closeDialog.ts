import type { CloseWording } from "./closeGuard";

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children);
  return el;
}

/** The answer to the close dialog: whether to close, and whether "Don't ask again" was ticked when closing. */
export interface CloseAnswer {
  close: boolean;
  neverAsk: boolean;
}

/** Whether a close dialog is showing: a second close while it does is not asked about, and does not close. */
let showing = false;

/**
 * Asks whether to close, in `wording`'s words: what still runs, what closing ends, Cancel (focused, and what Escape
 * does) and the Close button, with a "Don't ask again" box beside them. While one is showing, another close resolves
 * at once without closing.
 */
export function confirmClose(wording: CloseWording): Promise<CloseAnswer> {
  if (showing) return Promise.resolve({ close: false, neverAsk: false });
  showing = true;
  return new Promise((resolve) => {
    const title = element("h2", { id: "close-dialog-title" }, wording.title);
    const lines = wording.lines.map((line) => element("p", { className: "link-dialog-scheme" }, line));
    const neverAsk = element("input", { type: "checkbox", name: "closeNeverAsk" });
    const never = element("label", { className: "settings-check close-dialog-never" }, neverAsk,
      element("span", {}, "Don't ask again"));
    const cancel = element("button", { type: "button" }, "Cancel");
    const close = element("button", { type: "button", className: "settings-save" }, wording.button);
    const dialog = element(
      "dialog",
      { className: "settings link-dialog close-dialog" },
      element(
        "form",
        { method: "dialog" },
        element("header", { className: "settings-header" }, title),
        ...lines,
        element("footer", { className: "settings-footer" }, never,
          element("div", { className: "settings-actions" }, cancel, close)),
      ),
    );
    dialog.setAttribute("aria-labelledby", title.id);

    let chosen = false;
    dialog.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      dialog.close();
    });
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      dialog.close();
    });
    dialog.addEventListener("close", () => {
      dialog.remove();
      showing = false;
      resolve({ close: chosen, neverAsk: chosen && neverAsk.checked });
    });
    cancel.addEventListener("click", () => dialog.close());
    close.addEventListener("click", () => {
      chosen = true;
      dialog.close();
    });
    document.body.append(dialog);
    dialog.showModal();
    cancel.focus();
  });
}
