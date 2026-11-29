import { chromium } from "playwright";
import { pathToFileURL } from "node:url";

export async function inspectLayout(file, platform) {
  const browser = await chromium.launch({
    executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || undefined,
    args: ["--disable-gpu"]
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
    await page.goto(pathToFileURL(file).href);
    await page.evaluate(() => document.fonts.ready.then(() => true));
    return await page.evaluate(bottom => {
      const margin = { top: 130, left: 96, right: 984, bottom };
      const findings = [];
      const overlap = (a, b) => a.x < b.right && a.right > b.x && a.y < b.bottom && a.bottom > b.y;
      for (const scene of document.querySelectorAll("section")) {
        for (const element of scene.querySelectorAll("h1,h2,p,.mast,.citation,.eyebrow,.lane b,.timeband span,.stat span")) {
          const range = document.createRange();
          range.selectNodeContents(element);
          for (const rect of range.getClientRects()) {
            if (rect.left < margin.left - 1 || rect.right > margin.right + 1 ||
                rect.top < margin.top || rect.bottom > margin.bottom) {
              findings.push({ scene: scene.id, category: "clipping", element: element.textContent,
                repair: "Reflow or reposition this text inside the platform title-safe area." });
              break;
            }
          }
        }
        const foreground = [...scene.querySelectorAll(".mast,.eyebrow,h1,.result,.lanes,.stats,.timeband,.bottom,.lower,.picture")];
        for (const [i, a] of foreground.entries()) {
          for (const b of foreground.slice(i + 1)) {
            if (a.contains(b) || b.contains(a)) continue;
            if (overlap(a.getBoundingClientRect(), b.getBoundingClientRect())) findings.push({
              scene: scene.id, category: "clipping", element: [a.className || a.tagName, b.className || b.tagName],
              repair: "Adjust the layout so these two regions do not overlap."
            });
          }
        }
      }
      return { viewport: [1080, 1920], margin, findings };
    }, platform === "tiktok" ? 1685 : 1720);
  } finally {
    await browser.close();
  }
}
