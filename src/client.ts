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
