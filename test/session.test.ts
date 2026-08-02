import { describe, expect, test } from "bun:test";
import { Session, type Command } from "../src/session.ts";
import { deleteAllImages, deleteImage, encodePngFrame } from "../src/kitty.ts";

const SIZE = { cols: 80, rows: 24, pxWidth: 1848, pxHeight: 1044 };

function makeSession() {
  return new Session({ url: "https://example.com/", size: SIZE });
}

function cdpCalls(cmds: Command[]) {
  return cmds.filter((c) => c.type === "cdp");
}

describe("Session quit / reload", () => {
  test("ctrl+q quits", () => {
    const cmds = makeSession().handleTerm({ type: "key", key: "q", ctrl: true });
    expect(cmds).toContainEqual({ type: "quit" });
  });

  test("ctrl+r reloads", () => {
    const cmds = makeSession().handleTerm({ type: "key", key: "r", ctrl: true });
    expect(cmds).toContainEqual({ type: "reload" });
  });
});

describe("Session mouse forwarding", () => {
  test("press on content dispatches mousePressed at pixel coords", () => {
    const cmds = makeSession().handleTerm({
      type: "mouse",
      action: "press",
      button: "left",
      col: 41,
      row: 13,
    });
    expect(cdpCalls(cmds)).toEqual([
      {
        type: "cdp",
        method: "Input.dispatchMouseEvent",
        params: {
          type: "mousePressed",
          x: 935,
          y: 500,
          button: "left",
          buttons: 1,
          clickCount: 1,
        },
      },
    ]);
  });

  test("release dispatches mouseReleased", () => {
    const s = makeSession();
    s.handleTerm({ type: "mouse", action: "press", button: "left", col: 41, row: 13 });
    const cmds = s.handleTerm({
      type: "mouse",
      action: "release",
      button: "left",
      col: 41,
      row: 13,
    });
    expect(cdpCalls(cmds)[0]).toMatchObject({
      params: { type: "mouseReleased", button: "left" },
    });
  });

  test("move dispatches mouseMoved", () => {
    const cmds = makeSession().handleTerm({
      type: "mouse",
      action: "move",
      button: "none",
      col: 41,
      row: 13,
    });
    expect(cdpCalls(cmds)[0]).toMatchObject({
      params: { type: "mouseMoved", x: 935, y: 500 },
    });
  });

  test("wheel down scrolls page down", () => {
    const cmds = makeSession().handleTerm({ type: "wheel", dir: "down", col: 41, row: 13 });
    expect(cdpCalls(cmds)[0]).toMatchObject({
      params: { type: "mouseWheel", deltaY: 120 },
    });
  });

  test("wheel up scrolls page up", () => {
    const cmds = makeSession().handleTerm({ type: "wheel", dir: "up", col: 41, row: 13 });
    expect(cdpCalls(cmds)[0]).toMatchObject({ params: { deltaY: -120 } });
  });

  test("click on status bar row is not forwarded", () => {
    const cmds = makeSession().handleTerm({
      type: "mouse",
      action: "press",
      button: "left",
      col: 5,
      row: 1,
    });
    expect(cdpCalls(cmds)).toEqual([]);
  });
});

describe("Session keyboard forwarding", () => {
  test("text goes to the page as key events", () => {
    const cmds = makeSession().handleTerm({ type: "text", text: "a" });
    const cdp = cdpCalls(cmds);
    expect(cdp.length).toBe(2);
    expect(cdp[0]).toMatchObject({
      method: "Input.dispatchKeyEvent",
      params: { type: "keyDown", text: "a" },
    });
  });

  test("Enter goes to the page", () => {
    const cdp = cdpCalls(makeSession().handleTerm({ type: "key", key: "Enter" }));
    expect(cdp[0]).toMatchObject({ params: { type: "rawKeyDown", key: "Enter" } });
  });
});

