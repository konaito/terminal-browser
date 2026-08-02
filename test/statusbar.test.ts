import { describe, expect, test } from "bun:test";
import { renderStatusBar } from "../src/statusbar.ts";

function visible(s: string): string {
  return s.replace(/\x1b\[[0-9;]*[a-zA-Z]/g, "");
}

describe("renderStatusBar", () => {
  test("browse mode shows url and key hints padded to width", () => {
    const bar = renderStatusBar({ mode: "browse", url: "https://example.com/", cols: 60 });
    const text = visible(bar);
    expect(text.length).toBe(60);
    expect(text).toContain("https://example.com/");
    expect(text).toContain("^L url");
    expect(text).toContain("^Q quit");
  });

  test("bar homes the cursor and uses inverse video", () => {
    const bar = renderStatusBar({ mode: "browse", url: "x", cols: 20 });
    expect(bar.startsWith("\x1b[H\x1b[7m")).toBe(true);
    expect(bar.endsWith("\x1b[0m")).toBe(true);
  });

  test("long url is truncated with ellipsis to fit", () => {
    const url = "https://example.com/" + "a".repeat(100);
    const bar = renderStatusBar({ mode: "browse", url, cols: 40 });
    const text = visible(bar);
    expect(text.length).toBe(40);
    expect(text).toContain("…");
  });

  test("input mode shows prompt and typed text with cursor mark", () => {
    const bar = renderStatusBar({ mode: "input", url: "ignored", input: "github.com", cols: 60 });
    const text = visible(bar);
    expect(text.length).toBe(60);
    expect(text).toContain("open: github.com▌");
  });

  test("loading indicator appears while page loads", () => {
    const bar = renderStatusBar({ mode: "browse", url: "https://a.com/", cols: 60, loading: true });
    expect(visible(bar)).toContain("…loading");
  });
});

describe("renderStatusBar tabs", () => {
  test("multi-tab shows the indicator", () => {
    const bar = renderStatusBar({
      mode: "browse",
      url: "https://a.com/",
      cols: 60,
      tab: { index: 2, count: 3 },
    });
    expect(visible(bar)).toContain("[2/3]");
  });

  test("single tab shows no indicator", () => {
    const bar = renderStatusBar({
      mode: "browse",
      url: "https://a.com/",
      cols: 60,
      tab: { index: 1, count: 1 },
    });
    expect(visible(bar)).not.toContain("[1/1]");
  });
});
