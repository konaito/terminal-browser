import { describe, expect, test } from "bun:test";
import { Session, type Command } from "../src/session.ts";
import { deleteImage, encodePngFrame } from "../src/kitty.ts";

const SIZE = { cols: 80, rows: 24, pxWidth: 1848, pxHeight: 1044 };

function makeSession() {
  return new Session({ size: SIZE });
}

function cdpCalls(cmds: Command[]) {
  return cmds.filter((c) => c.type === "cdp");
}

describe("Session keys", () => {
  test("ctrl+q quits", () => {
    expect(makeSession().handleTerm({ type: "key", key: "q", ctrl: true }))
      .toContainEqual({ type: "quit" });
  });

  test("ctrl+r reloads", () => {
    expect(makeSession().handleTerm({ type: "key", key: "r", ctrl: true }))
      .toContainEqual({ type: "reload" });
  });

  test("ctrl+t opens a new tab", () => {
    expect(makeSession().handleTerm({ type: "key", key: "t", ctrl: true }))
      .toContainEqual({ type: "tabNew" });
  });

  test("ctrl+n cycles tabs", () => {
    expect(makeSession().handleTerm({ type: "key", key: "n", ctrl: true }))
      .toContainEqual({ type: "tabNext" });
  });

  test("ctrl+c quits like any terminal program", () => {
    expect(makeSession().handleTerm({ type: "key", key: "c", ctrl: true }))
      .toContainEqual({ type: "quit" });
  });

  test("ctrl+c quits even while the url input is focused", () => {
    const s = makeSession();
    s.setChromeFocus(true);
    expect(s.handleTerm({ type: "key", key: "c", ctrl: true }))
      .toContainEqual({ type: "quit" });
  });

  test("ctrl+w closes the active tab", () => {
    expect(makeSession().handleTerm({ type: "key", key: "w", ctrl: true }))
      .toContainEqual({ type: "tabCloseActive" });
  });

  test("ctrl+l focuses the chrome url input", () => {
    expect(makeSession().handleTerm({ type: "key", key: "l", ctrl: true }))
      .toContainEqual({ type: "chromeFocusUrl" });
  });
});

describe("Session content mouse", () => {
  test("press maps to content pixel coords", () => {
    const cmds = makeSession().handleTerm({
      type: "mouse", action: "press", button: "left", col: 41, row: 13,
    });
    expect(cdpCalls(cmds)).toEqual([
      {
        type: "cdp",
        method: "Input.dispatchMouseEvent",
        params: {
          type: "mousePressed", x: 935, y: 456,
          button: "left", buttons: 1, clickCount: 1,
        },
      },
    ]);
  });

  test("wheel scrolls the page", () => {
    const cmds = makeSession().handleTerm({ type: "wheel", dir: "down", col: 41, row: 13 });
    expect(cdpCalls(cmds)[0]).toMatchObject({ params: { type: "mouseWheel", deltaY: 120 } });
  });

  test("text keys go to the page", () => {
    const cdp = cdpCalls(makeSession().handleTerm({ type: "text", text: "a" }));
    expect(cdp.length).toBe(2);
    expect(cdp[0]).toMatchObject({ params: { type: "keyDown", text: "a" } });
  });
});

describe("Session chrome mouse (rows 1-2 forwarded as pixels)", () => {
  test("press on the tab bar row", () => {
    const cmds = makeSession().handleTerm({
      type: "mouse", action: "press", button: "left", col: 40, row: 1,
    });
    // x = (40-0.5)*23.1 = 912.45 → 912, y = 0.5*43.5 = 21.75 → 21
    expect(cmds).toContainEqual({ type: "chromeMouse", event: "press", x: 912, y: 21 });
    expect(cdpCalls(cmds)).toEqual([]);
  });

  test("release and move are forwarded too (hover works)", () => {
    const s = makeSession();
    expect(s.handleTerm({ type: "mouse", action: "move", button: "none", col: 10, row: 2 }))
      .toContainEqual({ type: "chromeMouse", event: "move", x: 219, y: 65 });
    expect(s.handleTerm({ type: "mouse", action: "release", button: "left", col: 10, row: 2 }))
      .toContainEqual({ type: "chromeMouse", event: "release", x: 219, y: 65 });
  });

  test("wheel on chrome rows is ignored", () => {
    expect(makeSession().handleTerm({ type: "wheel", dir: "down", col: 10, row: 1 })).toEqual([]);
  });
});

