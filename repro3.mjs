import puppeteer from "puppeteer";
const browser = await puppeteer.launch({ headless: true, args: ["--disable-gpu"] });
const page = await browser.newPage();
await page.goto("file:///tmp/index.html", { waitUntil: "domcontentloaded" });
const cdp = await page.createCDPSession();
let n = 0;
cdp.on("Page.screencastFrame", async (ev) => {
  n++;
  await cdp.send("Page.screencastFrameAck", { sessionId: ev.sessionId }).catch(() => {});
});
await cdp.send("Page.startScreencast", { format: "png", everyNthFrame: 1 });
await new Promise(r => setTimeout(r, 3000));
console.log("frames with --disable-gpu:", n);
const shot = await page.screenshot({ type: "png" });
console.log("screenshot bytes:", shot.length);
await browser.close();
console.log("clean exit");
