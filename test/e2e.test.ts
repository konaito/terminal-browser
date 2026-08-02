import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ActionRunner } from "../src/actions.ts";
import { BrowserAdapter } from "../src/browser.ts";
import { request } from "../src/client.ts";
import { startServer, type ServerHandle } from "../src/server.ts";

const FIXTURE = `<!DOCTYPE html><html><body>
<h1>e2e page</h1>
<p>hello world</p>
<button id="btn" onclick="this.textContent='clicked:' + (++window.n || (window.n=1))">press me</button>
<input id="q" placeholder="query">
</body></html>`;

let browser: BrowserAdapter;
let server: ServerHandle;
let sock: string;
let fixturePath: string;

beforeAll(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tb-e2e-"));
  fixturePath = path.join(dir, "page.html");
  fs.writeFileSync(fixturePath, FIXTURE);
  sock = path.join(dir, "e2e.sock");
  browser = await BrowserAdapter.launch(800, 600);
  const runner = new ActionRunner(browser);
  server = await startServer(sock, (args) => runner.run(args));
}, 60000);

afterAll(async () => {
  await server?.close();
  await browser?.closeAll();
});

describe("end to end over the socket", () => {
  test("open + snapshot sees the page structure", async () => {
    const opened = await request(sock, ["open", fixturePath]);
    expect(opened.ok).toBe(true);
    const snap = await request(sock, ["snapshot"]);
    expect(snap.ok).toBe(true);
    expect(snap.data).toContain('- heading "e2e page" [level=1, ref=e1]');
    expect(snap.data).toContain('- button "press me" [ref=e2]');
    expect(snap.data).toContain('- text "hello world"');
  }, 30000);

  test("click via @ref changes the page", async () => {
    await request(sock, ["snapshot"]);
    const res = await request(sock, ["click", "@e2"]);
    expect(res.ok).toBe(true);
    const snap = await request(sock, ["snapshot"]);
    expect(snap.data).toContain('"clicked:1"');
  }, 30000);

  test("fill types into the input", async () => {
    const res = await request(sock, ["fill", "#q", "kitty"]);
    expect(res.ok).toBe(true);
    const val = await request(sock, ["eval", "document.querySelector('#q').value"]);
    expect(val.data).toBe('"kitty"');
  }, 30000);

  test("read returns visible text", async () => {
    const res = await request(sock, ["read"]);
    expect(res.ok).toBe(true);
    expect(res.data).toContain("hello world");
  }, 30000);

  test("info reports url and title", async () => {
    const res = await request(sock, ["info"]);
    expect(res.ok).toBe(true);
    expect(res.data).toContain("page.html");
  }, 30000);
});

describe("tabs end to end", () => {
  test("tab new / list / select / close", async () => {
    const res = await request(sock, ["tab", "new", fixturePath]);
    expect(res.ok).toBe(true);

    let list = await request(sock, ["tab", "list"]);
    expect(list.data).toContain("* 2");
    expect(list.data!.split("\n").length).toBe(2);

    const sel = await request(sock, ["tab", "1"]);
    expect(sel.ok).toBe(true);
    list = await request(sock, ["tab", "list"]);
    expect(list.data).toContain("* 1");

    const closed = await request(sock, ["tab", "close", "2"]);
    expect(closed.ok).toBe(true);
    list = await request(sock, ["tab", "list"]);
    expect(list.data!.split("\n").length).toBe(1);
  }, 30000);

  test("closing the last tab is refused", async () => {
    const res = await request(sock, ["tab", "close"]);
    expect(res.ok).toBe(false);
    expect(res.error).toContain("last tab");
  }, 30000);
});
