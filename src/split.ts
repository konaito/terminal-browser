import type { SplitDir } from "./cli.js";

/** AppleScript の split を持つ端末（bundle id）。Specter は Ghostty の改名版。 */
const APPLESCRIPT_TERMINALS: Record<string, string> = {
  "jp.fybe.specter": "Specter",
  "com.mitchellh.ghostty": "Ghostty",
};

/** 新しいペインへ引き継ぐ環境変数（ペインは端末アプリの環境で起動するため）。 */
const CARRY_ENV = /^(PUPPETEER_|TERMINAL_BROWSER_)/;

export type SplitPlan =
  | { kind: "applescript"; script: string }
  | { kind: "unsupported"; message: string };

export interface SplitInput {
  dir: SplitDir;
  url: string;
  env: Record<string, string | undefined>;
  execPath: string;
  script: string;
  cwd: string;
  /** このプロセスの端末（/dev/ttysNNN）。分割するペインを特定する。 */
  tty: string | undefined;
}

const shq = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;
const asq = (s: string) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;

export function planSplit(p: SplitInput): SplitPlan {
  if (p.env.TMUX) {
    return {
      kind: "unsupported",
      message: "--split cannot help inside tmux: tmux drops kitty graphics, so the page would not show. Run terminal-browser outside tmux.",
    };
  }
  const bundle = p.env.__CFBundleIdentifier ?? "";
  if (bundle in APPLESCRIPT_TERMINALS && p.tty) {
    const carried = Object.entries(p.env)
      .filter(([k, v]) => CARRY_ENV.test(k) && v !== undefined)
      .map(([k, v]) => shq(`${k}=${v}`));
    // command で起動したペインは終了後も「Process exited」で残るため、利用者のシェルに打ち込み、
    // 終わったら exit で閉じる（先頭の空白はシェルの履歴に残さないため）。
    // 起動に失敗したときにペインがすぐ閉じて理由が見えなくならないよう、Enter まで待たせる
    const command = [
      "env",
      shq("TERMINAL_BROWSER_HOLD_ON_ERROR=1"),
      ...carried,
      shq(p.execPath),
      shq(p.script),
      "open",
      shq(p.url),
    ].join(" ");
    const script = `tell application id ${asq(bundle)}
  set cfg to new surface configuration
  set initial working directory of cfg to ${asq(p.cwd)}
  set initial input of cfg to ${asq(` ${command}; exit`)} & linefeed
  split (first terminal whose tty is ${asq(p.tty)}) direction ${p.dir} with configuration cfg
end tell`;
    return { kind: "applescript", script };
  }
  const where = APPLESCRIPT_TERMINALS[bundle] ?? p.env.TERM_PROGRAM ?? "this terminal";
  return {
    kind: "unsupported",
    message: `--split works in Specter and Ghostty; in ${where}, open a split yourself and run: terminal-browser open ${p.url}`,
  };
}
