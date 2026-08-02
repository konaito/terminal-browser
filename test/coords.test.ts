import { describe, expect, test } from "bun:test";
import { Geometry } from "../src/coords.ts";

// 端末: 80列x24行、1848x1044px → セルは 23.1x43.5px
// chrome（タブバー+URLバー）が上2行を占有し、コンテンツは3行目から
const geo = new Geometry({ cols: 80, rows: 24, pxWidth: 1848, pxHeight: 1044 });

describe("Geometry content area", () => {
  test("content pixel size excludes the status bar row", () => {
    expect(geo.contentSize()).toEqual({ width: 1848, height: 956 }); // 1044 - 2*ceil(43.5)
  });

  test("cell size derives from pixel and cell counts", () => {
    expect(geo.cellWidth).toBeCloseTo(23.1);
    expect(geo.cellHeight).toBeCloseTo(43.5);
  });
});

describe("Geometry cellToContentPx", () => {
  test("top-left content cell (col=1,row=3) maps near origin", () => {
    expect(geo.cellToContentPx(1, 3)).toEqual({ x: 11, y: 21 }); // セル中心
  });

  test("chrome rows (1-2) are outside content", () => {
    expect(geo.cellToContentPx(1, 1)).toBeNull();
    expect(geo.cellToContentPx(1, 2)).toBeNull();
  });

  test("interior cell maps to its center", () => {
    const px = geo.cellToContentPx(41, 13);
    // col41 → (40 + 0.5) * 23.1 = 935.55 → 935
    // row13 → コンテンツ内では10行目: (10 + 0.5) * 43.5 = 456.75 → 456
    expect(px).toEqual({ x: 935, y: 456 });
  });
});

describe("Geometry cellToChromePx", () => {
  test("chrome rows map to chrome-local pixels (cell center)", () => {
    expect(geo.cellToChromePx(40, 1)).toEqual({ x: 912, y: 21 });
    expect(geo.cellToChromePx(10, 2)).toEqual({ x: 219, y: 65 });
  });

  test("content rows are outside chrome", () => {
    expect(geo.cellToChromePx(1, 3)).toBeNull();
  });
});
