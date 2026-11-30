/** The part of an xterm.js buffer line {@link paneText} reads. */
export interface TextLine {
  /** Whether the line continues the one above it, which the terminal wrapped at its width. */
  readonly isWrapped: boolean;
  translateToString(trimRight?: boolean): string;
}

/** The part of an xterm.js buffer {@link paneText} reads. */
export interface TextBuffer {
  /** Lines in the buffer, scrollback and screen. */
  readonly length: number;
  /** The buffer line the screen's top row is on. */
  readonly baseY: number;
  getLine(y: number): TextLine | undefined;
}

/**
 * A pane's text for `tiili read`, as plain lines without colours or escape codes: the screen (its `rows` rows from
 * `baseY`), or with `lines` the last `lines` lines of scrollback and screen. Lines the terminal wrapped at its width
 * are joined back into one, and empty lines at the bottom of the screen are left out.
 */
export function paneText(buffer: TextBuffer, rows: number, lines?: number): string {
  const end = Math.min(buffer.length, buffer.baseY + rows);
  const start = lines === undefined ? buffer.baseY : 0;
  const joined: string[] = [];
  for (let y = start; y < end; y++) {
    const line = buffer.getLine(y);
    if (!line) continue;
    // A wrapped row keeps its trailing spaces: they are part of the line it continues.
    const next = buffer.getLine(y + 1);
    const text = line.translateToString(!(y + 1 < end && next?.isWrapped));
    if (line.isWrapped && joined.length > 0) joined[joined.length - 1] += text;
    else joined.push(text);
  }
  while (joined.length > 0 && joined[joined.length - 1] === "") joined.pop();
  const kept = lines === undefined ? joined : joined.slice(-lines);
  return kept.length === 0 ? "" : kept.join("\n") + "\n";
}
