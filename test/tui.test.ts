import { afterAll, describe, expect, test } from "bun:test";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { openApp, type AppIO } from "../src/app.ts";
import { request } from "../src/client.ts";
import { socketPath } from "../src/registry.ts";

const FIXTURE = `<!DOCTYPE html><html><body style="margin:0">
<button style="width:100vw;height:100vh;font-size:40px"
        onclick="document.title='CLICKED'">hit me</button>
</body></html>`;

class FakeInput extends EventEmitter {
  isTTY = true;
  raw = false;
  setRawMode(v: boolean) {
    this.raw = v;
    return this;
  }
  resume() {}
  pause() {}
  off(ev: string, fn: (...a: never[]) => void) {
    return super.off(ev, fn) as this;
  }
}

class FakeOutput extends EventEmitter {
  isTTY = true;
  columns = 80;
  rows = 24;
  data = "";
  write(chunk: string): boolean {
    this.data += chunk;
    return true;
  }
}

function lastPngFrame(data: string): Buffer | null {
  const re = /\x1b_Ga=T[^;]*;([^\x1b]*)\x1b\\((?:\x1b_Gm=[01];[^\x1b]*\x1b\\)*)/g;
  let match: RegExpExecArray | null;
  let last: string | null = null;
  while ((match = re.exec(data)) !== null) {
    const continuations = [...match[2].matchAll(/\x1b_Gm=[01];([^\x1b]*)\x1b\\/g)]
      .map((m) => m[1])
      .join("");
    last = match[1] + continuations;
  }
  return last ? Buffer.from(last, "base64") : null;
}

async function until(cond: () => boolean, ms: number, what: string): Promise<void> {
  const start = Date.now();
  while (!cond()) {
    if (Date.now() - start > ms) throw new Error(`timeout waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 50));
  }
}

const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), "tb-tui-"));
process.env.TERMINAL_BROWSER_STATE_DIR = stateDir;

const input = new FakeInput();
const output = new FakeOutput();
let exited = false;
const io: AppIO = {
  input: input as unknown as AppIO["input"],
  output: output as unknown as AppIO["output"],
  exit: () => {
    exited = true;
  },
};

let appDone: Promise<void>;

afterAll(() => {
  delete process.env.TERMINAL_BROWSER_STATE_DIR;
});

describe("TUI pipeline with injected streams", () => {
  test("boots: enters alt screen, enables mouse, queries pixel size", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tb-fix-"));
    const fixture = path.join(dir, "page.html");
    fs.writeFileSync(fixture, FIXTURE);

    appDone = openApp(fixture, io);
    await until(() => output.data.includes("\x1b[14t"), 5000, "pixel size query");
    expect(output.data).toContain("\x1b[?1049h"); // alt screen
    expect(output.data).toContain("\x1b[?1006h"); // SGR mouse
    expect(input.raw).toBe(true);
    // 端末がピクセルサイズを応答（800x480）
    input.emit("data", Buffer.from("\x1b[4;480;800t"));
  }, 30000);

  test("renders real png frames of the page", async () => {
    await until(() => lastPngFrame(output.data) !== null, 20000, "first frame");
    const png = lastPngFrame(output.data)!;
    expect(png.subarray(0, 4)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47])); // PNG magic
    expect(output.data).toContain("\x1b[3;1H"); // コンテンツはchrome2行の下
  }, 30000);

  test("chrome ui is rendered as pixels above the content", async () => {
    // chrome UIはid=3/4のkitty画像として上部に描かれる
    await until(
      () => /\x1b_Ga=T,f=100,i=[34],/.test(output.data),
      15000,
      "chrome frame",
    );
    const m = output.data.match(/\x1b_Ga=T,f=100,i=[34],q=2,C=1,m=[01];([A-Za-z0-9+/=]+)/);
    expect(m).not.toBeNull();
    const png = Buffer.from(m![1], "base64");
    expect(png.subarray(0, 4)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  }, 30000);

  test("terminal mouse click reaches the page", async () => {
    const sock = fs.readdirSync(path.join(stateDir, "instances"))[0];
    const sockFull = path.join(stateDir, "instances", sock);
    // コンテンツ領域の中央あたりをクリック
    input.emit("data", Buffer.from("\x1b[<0;40;12M"));
    input.emit("data", Buffer.from("\x1b[<0;40;12m"));
    let title = "";
    const deadline = Date.now() + 15000;
    while (!title.includes("CLICKED") && Date.now() < deadline) {
      const res = await request(sockFull, ["eval", "document.title"]).catch(() => null);
      title = res?.data ?? "";
      if (!title.includes("CLICKED")) await new Promise((r) => setTimeout(r, 200));
    }
    expect(title).toContain("CLICKED");
  }, 30000);

  test("ctrl+q quits and restores the terminal", async () => {
    input.emit("data", Buffer.from("\x11"));
    await appDone;
    expect(exited).toBe(true);
    expect(output.data).toContain("\x1b[?1049l"); // alt screen解除
    expect(output.data).toContain("\x1b[?1003l"); // マウスモード解除
    expect(input.raw).toBe(false);
  }, 30000);
});
