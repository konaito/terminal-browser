import { describe, expect, test } from "bun:test";
import { AnsiParser } from "../src/ansi.ts";

function feed(parser: AnsiParser, s: string) {
  return parser.feed(Buffer.from(s, "binary"));
}

describe("AnsiParser mouse (SGR 1006)", () => {
  test("left button press", () => {
    const p = new AnsiParser();
    expect(feed(p, "\x1b[<0;10;5M")).toEqual([
      { type: "mouse", action: "press", button: "left", col: 10, row: 5 },
    ]);
  });

  test("left button release", () => {
    const p = new AnsiParser();
    expect(feed(p, "\x1b[<0;10;5m")).toEqual([
      { type: "mouse", action: "release", button: "left", col: 10, row: 5 },
    ]);
  });

  test("motion event (any-event tracking, bit 32)", () => {
    const p = new AnsiParser();
    expect(feed(p, "\x1b[<35;3;4M")).toEqual([
      { type: "mouse", action: "move", button: "none", col: 3, row: 4 },
    ]);
  });

  test("drag event keeps pressed button", () => {
    const p = new AnsiParser();
    expect(feed(p, "\x1b[<32;7;8M")).toEqual([
      { type: "mouse", action: "move", button: "left", col: 7, row: 8 },
    ]);
  });

  test("wheel up and down", () => {
    const p = new AnsiParser();
    expect(feed(p, "\x1b[<64;2;2M\x1b[<65;2;3M")).toEqual([
      { type: "wheel", dir: "up", col: 2, row: 2 },
      { type: "wheel", dir: "down", col: 2, row: 3 },
    ]);
  });
});

describe("AnsiParser keys", () => {
  test("plain ascii text", () => {
    const p = new AnsiParser();
    expect(feed(p, "hi")).toEqual([
      { type: "text", text: "h" },
      { type: "text", text: "i" },
    ]);
  });

  test("utf-8 multibyte character", () => {
    const p = new AnsiParser();
    const events = p.feed(Buffer.from("あ", "utf8"));
    expect(events).toEqual([{ type: "text", text: "あ" }]);
  });

  test("utf-8 split across chunks", () => {
    const p = new AnsiParser();
    const bytes = Buffer.from("あ", "utf8");
    expect(p.feed(bytes.subarray(0, 1))).toEqual([]);
    expect(p.feed(bytes.subarray(1))).toEqual([{ type: "text", text: "あ" }]);
  });

  test("named keys", () => {
    const p = new AnsiParser();
    expect(feed(p, "\r")).toEqual([{ type: "key", key: "Enter" }]);
    expect(feed(p, "\x7f")).toEqual([{ type: "key", key: "Backspace" }]);
    expect(feed(p, "\t")).toEqual([{ type: "key", key: "Tab" }]);
    expect(feed(p, "\x1b[A")).toEqual([{ type: "key", key: "ArrowUp" }]);
    expect(feed(p, "\x1b[B")).toEqual([{ type: "key", key: "ArrowDown" }]);
    expect(feed(p, "\x1b[C")).toEqual([{ type: "key", key: "ArrowRight" }]);
    expect(feed(p, "\x1b[D")).toEqual([{ type: "key", key: "ArrowLeft" }]);
  });

  test("ctrl+letter", () => {
    const p = new AnsiParser();
    expect(feed(p, "\x11")).toEqual([{ type: "key", key: "q", ctrl: true }]);
    expect(feed(p, "\x0c")).toEqual([{ type: "key", key: "l", ctrl: true }]);
    expect(feed(p, "\x12")).toEqual([{ type: "key", key: "r", ctrl: true }]);
  });

  test("lone escape is held until flush", () => {
    const p = new AnsiParser();
    expect(feed(p, "\x1b")).toEqual([]);
    expect(p.flush()).toEqual([{ type: "key", key: "Escape" }]);
  });
});

describe("AnsiParser terminal reports", () => {
  test("pixel size report CSI 4;height;width t", () => {
    const p = new AnsiParser();
    expect(feed(p, "\x1b[4;1044;1848t")).toEqual([
      { type: "pixelSize", width: 1848, height: 1044 },
    ]);
  });

  test("escape sequence split across chunks", () => {
    const p = new AnsiParser();
    expect(feed(p, "\x1b[<0;1")).toEqual([]);
    expect(feed(p, "2;9M")).toEqual([
      { type: "mouse", action: "press", button: "left", col: 12, row: 9 },
    ]);
  });

  test("unknown csi sequences are swallowed, following text survives", () => {
    const p = new AnsiParser();
    expect(feed(p, "\x1b[99Zab")).toEqual([
      { type: "text", text: "a" },
      { type: "text", text: "b" },
    ]);
  });
});

describe("terminal capability replies", () => {
  test("kitty graphics query reply OK", () => {
    const p = new AnsiParser();
    expect(p.feed(Buffer.from("\x1b_Gi=31;OK\x1b\\"))).toEqual([{ type: "kittyGraphics", ok: true }]);
  });

  test("kitty graphics query reply with an error", () => {
    const p = new AnsiParser();
    expect(p.feed(Buffer.from("\x1b_Gi=31;ENOTSUPPORTED:nope\x1b\\"))).toEqual([
      { type: "kittyGraphics", ok: false },
    ]);
  });

  test("APC reply split across chunks", () => {
    const p = new AnsiParser();
    expect(p.feed(Buffer.from("\x1b_Gi=31;O"))).toEqual([]);
    expect(p.feed(Buffer.from("K\x1b\\a"))).toEqual([
      { type: "kittyGraphics", ok: true },
      { type: "text", text: "a" },
    ]);
  });

  test("DECRPM mode report", () => {
    const p = new AnsiParser();
    expect(p.feed(Buffer.from("\x1b[?1016;1$y"))).toEqual([{ type: "modeReport", mode: 1016, value: 1 }]);
  });

  test("primary device attributes", () => {
    const p = new AnsiParser();
    expect(p.feed(Buffer.from("\x1b[?62;22c"))).toEqual([{ type: "deviceAttributes" }]);
  });
});
