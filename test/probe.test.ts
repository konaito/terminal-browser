import { describe, expect, test } from "bun:test";
import { EventEmitter } from "node:events";
import { AnsiParser } from "../src/ansi.ts";
import { PROBE_QUERY, checkTerminal, probeTerminal, refusal, scaleFor, unsupportedMessage } from "../src/probe.ts";

class FakeInput extends EventEmitter {
  off(ev: string, fn: (...a: never[]) => void) {
    return super.off(ev, fn) as this;
  }
}

function run(reply: string | null, timeoutMs = 200) {
  const input = new FakeInput();
  const written: string[] = [];
  const out = {
    write: (s: string) => {
      written.push(s);
      if (reply !== null) setTimeout(() => input.emit("data", Buffer.from(reply, "binary")), 5);
      return true;
    },
  };
  const res = probeTerminal(new AnsiParser(), input as never, out, { cols: 80, rows: 24 }, timeoutMs);
  return { res, written };
}

describe("probeTerminal", () => {
  test("asks for pixel size, kitty graphics, SGR-Pixels and device attributes in one write", async () => {
    const { res, written } = run(null, 50);
    await res;
    expect(written).toEqual([PROBE_QUERY]);
    expect(PROBE_QUERY).toContain("\x1b[14t");
    expect(PROBE_QUERY).toContain("a=q");
    expect(PROBE_QUERY).toContain("\x1b[?1016$p");
    expect(PROBE_QUERY.endsWith("\x1b[c")).toBe(true);
  });

  test("a kitty-capable terminal (Ghostty-like reply)", async () => {
    const { res } = run("\x1b[4;714;698t\x1b_Gi=31;OK\x1b\\\x1b[?1016;2$y\x1b[?62;22c");
    expect(await res).toEqual({
      px: { width: 698, height: 714 },
      kitty: true,
      sgrPixels: true,
    });
  });

  test("a terminal without kitty graphics answers DA1 but not the graphics query", async () => {
    const { res } = run("\x1b[4;480;800t\x1b[?1016;0$y\x1b[?1;2c");
    const r = await res;
    expect(r.kitty).toBe(false);
    expect(r.sgrPixels).toBe(false);
  });

  test("no reply at all falls back to an estimate and does not block", async () => {
    const { res } = run(null, 50);
    expect(await res).toEqual({ px: { width: 800, height: 480 }, kitty: undefined, sgrPixels: false });
  });
});

describe("unsupportedMessage", () => {
  test("names tmux when running inside tmux", () => {
    expect(unsupportedMessage({ TMUX: "/tmp/tmux-501/default,1,0" })).toContain("tmux");
  });
  test("names the terminal otherwise", () => {
    const msg = unsupportedMessage({ TERM_PROGRAM: "Apple_Terminal" });
    expect(msg).toContain("Apple_Terminal");
    expect(msg).toContain("Ghostty");
  });
  test("tells how to skip the check, in tmux and elsewhere", () => {
    expect(unsupportedMessage({ TMUX: "x" })).toContain("TERMINAL_BROWSER_FORCE=1");
    expect(unsupportedMessage({ TERM_PROGRAM: "vscode" })).toContain("TERMINAL_BROWSER_FORCE=1");
  });
});

describe("refusal (TERMINAL_BROWSER_FORCE)", () => {
  test("refuses only when the terminal answered DA1 without kitty graphics", () => {
    expect(refusal(false, {})).toContain("does not support");
    expect(refusal(false, { TMUX: "x" })).toContain("tmux");
    expect(refusal(true, { TMUX: "x" })).toBeNull();
    expect(refusal(undefined, {})).toBeNull();
  });
  test("TERMINAL_BROWSER_FORCE=1 skips the refusal, also inside tmux", () => {
    expect(refusal(false, { TERMINAL_BROWSER_FORCE: "1" })).toBeNull();
    expect(refusal(false, { TMUX: "x", TERMINAL_BROWSER_FORCE: "1" })).toBeNull();
  });
  test("empty or 0 does not skip", () => {
    expect(refusal(false, { TERMINAL_BROWSER_FORCE: "" })).not.toBeNull();
    expect(refusal(false, { TERMINAL_BROWSER_FORCE: "0" })).not.toBeNull();
  });
});

describe("scaleFor (HiDPI)", () => {
  test("Retina cell (about 34px tall) renders pages at 2x", () => {
    expect(scaleFor({ width: 698, height: 714 }, { cols: 41, rows: 21 }, {})).toBe(2);
  });
  test("1x cell (about 17px tall) stays at 1x", () => {
    expect(scaleFor({ width: 800, height: 408 }, { cols: 100, rows: 24 }, {})).toBe(1);
  });
  test("TERMINAL_BROWSER_SCALE overrides the guess", () => {
    expect(scaleFor({ width: 698, height: 714 }, { cols: 41, rows: 21 }, { TERMINAL_BROWSER_SCALE: "1" })).toBe(1);
    expect(scaleFor({ width: 800, height: 408 }, { cols: 100, rows: 24 }, { TERMINAL_BROWSER_SCALE: "1.5" })).toBe(1.5);
  });
});

describe("checkTerminal (before downloading Chrome)", () => {
  function io(reply: string | null) {
    const input = Object.assign(new FakeInput(), {
      isTTY: true,
      raw: false,
      setRawMode(v: boolean) {
        this.raw = v;
      },
      resume() {},
      pause() {},
    });
    const output = {
      isTTY: true,
      columns: 80,
      rows: 24,
      write: (_s: string) => {
        if (reply !== null) setTimeout(() => input.emit("data", Buffer.from(reply, "binary")), 5);
        return true;
      },
      on() {},
    };
    return { input, output };
  }

  test("refuses a terminal without kitty graphics and leaves raw mode off", async () => {
    const t = io("\x1b[?1;2c");
    const err = await checkTerminal(t.input as never, t.output as never, { TMUX: "x" }).catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toContain("tmux");
    expect(t.input.raw).toBe(false);
  });

  test("TERMINAL_BROWSER_FORCE=1 passes a terminal that was refused, inside tmux too", async () => {
    const t = io("\x1b[?1;2c");
    await checkTerminal(t.input as never, t.output as never, { TMUX: "x", TERMINAL_BROWSER_FORCE: "1" });
    expect(t.input.raw).toBe(false);
  });

  test("passes a kitty-capable terminal", async () => {
    const t = io("\x1b_Gi=31;OK\x1b\\\x1b[?62c");
    await checkTerminal(t.input as never, t.output as never, {});
    expect(t.input.raw).toBe(false);
  });
});
