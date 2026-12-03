import assert from "node:assert/strict";
import { chromium } from "playwright";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(pathToFileURL(resolve("production/demo/index.html")).href);
  const videos = await page.locator("video").all();
  assert.equal(videos.length, 12);
  for (const video of videos) {
    await video.scrollIntoViewIfNeeded();
    const result = await video.evaluate(element => new Promise((resolve, reject) => {
      const start = performance.now();
      let callbacks = 0;
      let lastMediaTime = 0;
      let presentedFrames = 0;
      function frame(_, metadata) {
        callbacks++;
        lastMediaTime = metadata.mediaTime;
        presentedFrames = metadata.presentedFrames;
        element.requestVideoFrameCallback(frame);
      }
      element.playbackRate = 1;
      const timeout = setTimeout(() => reject(new Error("Playback timeout")), 14000);
      element.addEventListener("ended", () => {
        clearTimeout(timeout);
        resolve({ clip: new URL(element.src).pathname.split("/").at(-2),
          playbackRate: element.playbackRate, duration: element.duration,
          lastMediaTime, callbacks, presentedFrames, wallSeconds: (performance.now() - start) / 1000 });
      }, { once: true });
      element.requestVideoFrameCallback(frame);
      element.play().catch(reject);
    }));
    assert.ok(result.wallSeconds >= 8.8 && result.lastMediaTime >= 8.8);
    console.log(JSON.stringify(result));
  }
} finally {
  await browser.close();
}
