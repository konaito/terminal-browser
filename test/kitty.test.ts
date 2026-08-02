import { describe, expect, test } from "bun:test";
import { deleteImage, encodePngFrame } from "../src/kitty.ts";

const ESC = "\x1b";

function parseChunks(seq: string): { keys: string; payload: string }[] {
  const chunks: { keys: string; payload: string }[] = [];
  const re = /\x1b_G([^;\x1b]*);?([^\x1b]*)\x1b\\/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(seq)) !== null) {
    chunks.push({ keys: m[1], payload: m[2] });
  }
  return chunks;
}

describe("encodePngFrame", () => {
  test("small png fits in a single chunk with final m=0", () => {
    const png = Buffer.from("fake-png-data");
    const seq = encodePngFrame(png, { imageId: 7 });
    const chunks = parseChunks(seq);
    expect(chunks.length).toBe(1);
    expect(chunks[0].keys).toContain("a=T");
    expect(chunks[0].keys).toContain("f=100");
    expect(chunks[0].keys).toContain("i=7");
    expect(chunks[0].keys).toContain("m=0");
    expect(chunks[0].payload).toBe(png.toString("base64"));
  });

  test("large png is split into 4096-char base64 chunks", () => {
    const png = Buffer.alloc(9000, 0xab);
    const b64 = png.toString("base64");
    const seq = encodePngFrame(png, { imageId: 1 });
    const chunks = parseChunks(seq);
    expect(chunks.length).toBe(Math.ceil(b64.length / 4096));
    for (const c of chunks.slice(0, -1)) {
      expect(c.keys).toContain("m=1");
      expect(c.payload.length).toBe(4096);
    }
    expect(chunks.at(-1)!.keys).toContain("m=0");
    expect(chunks.map((c) => c.payload).join("")).toBe(b64);
  });

  test("continuation chunks carry no control keys other than m", () => {
    const png = Buffer.alloc(9000, 0xcd);
    const seq = encodePngFrame(png, { imageId: 1 });
    const chunks = parseChunks(seq);
    for (const c of chunks.slice(1)) {
      expect(c.keys.split(",").every((k) => k.startsWith("m="))).toBe(true);
    }
  });

  test("quiet mode is requested to suppress terminal replies", () => {
    const seq = encodePngFrame(Buffer.from("x"), { imageId: 1 });
    expect(parseChunks(seq)[0].keys).toContain("q=2");
  });

  test("cursor is told to stay put so bottom-row frames never scroll", () => {
    const seq = encodePngFrame(Buffer.from("x"), { imageId: 1 });
    expect(parseChunks(seq)[0].keys).toContain("C=1");
  });
});

describe("deleteImage", () => {
  test("deletes one image id including its data", () => {
    expect(deleteImage(3)).toBe(`${ESC}_Ga=d,d=I,i=3,q=2${ESC}\\`);
  });
});
