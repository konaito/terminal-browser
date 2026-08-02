export function encodeMessage(obj: unknown): string {
  return JSON.stringify(obj) + "\n";
}

/** 改行区切りJSONストリームのインクリメンタルデコーダ。 */
export class LineDecoder {
  private buf = "";

  feed(chunk: Buffer): unknown[] {
    this.buf += chunk.toString("utf8");
    const out: unknown[] = [];
    let nl: number;
    while ((nl = this.buf.indexOf("\n")) >= 0) {
      const line = this.buf.slice(0, nl);
      this.buf = this.buf.slice(nl + 1);
      if (!line.trim()) continue;
      try {
        out.push(JSON.parse(line));
      } catch {
        // 壊れた行は読み飛ばす
      }
    }
    return out;
  }
}
