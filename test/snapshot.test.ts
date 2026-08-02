import { describe, expect, test } from "bun:test";
import { formatSnapshot, type PageNode } from "../src/snapshot.ts";

const nodes: PageNode[] = [
  { role: "heading", name: "🖥️ terminal-browser", selector: "h1", level: 1 },
  { role: "text", name: "動いてる！", selector: "p:nth-of-type(1)" },
  { role: "button", name: "クリックテスト", selector: "button" },
  { role: "textbox", name: "email", selector: "#email" },
];

describe("formatSnapshot", () => {
  test("interactive elements get sequential refs", () => {
    const { text } = formatSnapshot(nodes);
    expect(text).toContain('- heading "🖥️ terminal-browser" [level=1, ref=e1]');
    expect(text).toContain('- button "クリックテスト" [ref=e2]');
    expect(text).toContain('- textbox "email" [ref=e3]');
  });

  test("plain text lines carry no ref", () => {
    const { text } = formatSnapshot(nodes);
    expect(text).toContain('- text "動いてる！"');
    expect(text).not.toContain('- text "動いてる！" [ref');
  });

  test("ref map resolves to selectors", () => {
    const { refs } = formatSnapshot(nodes);
    expect(refs.e1).toBe("h1");
    expect(refs.e2).toBe("button");
    expect(refs.e3).toBe("#email");
  });

  test("empty page yields empty text", () => {
    expect(formatSnapshot([]).text).toBe("");
  });
});
