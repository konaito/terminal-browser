import fs from "node:fs";
import net from "node:net";
import type { ActionResult } from "./actions.js";
import { LineDecoder, encodeMessage } from "./ipc.js";

/** インスタンスのソケットにactionリクエストを送り、応答を待つ。 */
export function request(
  sockPath: string,
  args: string[],
  timeoutMs = 15000,
): Promise<ActionResult> {
  return new Promise((resolve, reject) => {
    const conn = net.createConnection(sockPath);
    const decoder = new LineDecoder();
    const timer = setTimeout(() => {
      conn.destroy();
      reject(new Error(`action timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    conn.on("connect", () => {
      conn.write(encodeMessage({ id: 1, args }));
    });
    conn.on("data", (chunk) => {
      for (const msg of decoder.feed(chunk)) {
        const res = msg as { id?: number } & ActionResult;
        if (res.id !== 1) continue;
        clearTimeout(timer);
        conn.end();
        const { id: _id, ...rest } = res;
        resolve(rest);
        return;
      }
    });
    conn.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

/** 接続先が居ないことを示すエラー（ソケットのファイルだけが残っている）。 */
function isDead(err: unknown): boolean {
  const code = (err as NodeJS.ErrnoException)?.code;
  return code === "ECONNREFUSED" || code === "ENOENT" || code === "ENOTSOCK";
}

/**
 * 新しい順にソケットへ送り、最初に答えたインスタンスの結果を返す。
 * 落ちたインスタンスが残したソケットは消して次へ進む。
 */
export async function requestNewestLive(socks: string[], args: string[]): Promise<ActionResult> {
  const ordered = socks
    .map((s) => ({ s, t: fs.statSync(s, { throwIfNoEntry: false })?.mtimeMs ?? 0 }))
    .sort((a, b) => b.t - a.t)
    .map((x) => x.s);
  let last: unknown = new Error("no running instance");
  for (const sock of ordered) {
    try {
      return await request(sock, args);
    } catch (err) {
      last = err;
      if (!isDead(err)) throw err;
      fs.rmSync(sock, { force: true });
    }
  }
  throw last;
}
