import { BrowserAdapter } from "./dist/browser.js";

const b = await BrowserAdapter.launch(800, 440);
let frames = 0;
await b.startScreencast(() => frames++);
await b.navigate("file:///tmp/index.html");
await new Promise(r => setTimeout(r, 3000));
console.log("frames before initChrome:", frames);

let chromeFrames = 0;
await b.initChrome(800, 40, () => {}, () => chromeFrames++);
const before = frames;
await new Promise(r => setTimeout(r, 3000));
console.log("chrome frames:", chromeFrames, "| content frames after initChrome:", frames - before);
await b.navigate("https://example.com/");
const b2 = frames;
await new Promise(r => setTimeout(r, 3000));
console.log("content frames after navigate:", frames - b2);
await b.closeAll();
