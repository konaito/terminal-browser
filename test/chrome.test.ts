import { describe, expect, test } from "bun:test";
import { hitAt, renderNavBar, renderTabBar, type TabEntry } from "../src/chrome.ts";

const tabs: TabEntry[] = [
  { title: "Example", active: true },
  { title: "GitHub", active: false },
];

function visible(s: string): string {
  return s.replace(/\x1b\[[0-9;]*[a-zA-Z]/g, "").replace(/\x1b\[H/g, "");
}

describe("renderTabBar", () => {
  test("shows numbered tabs, close buttons and a new-tab button", () => {
    const { text } = renderTabBar(tabs, 60);
    const v = visible(text);
    expect(v).toContain("*1:Example ×");
    expect(v).toContain(" 2:GitHub ×");
    expect(v).toContain("[+]");
    expect(v.length).toBe(60);
  });

  test("positions the cursor on row 1", () => {
    const { text } = renderTabBar(tabs, 60);
    expect(text.startsWith("\x1b[1;1H")).toBe(true);
  });

  test("long titles are truncated", () => {
    const { text } = renderTabBar(
      [{ title: "a".repeat(50), active: true }],
      40,
    );
    expect(visible(text)).toContain("…");
    expect(visible(text).length).toBe(40);
  });

  test("hit regions cover select, close and new actions", () => {
    const { hits } = renderTabBar(tabs, 60);
    const actions = hits.map((h) => h.action);
    expect(actions).toContainEqual({ type: "select", n: 1 });
    expect(actions).toContainEqual({ type: "close", n: 1 });
    expect(actions).toContainEqual({ type: "select", n: 2 });
    expect(actions).toContainEqual({ type: "close", n: 2 });
    expect(actions).toContainEqual({ type: "new" });
  });

  test("clicking a tab label selects it, clicking × closes it", () => {
    const { text, hits } = renderTabBar(tabs, 60);
    const v = visible(text);
    const labelCol = v.indexOf("2:GitHub") + 1;
    expect(hitAt(labelCol, hits)).toEqual({ type: "select", n: 2 });
    const closeCol = v.indexOf("2:GitHub ×") + "2:GitHub ×".length;
    expect(hitAt(closeCol, hits)).toEqual({ type: "close", n: 2 });
  });

  test("clicking the new-tab button", () => {
    const { text, hits } = renderTabBar(tabs, 60);
    const v = visible(text);
    const plusCol = v.indexOf("[+]") + 2;
    expect(hitAt(plusCol, hits)).toEqual({ type: "new" });
  });

  test("clicking empty space hits nothing", () => {
    const { hits } = renderTabBar(tabs, 60);
    expect(hitAt(59, hits)).toBeNull();
  });

  test("overflowing tabs are dropped but the new button survives", () => {
    const many = Array.from({ length: 8 }, (_, i) => ({
      title: `LongTabTitle${i}`,
      active: i === 0,
    }));
    const { text, hits } = renderTabBar(many, 40);
    expect(visible(text).length).toBe(40);
    expect(visible(text)).toContain("[+]");
    expect(hits.map((h) => h.action)).toContainEqual({ type: "new" });
  });
});

describe("renderNavBar", () => {
  const state = {
    url: "https://example.com/",
    mode: "browse" as const,
    input: "",
    loading: false,
    cols: 60,
  };

  test("shows nav buttons and the url on row 2", () => {
    const { text } = renderNavBar(state);
    expect(text.startsWith("\x1b[2;1H")).toBe(true);
    const v = visible(text);
    expect(v).toContain("◀");
    expect(v).toContain("▶");
    expect(v).toContain("⟳");
    expect(v).toContain("https://example.com/");
    expect(v.length).toBe(60);
  });

  test("input mode shows the edit prompt instead of the url", () => {
    const { text } = renderNavBar({ ...state, mode: "input", input: "gith" });
    const v = visible(text);
    expect(v).toContain("open: gith▌");
    expect(v).not.toContain("example.com");
  });

  test("loading indicator", () => {
    const v = visible(renderNavBar({ ...state, loading: true }).text);
    expect(v).toContain("…loading");
  });

  test("buttons and url area are clickable", () => {
    const { text, hits } = renderNavBar(state);
    const v = visible(text);
    expect(hitAt(v.indexOf("◀") + 1, hits)).toEqual({ type: "back" });
    expect(hitAt(v.indexOf("▶") + 1, hits)).toEqual({ type: "forward" });
    expect(hitAt(v.indexOf("⟳") + 1, hits)).toEqual({ type: "reload" });
    expect(hitAt(v.indexOf("https://") + 1, hits)).toEqual({ type: "focusUrl" });
  });
});
