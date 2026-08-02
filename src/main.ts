#!/usr/bin/env node
import fs from "node:fs";
import { createRequire } from "node:module";
import { ActionRunner } from "./actions.js";
import { AnsiParser } from "./ansi.js";
import { BrowserAdapter } from "./browser.js";
import { parseArgs } from "./cli.js";
import { request } from "./client.js";
import type { TermSize } from "./coords.js";
import { instancesDir, listSockets, socketPath } from "./registry.js";
import { startServer, type ServerHandle } from "./server.js";
import { Session, type Command } from "./session.js";
import { Term } from "./term.js";
import { normalizeUrl } from "./url.js";

const HELP = `Usage: terminal-browser [open] <url> [--headless]
       terminal-browser ls
       terminal-browser action [--] <command> [args...]
       terminal-browser --version

Actions: snapshot / click <sel|@ref> / fill <sel> <text> / type / eval <js>
         read / open <url> / info

Keys: Ctrl+L url bar / Ctrl+R reload / Ctrl+Q quit
Requires a kitty-graphics-capable terminal (kitty, ghostty, WezTerm, ...).
`;

async function serveActions(browser: BrowserAdapter): Promise<ServerHandle> {
  const runner = new ActionRunner(browser.page);
  const sock = socketPath(instancesDir(process.env), process.pid);
  return startServer(sock, (args) => runner.run(args));
}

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

async function action(args: string[]): Promise<void> {
  const explicit = process.env.TERMINAL_BROWSER_SOCKET;
  const socks = explicit ? [explicit] : listSockets(instancesDir(process.env));
  if (socks.length === 0) {
    console.error("no running instance (start one with: terminal-browser open <url>)");
    process.exit(1);
  }
  const newest = socks
    .map((s) => ({ s, t: fs.statSync(s, { throwIfNoEntry: false })?.mtimeMs ?? 0 }))
    .sort((a, b) => b.t - a.t)[0].s;
  const res = await request(newest, args);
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
    await browser.close();
    process.exit(0);
  };
  process.on("SIGINT", () => void quit());
  process.on("SIGTERM", () => void quit());
}

async function dumpFrame(out: string, url: string): Promise<void> {
  const browser = await BrowserAdapter.launch(1280, 800);
  await browser.navigate(normalizeUrl(url));
  const png = await new Promise<Buffer>((resolve) => {
    void browser.startScreencast((frame) => resolve(frame));
  });
  fs.writeFileSync(out, png);
  await browser.close();
  console.log(`wrote ${png.length} bytes to ${out}`);
}

async function waitPixelSize(parser: AnsiParser, term: Term): Promise<{ width: number; height: number }> {
  term.queryPixelSize();
  return new Promise((resolve) => {
    const fallback = setTimeout(() => {
      const { cols, rows } = term.cells();
      resolve({ width: cols * 10, height: rows * 20 });
    }, 500);
    const onData = (chunk: Buffer) => {
      for (const ev of parser.feed(chunk)) {
        if (ev.type === "pixelSize") {
          clearTimeout(fallback);
          process.stdin.off("data", onData);
          resolve({ width: ev.width, height: ev.height });
          return;
        }
      }
    };
    process.stdin.on("data", onData);
  });
}

async function open(rawUrl: string): Promise<void> {
  if (!process.stdout.isTTY) {
    console.error("terminal-browser needs a TTY (try --dump-frame for headless use)");
    process.exit(1);
  }
  const term = new Term();
  const parser = new AnsiParser();
  term.enter();

  const px = await waitPixelSize(parser, term);
  const { cols, rows } = term.cells();
  const size: TermSize = { cols, rows, pxWidth: px.width, pxHeight: px.height };

  const url = normalizeUrl(rawUrl);
  const session = new Session({ url, size });
  const content = session.contentSize();
  const browser = await BrowserAdapter.launch(content.width, content.height);
  const server = await serveActions(browser);

  let quitting = false;
  const quit = async () => {
    if (quitting) return;
    quitting = true;
    term.restore();
    await server.close();
    await browser.close();
    process.exit(0);
  };

  const run = (cmds: Command[]) => {
    for (const cmd of cmds) {
      switch (cmd.type) {
        case "write":
          term.write(cmd.data);
          break;
        case "cdp":
          void browser.send(cmd.method, cmd.params);
          break;
        case "navigate":
          void browser.navigate(cmd.url);
          break;
        case "reload":
          void browser.reload();
          break;
        case "setViewport":
          void browser.setViewport(cmd.width, cmd.height);
          break;
        case "quit":
          void quit();
          break;
      }
    }
  };

  process.stdin.on("data", (chunk: Buffer) => {
    for (const ev of parser.feed(chunk)) run(session.handleTerm(ev));
  });

  process.stdout.on("resize", () => {
    const { cols, rows } = term.cells();
    term.queryPixelSize();
    // pixelSizeイベントはstdinハンドラに届かないため、セル比で近似更新
    run(
      session.handleResize({
        cols,
        rows,
        pxWidth: (px.width / size.cols) * cols,
        pxHeight: (px.height / size.rows) * rows,
      }),
    );
  });

  browser.onStateChange((u, loading) => run(session.handleUrlChange(u, loading)));
  run(session.handleUrlChange(url, true));
  await browser.startScreencast((png) => run(session.handleFrame(png)));
  await browser.navigate(url);
  run(session.handleUrlChange(browser.page.url(), false));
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
      if (cmd.headless) await serveHeadless(cmd.url);
      else await open(cmd.url);
      break;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
