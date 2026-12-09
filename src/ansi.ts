export type TermEvent =
  | {
      type: "mouse";
      action: "press" | "release" | "move";
      button: "left" | "middle" | "right" | "none";
      col: number;
      row: number;
    }
  | { type: "wheel"; dir: "up" | "down"; col: number; row: number }
  | { type: "key"; key: string; ctrl?: boolean }
  | { type: "text"; text: string }
  | { type: "pixelSize"; width: number; height: number }
  | { type: "kittyGraphics"; ok: boolean }
  | { type: "modeReport"; mode: number; value: number }
  | { type: "deviceAttributes" };

const ESC = 0x1b;
const BUTTONS = ["left", "middle", "right", "none"] as const;
const ARROWS: Record<string, string> = {
  A: "ArrowUp",
  B: "ArrowDown",
  C: "ArrowRight",
  D: "ArrowLeft",
};

function utf8Length(lead: number): number {
  if (lead < 0x80) return 1;
  if ((lead & 0xe0) === 0xc0) return 2;
  if ((lead & 0xf0) === 0xe0) return 3;
  if ((lead & 0xf8) === 0xf0) return 4;
  return 1;
}

/** raw modeのstdinバイト列をインクリメンタルにパースして端末イベントに変換する。 */
export class AnsiParser {
  private buf: Buffer = Buffer.alloc(0);

  feed(chunk: Buffer): TermEvent[] {
    this.buf = Buffer.concat([this.buf, chunk]);
    const events: TermEvent[] = [];
    let i = 0;
    while (i < this.buf.length) {
      const b = this.buf[i];
      if (b === ESC) {
        if (i + 1 >= this.buf.length) break; // 続きを待つ（loneEscはflushで確定）
        if (this.buf[i + 1] === 0x5b /* [ */) {
          const end = this.findCsiEnd(i + 2);
          if (end < 0) break; // シーケンス未完
          const ev = this.parseCsi(this.buf.subarray(i + 2, end + 1));
          if (ev) events.push(ev);
          i = end + 1;
          continue;
        }
        if (this.buf[i + 1] === 0x5f /* _ */) {
          // APC（kitty graphics の応答 ESC _ G ... ESC \）
          const end = this.findSt(i + 2);
          if (end < 0) break; // 応答未完
          const ev = this.parseApc(this.buf.subarray(i + 2, end).toString("binary"));
          if (ev) events.push(ev);
          i = end + 2;
          continue;
        }
        events.push({ type: "key", key: "Escape" });
        i += 1;
        continue;
      }
      if (b === 0x0d || b === 0x0a) {
        events.push({ type: "key", key: "Enter" });
        i += 1;
        continue;
      }
      if (b === 0x09) {
        events.push({ type: "key", key: "Tab" });
        i += 1;
        continue;
      }
      if (b === 0x7f) {
        events.push({ type: "key", key: "Backspace" });
        i += 1;
        continue;
      }
      if (b < 0x20) {
        events.push({
          type: "key",
          key: String.fromCharCode(b + 0x60),
          ctrl: true,
        });
        i += 1;
        continue;
      }
      const len = utf8Length(b);
      if (i + len > this.buf.length) break; // マルチバイト未完
      events.push({ type: "text", text: this.buf.subarray(i, i + len).toString("utf8") });
      i += len;
    }
    this.buf = this.buf.subarray(i);
    return events;
  }

  /** 保留中の入力を確定する（lone ESCをEscapeキーとして解決）。 */
  flush(): TermEvent[] {
    if (this.buf.length === 1 && this.buf[0] === ESC) {
      this.buf = Buffer.alloc(0);
      return [{ type: "key", key: "Escape" }];
    }
    return [];
  }

  /** ST（ESC \\）の位置を返す。未完なら-1。 */
  private findSt(from: number): number {
    for (let j = from; j + 1 < this.buf.length; j++) {
      if (this.buf[j] === ESC && this.buf[j + 1] === 0x5c) return j;
    }
    return -1;
  }

  private parseApc(body: string): TermEvent | null {
    if (!body.startsWith("G")) return null;
    const msg = body.slice(body.indexOf(";") + 1);
    return { type: "kittyGraphics", ok: msg === "OK" };
  }

  /** CSIの終端バイト(0x40-0x7e)の位置を返す。未完なら-1。 */
  private findCsiEnd(from: number): number {
    for (let j = from; j < this.buf.length; j++) {
      const c = this.buf[j];
      if (c >= 0x40 && c <= 0x7e) return j;
    }
    return -1;
  }

  private parseCsi(body: Buffer): TermEvent | null {
    const s = body.toString("binary");
    const final = s[s.length - 1];
    const inner = s.slice(0, -1);

    if (inner.startsWith("<") && (final === "M" || final === "m")) {
      const [b, col, row] = inner.slice(1).split(";").map(Number);
      if (b & 64) {
        return { type: "wheel", dir: b & 1 ? "down" : "up", col, row };
      }
      if (b & 32) {
        return { type: "mouse", action: "move", button: BUTTONS[b & 3], col, row };
      }
      return {
        type: "mouse",
        action: final === "M" ? "press" : "release",
        button: BUTTONS[b & 3],
        col,
        row,
      };
    }
    if (final === "t") {
      const parts = inner.split(";").map(Number);
      if (parts[0] === 4) {
        return { type: "pixelSize", width: parts[2], height: parts[1] };
      }
      return null;
    }
    if (final === "y" && inner.startsWith("?") && inner.endsWith("$")) {
      const [mode, value] = inner.slice(1, -1).split(";").map(Number);
      return { type: "modeReport", mode, value };
    }
    if (final === "c" && inner.startsWith("?")) {
      return { type: "deviceAttributes" };
    }
    if (final in ARROWS && inner === "") {
      return { type: "key", key: ARROWS[final] };
    }
    return null;
  }
}
