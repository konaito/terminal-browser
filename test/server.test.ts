import { afterEach, describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { request } from "../src/client.ts";
import { startServer, type ServerHandle } from "../src/server.ts";

let handle: ServerHandle | null = null;

afterEach(async () => {
  await handle?.close();
  handle = null;
});

function tmpSock(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tb-srv-"));
  return path.join(dir, "t.sock");
}

describe("server/client round trip", () => {
  test("action request reaches the runner and returns its result", async () => {
    const sock = tmpSock();
    handle = await startServer(sock, async (args) => ({
      ok: true,
      data: `ran:${args.join(",")}`,
    }));
    const res = await request(sock, ["click", "@e1"]);
    expect(res).toEqual({ ok: true, data: "ran:click,@e1" });
  });

  test("runner errors travel back to the client", async () => {
    const sock = tmpSock();
    handle = await startServer(sock, async () => ({ ok: false, error: "boom" }));
    const res = await request(sock, ["snapshot"]);
    expect(res).toEqual({ ok: false, error: "boom" });
  });

  test("two sequential requests on separate connections", async () => {
    const sock = tmpSock();
    let n = 0;
    handle = await startServer(sock, async () => ({ ok: true, data: `r${++n}` }));
    expect((await request(sock, ["a"])).data).toBe("r1");
    expect((await request(sock, ["b"])).data).toBe("r2");
  });

  test("closing the server removes the socket file", async () => {
    const sock = tmpSock();
    handle = await startServer(sock, async () => ({ ok: true }));
    expect(fs.existsSync(sock)).toBe(true);
    await handle.close();
    handle = null;
    expect(fs.existsSync(sock)).toBe(false);
  });
});