describe("Session chrome focus (url editing)", () => {
  test("while focused, typing goes to the chrome page", () => {
    const s = makeSession();
    s.setChromeFocus(true);
    const cmds = s.handleTerm({ type: "text", text: "g" });
    expect(cdpCalls(cmds)).toEqual([]);
    const chromeKeys = cmds.filter((c) => c.type === "chromeKey");
    expect(chromeKeys.length).toBe(2);
    expect(chromeKeys[0].params).toMatchObject({ type: "keyDown", text: "g" });
  });

  test("special keys go to the chrome page while focused", () => {
    const s = makeSession();
    s.setChromeFocus(true);
    const cmds = s.handleTerm({ type: "key", key: "Enter" });
    expect(cmds.filter((c) => c.type === "chromeKey")[0].params).toMatchObject({
      type: "rawKeyDown", key: "Enter",
    });
  });

  test("ctrl+q still quits while focused", () => {
    const s = makeSession();
    s.setChromeFocus(true);
    expect(s.handleTerm({ type: "key", key: "q", ctrl: true })).toContainEqual({ type: "quit" });
  });

  test("clicking page content blurs chrome and forwards the click", () => {
    const s = makeSession();
    s.setChromeFocus(true);
    const cmds = s.handleTerm({
      type: "mouse", action: "press", button: "left", col: 41, row: 13,
    });
    expect(cmds).toContainEqual({ type: "chromeBlur" });
    expect(cdpCalls(cmds).length).toBe(1);
  });

  test("after blur, typing goes back to the page", () => {
    const s = makeSession();
    s.setChromeFocus(true);
    s.setChromeFocus(false);
    expect(cdpCalls(s.handleTerm({ type: "text", text: "x" })).length).toBe(2);
  });
});

describe("Session frames", () => {
  test("content frames draw at row 3 with alternating ids 1/2", () => {
    const s = makeSession();
    const first = (s.handleFrame(Buffer.from("f1"))[0] as { data: string }).data;
    const second = (s.handleFrame(Buffer.from("f2"))[0] as { data: string }).data;
    expect(first).toContain("\x1b[3;1H");
    expect(first).toContain(encodePngFrame(Buffer.from("f1"), { imageId: 1 }));
    expect(second).toContain(encodePngFrame(Buffer.from("f2"), { imageId: 2 }));
    expect(second).toContain(deleteImage(1));
    expect(second.indexOf("\x1b_Ga=T")).toBeLessThan(second.indexOf(deleteImage(1)));
  });

  test("identical content frames are skipped", () => {
    const s = makeSession();
    s.handleFrame(Buffer.from("same"));
    expect(s.handleFrame(Buffer.from("same"))).toEqual([]);
  });

  test("chrome frames draw at row 1 with alternating ids 3/4", () => {
    const s = makeSession();
    const first = (s.handleChromeFrame(Buffer.from("c1"))[0] as { data: string }).data;
    const second = (s.handleChromeFrame(Buffer.from("c2"))[0] as { data: string }).data;
    expect(first).toContain("\x1b[1;1H");
    expect(first).toContain(encodePngFrame(Buffer.from("c1"), { imageId: 3 }));
    expect(second).toContain(encodePngFrame(Buffer.from("c2"), { imageId: 4 }));
    expect(second).toContain(deleteImage(3));
  });

  test("identical chrome frames are skipped", () => {
    const s = makeSession();
    s.handleChromeFrame(Buffer.from("same"));
    expect(s.handleChromeFrame(Buffer.from("same"))).toEqual([]);
  });

  test("content and chrome frames use independent id spaces", () => {
    const s = makeSession();
    s.handleFrame(Buffer.from("f1"));
    const chrome = (s.handleChromeFrame(Buffer.from("c1"))[0] as { data: string }).data;
    expect(chrome).not.toContain(deleteImage(1)); // コンテンツ側のidを消さない
  });

  test("resize emits viewport update sized to the content area", () => {
    const cmds = makeSession().handleResize({ cols: 100, rows: 30, pxWidth: 2000, pxHeight: 1200 });
    expect(cmds).toContainEqual({ type: "setViewport", width: 2000, height: 1120 });
  });
});

describe("Session with SGR-Pixels mouse", () => {
  test("mouse coordinates are pixels, not cells", () => {
    const s = new Session({
      size: { cols: 41, rows: 21, pxWidth: 698, pxHeight: 714 },
      scale: 2,
      pixelMouse: true,
    });
    const cmds = s.handleTerm({ type: "mouse", action: "press", button: "left", col: 321, row: 168 });
    expect(cmds).toEqual([
      {
        type: "cdp",
        method: "Input.dispatchMouseEvent",
        params: { type: "mousePressed", x: 160, y: 50, button: "left", buttons: 1, clickCount: 1 },
      },
    ]);
  });

  test("wheel at a pixel position", () => {
    const s = new Session({
      size: { cols: 41, rows: 21, pxWidth: 698, pxHeight: 714 },
      scale: 2,
      pixelMouse: true,
    });
    const [cmd] = s.handleTerm({ type: "wheel", dir: "down", col: 321, row: 168 });
    expect((cmd as { params: { x: number; y: number } }).params).toMatchObject({ x: 160, y: 50 });
  });

  test("a press in the chrome strip goes to the chrome page", () => {
    const s = new Session({
      size: { cols: 41, rows: 21, pxWidth: 698, pxHeight: 714 },
      scale: 2,
      pixelMouse: true,
    });
    expect(s.handleTerm({ type: "mouse", action: "press", button: "left", col: 100, row: 30 })).toEqual([
      { type: "chromeMouse", event: "press", x: 50, y: 15 },
    ]);
  });
});
