const { chromium } = require('../../../node_modules/playwright');
const { pathToFileURL } = require('node:url');
const { dirname, resolve } = require('node:path');
const { writeFile } = require('node:fs/promises');

async function review(file, browser) {
  const html = resolve(dirname(file), 'playback-local.html');
  await writeFile(html, '<!doctype html><meta charset="utf-8"><video playsinline preload="auto" controls></video>');
  const page = await browser.newPage({ viewport: { width: 400, height: 720 } });
  await page.goto(pathToFileURL(html).href);
  const start = Date.now();
  const result = await page.evaluate(async (src) => {
    const video = document.querySelector('video');
    video.src = src;
    video.playbackRate = 1;
    video.muted = true;
    let lastFrame = null;
    function observe(_now, metadata) {
      lastFrame = metadata;
      if (!video.ended) video.requestVideoFrameCallback(observe);
    }
    video.requestVideoFrameCallback(observe);
    const done = new Promise((resolve, reject) => {
      video.addEventListener('ended', resolve, { once: true });
      video.addEventListener('error', () => reject(new Error(video.error.message)), { once: true });
      setTimeout(() => reject(new Error('Playback did not finish in 45 seconds')), 45000);
    });
    await Promise.all([video.play(), done]);
    return { width: video.videoWidth, height: video.videoHeight, duration: video.duration,
      playbackRate: video.playbackRate, ended: video.ended, lastFrame,
      decoded: video.getVideoPlaybackQuality().totalVideoFrames,
      dropped: video.getVideoPlaybackQuality().droppedVideoFrames };
  }, pathToFileURL(file).href);
  await page.close();
  return { file, ...result, playbackWallSeconds: (Date.now()-start)/1000 };
}

(async () => {
  const browser = await chromium.launch({ args: ['--allow-file-access-from-files'] });
  try {
    for (const file of process.argv.slice(2)) {
      process.stdout.write(JSON.stringify(await review(resolve(file), browser)) + '\n');
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
