#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import { openApp, processIO, serveActions } from "./app.js";
import puppeteer from "puppeteer";
import { BrowserAdapter } from "./browser.js";
import { realChromeDeps, resolveBrowser, type BrowserChoice } from "./chrome.js";
import { parseArgs, type SplitDir } from "./cli.js";
import { checkTerminal } from "./probe.js";
import { planSplit } from "./split.js";
import { request, requestNewestLive } from "./client.js";
import { instancesDir, listSockets, socketPath } from "./registry.js";
import { captureFrame } from "./dump.js";
import { normalizeUrl } from "./url.js";

const HELP = `Usage: terminal-browser [open] <url> [--headless] [--split right|left|down|up]
       terminal-browser ls
       terminal-browser action [--] <command> [args...]
       terminal-browser --dump-frame <out.png> <url>
       terminal-browser --version

Actions: snapshot / click <sel|@ref> / fill <sel> <text> / type / eval <js>
         read / open <url> / info / tab [new|list|close|<n>]

Keys: Ctrl+L url / Ctrl+R reload / Ctrl+T new tab / Ctrl+N next tab / Ctrl+W close tab / Ctrl+C or Ctrl+Q quit
Requires a kitty-graphics-capable terminal (kitty, ghostty, WezTerm, ...).
If the startup check refuses a terminal that can draw, set TERMINAL_BROWSER_FORCE=1.
--split works in Specter and Ghostty 1.4+ on macOS.
The first run downloads Chrome Headless Shell (~97 MB) into puppeteer's cache.
`;

async function ls(): Promise<void> {
  const socks = listSockets(instancesDir(process.env));
  if (socks.length === 0) {
    console.log("no running instances");
    return;
  }
  let alive = 0;
  for (const sock of socks) {
    try {
      const res = await request(sock, ["info"], 2000);
      const [url, title] = (res.data ?? "").split("\t");
      console.log(`${sock}\n  ${title ?? ""}\n  ${url ?? ""}`);
      alive += 1;
    } catch {
      fs.rmSync(sock, { force: true }); // 死んだインスタンスの残骸を掃除
    }
  }
  if (alive === 0) console.log("no running instances");
}

async function action(args: string[]): Promise<void> {
  const explicit = process.env.TERMINAL_BROWSER_SOCKET;
  const socks = explicit ? [] : listSockets(instancesDir(process.env));
  if (!explicit && socks.length === 0) {
    console.error("no running instance (start one with: terminal-browser open <url>)");
    process.exit(1);
  }
  let res;
  try {
    // 明示されたソケットはそのまま使い、消さない
    res = explicit ? await request(explicit, args) : await requestNewestLive(socks, args);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (!explicit && (code === "ECONNREFUSED" || code === "ENOENT" || code === "ENOTSOCK")) {
      console.error("no running instance (start one with: terminal-browser open <url>)");
      process.exit(1);
    }
    throw err;
  }
  if (res.ok) {
    if (res.data) console.log(res.data);
  } else {
    console.error(res.error);
    process.exit(1);
  }
}

/** 起動に使う Chrome を決める。初回は進み具合を stderr に出しながら取得する。 */
function chooseBrowser(): Promise<BrowserChoice> {
  return resolveBrowser(realChromeDeps(puppeteer));
}

async function serveHeadless(rawUrl: string): Promise<void> {
  const browser = await BrowserAdapter.launch(1280, 800, await chooseBrowser());
  await browser.navigate(normalizeUrl(rawUrl));
  const server = await serveActions(browser);
  const sock = socketPath(instancesDir(process.env), process.pid);
  console.log(`headless instance ready\n  socket: ${sock}`);
  const quit = async () => {
    await server.close();
    await browser.closeAll();
    process.exit(0);
  };
  process.on("SIGINT", () => void quit());
  process.on("SIGTERM", () => void quit());
}

async function dumpFrame(out: string, url: string): Promise<void> {
  const browser = await BrowserAdapter.launch(1280, 800, await chooseBrowser());
  try {
    const png = await captureFrame(browser, normalizeUrl(url));
    fs.writeFileSync(out, png);
    console.log(`wrote ${png.length} bytes to ${out}`);
  } finally {
    await browser.closeAll();
  }
}

/** 端末のペインを割って、その中で open を動かす（Specter、Ghostty）。 */
function splitPane(dir: SplitDir, url: string): void {
  const tty = spawnSync("tty", { stdio: ["inherit", "pipe", "ignore"], encoding: "utf8" }).stdout?.trim();
  const plan = planSplit({
    dir,
    url,
    env: process.env,
    execPath: process.execPath,
    script: fs.realpathSync(process.argv[1]),
    cwd: process.cwd(),
    tty: tty && tty.startsWith("/dev/") ? tty : undefined,
  });
  if (plan.kind === "unsupported") throw new Error(plan.message);
  const r = spawnSync("osascript", ["-"], { input: plan.script, encoding: "utf8", timeout: 15000 });
  if (r.status !== 0) {
    const detail = (r.stderr || r.error?.message || "").trim().split("\n").pop();
    throw new Error(
      `could not split the pane (${detail}). If macOS asked to allow automation, allow it in ` +
        "System Settings > Privacy & Security > Automation and run again.",
    );
  }
}

async function main(): Promise<void> {
  const cmd = parseArgs(process.argv.slice(2));
  switch (cmd.cmd) {
    case "help":
      console.log(HELP);
      break;
    case "usage":
      console.error(cmd.message);
      process.exit(2);
    case "version": {
      const require = createRequire(import.meta.url);
      console.log(require("../package.json").version);
      break;
    }
    case "dump-frame":
      await dumpFrame(cmd.out, cmd.url);
      break;
    case "ls":
      await ls();
      break;
    case "action":
      await action(cmd.args);
      break;
    case "open":
      if (cmd.split) {
        splitPane(cmd.split, cmd.url);
        break;
      }
      if (cmd.headless) await serveHeadless(cmd.url);
      else {
        // TTY でなければ、Chrome を取得する前に止める
        if (!process.stdout.isTTY) throw new Error("terminal-browser needs a TTY (try --dump-frame for headless use)");
        // 描けない端末（tmux の中など）で Chrome を取得してから断らないよう、先に確かめる
        await checkTerminal(process.stdin, process.stdout, process.env);
        await openApp(cmd.url, processIO(), await chooseBrowser());
      }
      break;
  }
}

/** --split で開いたペインは、失敗するとすぐ閉じて理由が見えなくなるので、Enter まで待つ。 */
function holdOnError(): Promise<void> {
  if (!process.env.TERMINAL_BROWSER_HOLD_ON_ERROR || !process.stdin.isTTY) return Promise.resolve();
  process.stderr.write("\npress Enter to close this pane\n");
  return new Promise((resolve) => {
    process.stdin.setRawMode?.(false);
    process.stdin.resume();
    process.stdin.once("data", () => resolve());
  });
}

main().catch(async (err) => {
  console.error(err instanceof Error ? err.message : err);
  await holdOnError();
  process.exit(1);
});
