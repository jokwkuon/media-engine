import assert from "node:assert/strict";
import { chromium } from "playwright";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(pathToFileURL(resolve("production/demo/index.html")).href);
  const videos = page.locator("video");
  assert.equal(await videos.count(), 12);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  for (const video of await videos.all()) {
    const result = await video.evaluate(async element => {
      const metadata = new Promise((resolve, reject) => {
        element.addEventListener("loadeddata", resolve, { once: true });
        element.addEventListener("error", () => reject(new Error(element.error?.message)), { once: true });
        setTimeout(() => reject(new Error("Media load timed out")), 10000);
      });
      element.load();
      await metadata;
      return { src: new URL(element.src).pathname.split("/").at(-2), width: element.videoWidth,
        height: element.videoHeight, duration: element.duration };
    });
    assert.equal(result.width, 1080);
    assert.equal(result.height, 1920);
    assert.ok(Math.abs(result.duration - 9) < 0.15);
    console.log(JSON.stringify(result));
  }
} finally {
  await browser.close();
}
