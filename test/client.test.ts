import { describe, expect, test } from "bun:test";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { requestNewestLive } from "../src/client.ts";
import { startServer } from "../src/server.ts";

describe("requestNewestLive", () => {
  test("skips a dead socket that is newer than the live one and removes it", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tb-client-"));
    const live = path.join(dir, "1.sock");
    const dead = path.join(dir, "2.sock");
    const server = await startServer(live, async () => ({ ok: true, data: "alive" }));
    // 死んだソケット: bind して閉じただけのファイル。live より新しい
    await new Promise<void>((r) => {
      const s = net.createServer().listen(dead, () => s.close(() => r()));
    });
    if (!fs.existsSync(dead)) fs.writeFileSync(dead, "");
    const later = new Date(Date.now() + 5000);
    fs.utimesSync(dead, later, later);
    try {
      const res = await requestNewestLive([live, dead], ["info"]);
      expect(res).toEqual({ ok: true, data: "alive" });
      expect(fs.existsSync(dead)).toBe(false);
    } finally {
      await server.close();
    }
  });

  test("throws the last error when no socket answers", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tb-client-"));
    const dead = path.join(dir, "3.sock");
    fs.writeFileSync(dead, "");
    await expect(requestNewestLive([dead], ["info"])).rejects.toThrow();
  });
});
