import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import puppeteer, { type Browser, type Page } from "puppeteer";
import { CHROME_HTML } from "../src/chromeui.ts";

let browser: Browser;
let page: Page;
let actions: unknown[];

beforeAll(async () => {
  browser = await puppeteer.launch({ headless: "shell" }); // 新headlessはディスプレイスリープ中に入力処理が止まる
  page = await browser.newPage();
  await page.setViewport({ width: 1200, height: 88 });
  actions = [];
  await page.exposeFunction("tbAction", (a: unknown) => {
    actions.push(a);
  });
  await page.setContent(CHROME_HTML, { waitUntil: "domcontentloaded" });
  await page.evaluate((state) => {
    (window as never as { tbSetState: (s: unknown) => void }).tbSetState(state);
  }, {
    tabs: [
      { title: "Example", active: true },
      { title: "GitHub", active: false },
    ],
    url: "https://example.com/",
    loading: false,
  });
}, 60000);

afterAll(async () => {
  await browser?.close();
});

describe("chrome ui page", () => {
  test("renders tabs, new-tab button, nav buttons and url", async () => {
    expect(await page.$$eval("[data-tab]", (els) => els.length)).toBe(2);
    expect(await page.$eval("[data-tab='1']", (el) => el.textContent)).toContain("Example");
    expect(await page.$("[data-new]")).not.toBeNull();
    expect(await page.$("[data-nav='back']")).not.toBeNull();
    expect(await page.$("[data-nav='forward']")).not.toBeNull();
    expect(await page.$("[data-nav='reload']")).not.toBeNull();
    expect(await page.$eval("input", (el) => (el as HTMLInputElement).value)).toBe(
      "https://example.com/",
    );
  });

  test("active tab is visually marked", async () => {
    expect(await page.$eval("[data-tab='1']", (el) => el.className)).toContain("active");
    expect(await page.$eval("[data-tab='2']", (el) => el.className)).not.toContain("active");
  });

  test("clicking a tab reports select", async () => {
    actions.length = 0;
    await page.click("[data-tab='2']");
    expect(actions).toContainEqual({ type: "select", n: 2 });
  });

  test("clicking × reports close without selecting", async () => {
    actions.length = 0;
    await page.click("[data-tab='1'] [data-close]");
    expect(actions).toContainEqual({ type: "close", n: 1 });
    expect(actions).not.toContainEqual({ type: "select", n: 1 });
  });

  test("clicking + reports new", async () => {
    actions.length = 0;
    await page.click("[data-new]");
    expect(actions).toContainEqual({ type: "new" });
  });

  test("nav buttons report back / forward / reload", async () => {
    actions.length = 0;
    await page.click("[data-nav='back']");
    await page.click("[data-nav='forward']");
    await page.click("[data-nav='reload']");
    expect(actions).toEqual([{ type: "back" }, { type: "forward" }, { type: "reload" }]);
  });

  test("focusing the input reports focus, escape blurs", async () => {
    actions.length = 0;
    await page.click("input");
    expect(actions).toContainEqual({ type: "focus" });
    await page.keyboard.press("Escape");
    expect(actions).toContainEqual({ type: "blur" });
  });

  test("typing a url and pressing enter reports navigate and blurs", async () => {
    actions.length = 0;
    await page.click("input");
    await page.evaluate(() => {
      const input = document.querySelector("input")!;
      input.value = "";
    });
    await page.type("input", "github.com");
    await page.keyboard.press("Enter");
    expect(actions).toContainEqual({ type: "navigate", url: "github.com" });
    expect(actions).toContainEqual({ type: "blur" });
  });

  test("loading state shows a spinner class", async () => {
    await page.evaluate(() => {
      (window as never as { tbSetState: (s: unknown) => void }).tbSetState({
        tabs: [{ title: "X", active: true }],
        url: "https://x.com/",
        loading: true,
      });
    });
    expect(await page.$eval("[data-nav='reload']", (el) => el.className)).toContain("loading");
  });
});