describe("Session url input mode", () => {
  test("ctrl+l enters input mode and redraws the bar", () => {
    const cmds = makeSession().handleTerm({ type: "key", key: "l", ctrl: true });
    const writes = cmds.filter((c) => c.type === "write");
    expect(writes.length).toBe(1);
    expect(writes[0].data).toContain("open:");
  });

  test("typed text accumulates in the bar, not the page", () => {
    const s = makeSession();
    s.handleTerm({ type: "key", key: "l", ctrl: true });
    const cmds = s.handleTerm({ type: "text", text: "g" });
    expect(cdpCalls(cmds)).toEqual([]);
    expect(cmds.find((c) => c.type === "write")!.data).toContain("open: g");
  });

  test("backspace deletes the last character", () => {
    const s = makeSession();
    s.handleTerm({ type: "key", key: "l", ctrl: true });
    s.handleTerm({ type: "text", text: "g" });
    s.handleTerm({ type: "text", text: "h" });
    const cmds = s.handleTerm({ type: "key", key: "Backspace" });
    expect(cmds.find((c) => c.type === "write")!.data).toContain("open: g▌");
  });

  test("Enter navigates to the normalized url and returns to browse", () => {
    const s = makeSession();
    s.handleTerm({ type: "key", key: "l", ctrl: true });
    for (const ch of "github.com") s.handleTerm({ type: "text", text: ch });
    const cmds = s.handleTerm({ type: "key", key: "Enter" });
    expect(cmds).toContainEqual({ type: "navigate", url: "https://github.com/" });
    // 以後の入力はページへ
    const after = s.handleTerm({ type: "text", text: "x" });
    expect(cdpCalls(after).length).toBe(2);
  });

  test("Escape cancels without navigating", () => {
    const s = makeSession();
    s.handleTerm({ type: "key", key: "l", ctrl: true });
    s.handleTerm({ type: "text", text: "g" });
    const cmds = s.handleTerm({ type: "key", key: "Escape" });
    expect(cmds.find((c) => c.type === "navigate")).toBeUndefined();
    const after = s.handleTerm({ type: "text", text: "x" });
    expect(cdpCalls(after).length).toBe(2);
  });
});

describe("Session frames and lifecycle", () => {
  test("frame draws below the status bar", () => {
    const png = Buffer.from("png");
    const cmds = makeSession().handleFrame(png);
    const write = cmds.find((c) => c.type === "write")!;
    expect(write.data).toContain("\x1b[2;1H");
    expect(write.data).toContain(encodePngFrame(png, { imageId: 1 }));
  });

  test("frames alternate image ids and delete the previous one after drawing", () => {
    const s = makeSession();
    const first = (s.handleFrame(Buffer.from("f1"))[0] as { data: string }).data;
    const second = (s.handleFrame(Buffer.from("f2"))[0] as { data: string }).data;
    expect(first).toContain(encodePngFrame(Buffer.from("f1"), { imageId: 1 }));
    expect(second).toContain(encodePngFrame(Buffer.from("f2"), { imageId: 2 }));
    // 新フレーム転送のあとに旧IDを削除する（空白期間を作らない）
    expect(second).toContain(deleteImage(1));
    expect(second.indexOf("\x1b_Ga=T")).toBeLessThan(second.indexOf(deleteImage(1)));
    // 全消しはしない
    expect(second).not.toContain(deleteAllImages());
    // 3枚目はid=1に戻り、id=2を削除
    const third = (s.handleFrame(Buffer.from("f3"))[0] as { data: string }).data;
    expect(third).toContain(encodePngFrame(Buffer.from("f3"), { imageId: 1 }));
    expect(third).toContain(deleteImage(2));
  });

  test("identical consecutive frames are skipped", () => {
    const s = makeSession();
    const png = Buffer.from("same");
    expect(s.handleFrame(png).length).toBeGreaterThan(0);
    expect(s.handleFrame(Buffer.from("same"))).toEqual([]);
    expect(s.handleFrame(Buffer.from("different")).length).toBeGreaterThan(0);
  });

  test("resize emits viewport update sized to the content area", () => {
    const cmds = makeSession().handleResize({ cols: 100, rows: 30, pxWidth: 2000, pxHeight: 1200 });
    expect(cmds).toContainEqual({ type: "setViewport", width: 2000, height: 1160 });
  });

  test("url change redraws the status bar", () => {
    const cmds = makeSession().handleUrlChange("https://github.com/", true);
    const write = cmds.find((c) => c.type === "write")!;
    expect(write.data).toContain("https://github.com/");
    expect(write.data).toContain("…loading");
  });
});

describe("Session tabs", () => {
  test("ctrl+t opens a new tab", () => {
    const cmds = makeSession().handleTerm({ type: "key", key: "t", ctrl: true });
    expect(cmds).toContainEqual({ type: "tabNew" });
  });

  test("ctrl+n cycles to the next tab", () => {
    const cmds = makeSession().handleTerm({ type: "key", key: "n", ctrl: true });
    expect(cmds).toContainEqual({ type: "tabNext" });
  });

  test("tab info update redraws the bar with the indicator", () => {
    const s = makeSession();
    const cmds = s.handleTabsChange(2, 3);
    const write = cmds.find((c) => c.type === "write")!;
    expect(write.data).toContain("[2/3]");
  });
});
