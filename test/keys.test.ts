import { describe, expect, test } from "bun:test";
import { toCdpKeyEvents } from "../src/keys.ts";

describe("toCdpKeyEvents", () => {
  test("printable text becomes keyDown with text + keyUp", () => {
    expect(toCdpKeyEvents({ type: "text", text: "a" })).toEqual([
      { type: "keyDown", text: "a", key: "a" },
      { type: "keyUp", key: "a" },
    ]);
  });

  test("multibyte text is passed through as-is", () => {
    expect(toCdpKeyEvents({ type: "text", text: "あ" })).toEqual([
      { type: "keyDown", text: "あ", key: "あ" },
      { type: "keyUp", key: "あ" },
    ]);
  });

  test("Enter uses rawKeyDown with virtual key code and CR text", () => {
    expect(toCdpKeyEvents({ type: "key", key: "Enter" })).toEqual([
      {
        type: "rawKeyDown",
        key: "Enter",
        code: "Enter",
        windowsVirtualKeyCode: 13,
        text: "\r",
      },
      { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 },
    ]);
  });

  test("arrow keys carry their virtual key codes", () => {
    const [down] = toCdpKeyEvents({ type: "key", key: "ArrowDown" });
    expect(down).toMatchObject({
      type: "rawKeyDown",
      key: "ArrowDown",
      windowsVirtualKeyCode: 40,
    });
    const [up] = toCdpKeyEvents({ type: "key", key: "ArrowUp" });
    expect(up).toMatchObject({ windowsVirtualKeyCode: 38 });
  });

  test("Backspace and Tab and Escape map to virtual key codes", () => {
    expect(toCdpKeyEvents({ type: "key", key: "Backspace" })[0]).toMatchObject({
      windowsVirtualKeyCode: 8,
    });
    expect(toCdpKeyEvents({ type: "key", key: "Tab" })[0]).toMatchObject({
      windowsVirtualKeyCode: 9,
    });
    expect(toCdpKeyEvents({ type: "key", key: "Escape" })[0]).toMatchObject({
      windowsVirtualKeyCode: 27,
    });
  });

  test("unknown key yields no events", () => {
    expect(toCdpKeyEvents({ type: "key", key: "F13" })).toEqual([]);
  });
});
