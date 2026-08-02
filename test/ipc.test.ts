import { describe, expect, test } from "bun:test";
import { LineDecoder, encodeMessage } from "../src/ipc.ts";

describe("encodeMessage", () => {
  test("serializes to one json line", () => {
    expect(encodeMessage({ id: 1, cmd: "snapshot" })).toBe(
      '{"id":1,"cmd":"snapshot"}\n',
    );
  });
});

describe("LineDecoder", () => {
  test("decodes a complete line", () => {
    const d = new LineDecoder();
    expect(d.feed(Buffer.from('{"id":1,"ok":true}\n'))).toEqual([
      { id: 1, ok: true },
    ]);
  });

  test("holds partial lines until the newline arrives", () => {
    const d = new LineDecoder();
    expect(d.feed(Buffer.from('{"id":2,'))).toEqual([]);
    expect(d.feed(Buffer.from('"ok":false}\n'))).toEqual([{ id: 2, ok: false }]);
  });

  test("decodes multiple lines in one chunk", () => {
    const d = new LineDecoder();
    expect(d.feed(Buffer.from('{"a":1}\n{"b":2}\n'))).toEqual([
      { a: 1 },
      { b: 2 },
    ]);
  });

  test("skips malformed lines without dying", () => {
    const d = new LineDecoder();
    expect(d.feed(Buffer.from('not-json\n{"c":3}\n'))).toEqual([{ c: 3 }]);
  });
});
