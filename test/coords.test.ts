import { describe, expect, test } from "bun:test";
import { Geometry } from "../src/coords.ts";

// 端末: 80列x24行、1848x1044px → セルは 23.1x43.5px
// ステータスバーが1行目を占有し、コンテンツは2行目から
const geo = new Geometry({ cols: 80, rows: 24, pxWidth: 1848, pxHeight: 1044 });

describe("Geometry content area", () => {
  test("content pixel size excludes the status bar row", () => {
    expect(geo.contentSize()).toEqual({ width: 1848, height: 1000 }); // 1044 - ceil(43.5)
  });

  test("cell size derives from pixel and cell counts", () => {
    expect(geo.cellWidth).toBeCloseTo(23.1);
    expect(geo.cellHeight).toBeCloseTo(43.5);
  });
});

describe("Geometry cellToContentPx", () => {
  test("top-left content cell (col=1,row=2) maps near origin", () => {
    expect(geo.cellToContentPx(1, 2)).toEqual({ x: 11, y: 21 }); // セル中心
  });

  test("status bar row (row=1) is outside content", () => {
    expect(geo.cellToContentPx(1, 1)).toBeNull();
  });

  test("interior cell maps to its center", () => {
    const px = geo.cellToContentPx(41, 13);
    // col41 → (40 + 0.5) * 23.1 = 935.55 → 935
    // row13 → コンテンツ内では11行目: (11 + 0.5) * 43.5 = 500.25 → 500
    expect(px).toEqual({ x: 935, y: 500 });
  });
});
