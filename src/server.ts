import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import type { ActionResult } from "./actions.js";
import { LineDecoder, encodeMessage } from "./ipc.js";

export type ActionHandler = (args: string[]) => Promise<ActionResult>;

export interface ServerHandle {
  close(): Promise<void>;
}

interface IpcRequest {
  id: number;
  args: string[];
}

/** unixソケットでactionリクエストを受け付けるIPCサーバ。 */
export async function startServer(
  sockPath: string,
  handler: ActionHandler,
): Promise<ServerHandle> {
  fs.mkdirSync(path.dirname(sockPath), { recursive: true });
  fs.rmSync(sockPath, { force: true });

  const server = net.createServer((conn) => {
    const decoder = new LineDecoder();
    conn.on("data", (chunk) => {
      for (const msg of decoder.feed(chunk)) {
        const req = msg as Partial<IpcRequest>;
        if (typeof req.id !== "number" || !Array.isArray(req.args)) continue;
        void handler(req.args).then((result) => {
          conn.write(encodeMessage({ id: req.id, ...result }));
        });
      }
    });
    conn.on("error", () => {});
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(sockPath, resolve);
  });

  return {
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => {
          fs.rmSync(sockPath, { force: true });
          resolve();
        });
      }),
  };
}
