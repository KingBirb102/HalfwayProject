/**
 * tests/make-icons.cjs
 * Purpose: One-off script that turns public/assets/icon.svg into the PNG placeholder icons
 *          (192, 512, and the 180px iPhone home-screen icon). Needs Playwright (optional dev tool).
 * Run:     node tests/make-icons.cjs
 */
const { chromium } = require('playwright');
const fs = require('node:fs');

(async () => {
  const svg = fs.readFileSync('public/assets/icon.svg', 'utf8');
  const browser = await chromium.launch();
  for (const [name, size] of [['icon-192.png', 192], ['icon-512.png', 512], ['apple-touch-icon.png', 180]]) {
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    await page.setContent(`<body style="margin:0">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body>`);
    await page.screenshot({ path: `public/assets/${name}` });
    await page.close();
  }
  await browser.close();
  console.log('icons written');
})();
