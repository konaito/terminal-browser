#!/usr/bin/env bun
// Specter（Ghostty の改名版）のペインを AppleScript で操作する検証用の helper。
// どの命令もペインを id で指定する。focus / activate window は使わない（人の画面の前面を奪わない）。
//
//   bun pane.ts self                          自分（この helper を呼んだ端末）のペイン id
//   bun pane.ts split <anchorId> <dir> <cmd>  anchor を割って cmd を動かす。"id<TAB>tty" を出す
//   bun pane.ts key <id> <key> [mods]         キーを1回押す（mods は control,shift など）
//   bun pane.ts text <id> <text>              貼り付けとして文字を送る
//   bun pane.ts click <id> <x> <y>            ペイン内の座標（point）で左クリック
//   bun pane.ts move <id> <x> <y>             マウスを動かす
//   bun pane.ts scroll <id> <x> <y> <dy>      (x,y) でホイール。dy<0 で下へ
//   bun pane.ts close <id>                    ペインを閉じる
//   bun pane.ts exists <id>                   ペインが残っていれば "yes"
//   bun pane.ts focused <id>                  そのペインのタブでフォーカスのあるペイン id
//   bun pane.ts shot <id> <out.png>           そのペインの窓だけを撮る（screencapture -l）
import { spawnSync } from "node:child_process";

const BUNDLE = process.env.__CFBundleIdentifier?.startsWith("jp.fybe.specter")
  ? process.env.__CFBundleIdentifier
  : "jp.fybe.specter";

const q = (s: string) => '"' + s.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"';
const term = (id: string) => `(first terminal whose id is ${q(id)})`;

function osa(script: string): string {
  const r = spawnSync("/usr/bin/osascript", ["-"], { input: script, encoding: "utf8", timeout: 15000 });
  if (r.status !== 0) throw new Error(`osascript failed: ${r.stderr || r.stdout}`);
  return r.stdout.trim();
}
const tell = (body: string) => osa(`tell application id "${BUNDLE}"\n${body}\nend tell`);

function selfId(): string {
  // 親をたどって tty を持つプロセスを探し、その tty のペインを返す
  let pid = process.pid;
  for (let i = 0; i < 10; i++) {
    const out = spawnSync("ps", ["-o", "ppid=,tty=", "-p", String(pid)], { encoding: "utf8" }).stdout.trim();
    const [ppid, tty] = out.split(/\s+/);
    if (tty && tty !== "??") {
      return tell(`return id of first terminal whose tty is "/dev/${tty}"`);
    }
    pid = Number(ppid);
  }
  throw new Error("no tty found in ancestors");
}

function windowNumberOf(id: string): number {
  // ペインの窓の名前（= その窓で選ばれているタブの題）から CGWindowID を引く
  const name = tell(`repeat with w in windows
  repeat with t in tabs of w
    if exists (first terminal of t whose id is ${q(id)}) then return name of w
  end repeat
end repeat
return ""`);
  const r = spawnSync("swift", [new URL("./winlist.swift", import.meta.url).pathname], { encoding: "utf8", timeout: 120000 });
  const rows = r.stdout.trim().split("\n").filter(Boolean).map((l) => l.split("\t"));
  const hit = rows.find(([, n]) => n === name) ?? (rows.length === 1 ? rows[0] : undefined);
  if (!hit) throw new Error(`window for pane ${id} not found (name=${name}, rows=${JSON.stringify(rows)})`);
  return Number(hit[0]);
}

const [cmd, ...a] = process.argv.slice(2);
switch (cmd) {
  case "self":
    console.log(selfId());
    break;
  case "split": {
    const [anchor, dir, command] = a;
    const out = tell(`set cfg to new surface configuration
set initial working directory of cfg to ${q(process.cwd())}
set command of cfg to ${q(command)}
set c to split ${term(anchor)} direction ${dir} with configuration cfg
return (id of c) & "|" & (tty of c)`);
    console.log(out.replace("|", "\t"));
    break;
  }
  case "key":
    tell(`send key ${q(a[1])}${a[2] ? ` modifiers ${q(a[2])}` : ""} to ${term(a[0])}`);
    break;
  case "text":
    tell(`input text ${q(a[1])} to ${term(a[0])}`);
    break;
  case "move":
    tell(`send mouse position x ${Number(a[1])} y ${Number(a[2])} to ${term(a[0])}`);
    break;
  case "click":
    tell(`send mouse position x ${Number(a[1])} y ${Number(a[2])} to ${term(a[0])}
send mouse button left button action press to ${term(a[0])}
send mouse button left button action release to ${term(a[0])}`);
    break;
  case "scroll":
    tell(`send mouse position x ${Number(a[1])} y ${Number(a[2])} to ${term(a[0])}
send mouse scroll x 0 y ${Number(a[3])} to ${term(a[0])}`);
    break;
  case "close":
    tell(`close ${term(a[0])}`);
    break;
  case "exists":
    console.log(tell(`if exists ${term(a[0])} then
return "yes"
end if
return "no"`));
    break;
  case "focused":
    console.log(tell(`repeat with w in windows
  repeat with t in tabs of w
    if exists (first terminal of t whose id is ${q(a[0])}) then return id of focused terminal of t
  end repeat
end repeat
return ""`));
    break;
  case "shot": {
    const n = windowNumberOf(a[0]);
    const r = spawnSync("screencapture", [`-l${n}`, "-o", "-x", a[1]]);
    if (r.status !== 0) throw new Error("screencapture failed");
    console.log(a[1]);
    break;
  }
  default:
    console.error("usage: see header of pane.ts");
    process.exit(2);
}
