import { describe, expect, test } from "bun:test";
import { planSplit } from "../src/split.ts";

const base = {
  dir: "right" as const,
  url: "example.com",
  execPath: "/usr/local/bin/node",
  script: "/x/dist/main.js",
  cwd: "/work",
  tty: "/dev/ttys008",
};

describe("planSplit", () => {
  test("inside tmux it explains that tmux cannot show the pages", () => {
    // tmux は kitty graphics を捨てるので、割っても空のペインになる
    const plan = planSplit({ ...base, env: { TMUX: "/tmp/tmux-501/default,1,0" } });
    expect(plan.kind).toBe("unsupported");
    if (plan.kind !== "unsupported") return;
    expect(plan.message).toContain("tmux");
  });

  test("inside Specter it splits the pane that owns this tty via AppleScript", () => {
    const plan = planSplit({ ...base, env: { __CFBundleIdentifier: "jp.fybe.specter", PUPPETEER_CACHE_DIR: "/c" } });
    expect(plan.kind).toBe("applescript");
    if (plan.kind !== "applescript") return;
    expect(plan.script).toContain('tell application id "jp.fybe.specter"');
    expect(plan.script).toContain('first terminal whose tty is "/dev/ttys008"');
    expect(plan.script).toContain("direction right");
    expect(plan.script).toContain("/usr/local/bin/node");
    expect(plan.script).toContain("open");
    expect(plan.script).toContain("example.com");
    // 新しいペインは Specter の環境で起動するので、puppeteer の設定を引き継ぐ
    expect(plan.script).toContain("PUPPETEER_CACHE_DIR=/c");
    // command で起動したペインは終了後も残るので、シェルに打ち込んで exit で閉じる（失敗時は本体が Enter まで待つ）
    expect(plan.script).toContain("set initial input of cfg to");
    expect(plan.script).toMatch(/; exit" & linefeed/);
    expect(plan.script).not.toContain("set command of cfg");
  });

  test("Ghostty (upstream) is handled the same way", () => {
    const plan = planSplit({ ...base, dir: "down", env: { __CFBundleIdentifier: "com.mitchellh.ghostty" } });
    expect(plan.kind).toBe("applescript");
    if (plan.kind !== "applescript") return;
    expect(plan.script).toContain('tell application id "com.mitchellh.ghostty"');
    expect(plan.script).toContain("direction down");
  });

  test("quotes in the url cannot break out of the AppleScript string or the shell", () => {
    const plan = planSplit({ ...base, url: `a"b'c`, env: { __CFBundleIdentifier: "jp.fybe.specter" } });
    if (plan.kind !== "applescript") throw new Error("expected applescript");
    expect(plan.script).not.toContain(`a"b`);
    expect(plan.script).toContain(`a\\"b'\\\\''c`);
  });

  test("elsewhere it explains what to do in one line", () => {
    const plan = planSplit({ ...base, env: { TERM_PROGRAM: "WezTerm" } });
    expect(plan.kind).toBe("unsupported");
    if (plan.kind !== "unsupported") return;
    expect(plan.message).toContain("WezTerm");
    expect(plan.message.split("\n").length).toBe(1);
  });
});
