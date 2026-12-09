import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { BrowserAdapter } from "../src/browser.ts";
import { captureFrame } from "../src/dump.ts";

let browser: BrowserAdapter;
let dir: string;
// 応答を遅らせる HTTP サーバー。example.com のように、描画までに時間がかかるページを再現する
const slow = Bun.serve({
  port: 0,
  async fetch() {
    await Bun.sleep(400);
    return new Response(`<body style="margin:0;background:rgb(200,0,0)"></body>`, {
      headers: { "content-type": "text/html" },
    });
  },
});

/** PNG のある1点の色を Chromium 自身に読ませる（PNG の復号器を足さない）。 */
async function pixelAt(png: Buffer, x: number, y: number): Promise<number[]> {
  const page = browser.page;
  return page.evaluate(
    async (b64, px, py) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const c = document.createElement("canvas");
      c.width = img.width;
      c.height = img.height;
      const ctx = c.getContext("2d")!;
      ctx.drawImage(img, 0, 0);
      return Array.from(ctx.getImageData(px, py, 1, 1).data);
    },
    png.toString("base64"),
    x,
    y,
  );
}

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "tb-dump-"));
  fs.writeFileSync(path.join(dir, "red.html"), `<body style="margin:0;background:rgb(200,0,0)"></body>`);
}, 60000);

afterAll(async () => {
  slow.stop(true);
  await browser?.closeAll();
});

describe("captureFrame (--dump-frame)", () => {
  test("captures the page after it has painted, not the blank first frame", async () => {
    const target = await BrowserAdapter.launch(400, 300);
    try {
      const png = await captureFrame(target, `http://127.0.0.1:${slow.port}/`);
      browser = await BrowserAdapter.launch(100, 100);
      expect(await pixelAt(png, 200, 150)).toEqual([200, 0, 0, 255]);
    } finally {
      await target.closeAll();
    }
  }, 60000);

  test("fails with the network error for an unreachable host", async () => {
    const target = await BrowserAdapter.launch(400, 300);
    try {
      const err = await captureFrame(target, "https://nonexistent.invalid/").catch((e: Error) => e);
      expect(err).toBeInstanceOf(Error);
      expect((err as Error).message).toContain("ERR_NAME_NOT_RESOLVED");
    } finally {
      await target.closeAll();
    }
  }, 60000);
});

describe("BrowserAdapter.navigate", () => {
  test("returns the network error instead of leaving a silent blank page", async () => {
    const b = await BrowserAdapter.launch(400, 300);
    try {
      expect(await b.navigate("https://nonexistent.invalid/")).toContain("ERR_NAME_NOT_RESOLVED");
      expect(await b.navigate(`file://${path.join(dir, "red.html")}`)).toBeNull();
    } finally {
      await b.closeAll();
    }
  }, 60000);
});

describe("BrowserAdapter.showError", () => {
  test("draws the failed url and the network error in the page", async () => {
    const b = await BrowserAdapter.launch(400, 300);
    try {
      const err = await b.navigate("https://nonexistent.invalid/");
      await b.showError("https://nonexistent.invalid/", err!);
      const text = await b.page.evaluate(() => document.body.innerText);
      expect(text).toContain("nonexistent.invalid");
      expect(text).toContain("ERR_NAME_NOT_RESOLVED");
      expect(await b.page.evaluate(() => document.querySelector("[data-tb-error]") !== null)).toBe(true);
    } finally {
      await b.closeAll();
    }
  }, 60000);
});

describe("BrowserAdapter.showError twice in a row", () => {
  test("a second unreachable url also gets the error page", async () => {
    const b = await BrowserAdapter.launch(400, 300);
    try {
      for (const u of ["https://nonexistent.invalid/", "https://nonexistent2.invalid/"]) {
        const err = await b.navigate(u);
        await b.showError(u, err!);
        const text = await b.page.evaluate(() => document.body?.innerText ?? "");
        expect(text).toContain(new URL(u).hostname);
      }
    } finally {
      await b.closeAll();
    }
  }, 60000);
});
