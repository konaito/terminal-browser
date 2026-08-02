#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import { openApp, serveActions } from "./app.js";
import { BrowserAdapter } from "./browser.js";
import { parseArgs } from "./cli.js";
import { request } from "./client.js";
import { instancesDir, listSockets, socketPath } from "./registry.js";
import { normalizeUrl } from "./url.js";

const HELP = `Usage: terminal-browser [open] <url> [--headless] [--split right|left|down|up]
       terminal-browser ls
       terminal-browser action [--] <command> [args...]
       terminal-browser --version

Actions: snapshot / click <sel|@ref> / fill <sel> <text> / type / eval <js>
         read / open <url> / info / tab [new|list|close|<n>]

Keys: Ctrl+L url / Ctrl+R reload / Ctrl+T new tab / Ctrl+N next tab / Ctrl+W close tab / Ctrl+C or Ctrl+Q quit
Requires a kitty-graphics-capable terminal (kitty, ghostty, WezTerm, ...).
`;

async function ls(): Promise<void> {
  const socks = listSockets(instancesDir(process.env));
  if (socks.length === 0) {
    console.log("no running instances");
    return;
  }
  for (const sock of socks) {
    try {
      const res = await request(sock, ["info"], 2000);
      const [url, title] = (res.data ?? "").split("\t");
      console.log(`${sock}\n  ${title ?? ""}\n  ${url ?? ""}`);
    } catch {
      fs.rmSync(sock, { force: true }); // 死んだインスタンスの残骸を掃除
    }
  }
}

function newestSocket(socks: string[]): string {
  return socks
    .map((s) => ({ s, t: fs.statSync(s, { throwIfNoEntry: false })?.mtimeMs ?? 0 }))
    .sort((a, b) => b.t - a.t)[0].s;
}

async function action(args: string[]): Promise<void> {
  const explicit = process.env.TERMINAL_BROWSER_SOCKET;
  const socks = explicit ? [explicit] : listSockets(instancesDir(process.env));
  if (socks.length === 0) {
    console.error("no running instance (start one with: terminal-browser open <url>)");
    process.exit(1);
  }
  const res = await request(newestSocket(socks), args);
  if (res.ok) {
    if (res.data) console.log(res.data);
  } else {
    console.error(res.error);
    process.exit(1);
  }
}

async function serveHeadless(rawUrl: string): Promise<void> {
  const browser = await BrowserAdapter.launch(1280, 800);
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
  const browser = await BrowserAdapter.launch(1280, 800);
  // ナビゲート前にscreencastを繋ぐ。後から繋ぐと、描画済みの静的ページでは
  // 再描画が起きずフレームが永遠に届かない
  const png = await new Promise<Buffer>((resolve) => {
    void browser
      .startScreencast((frame) => resolve(frame))
      .then(() => browser.navigate(normalizeUrl(url)));
  });
  fs.writeFileSync(out, png);
  await browser.closeAll();
  console.log(`wrote ${png.length} bytes to ${out}`);
}

async function main(): Promise<void> {
  const cmd = parseArgs(process.argv.slice(2));
  switch (cmd.cmd) {
    case "help":
      console.log(HELP);
      break;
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
        // ペイン分割は本家同様の自前実装ではなくtmuxに委譲する
        if (!process.env.TMUX) {
          console.error("--split needs tmux (or open a split in your terminal and run there)");
          process.exit(1);
        }
        const flag = { right: "-h", left: "-hb", down: "-v", up: "-vb" }[cmd.split];
        spawnSync("tmux", ["split-window", flag, `${process.argv[0]} ${process.argv[1]} open ${cmd.url}`]);
        break;
      }
      if (cmd.headless) await serveHeadless(cmd.url);
      else await openApp(cmd.url);
      break;
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
