import { chromium } from 'playwright-core';

const browser = await chromium.launch({
  executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: true,
  args: ['--disable-gpu', '--no-first-run']
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', error => errors.push(error.message));
page.on('console', message => {
  if (message.type() === 'error') errors.push(message.text());
});

await page.goto('http://127.0.0.1:5173/?qa=1', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction(() => document.querySelector('#loading')?.classList.contains('done'), null, { timeout: 60000 });
const before = await page.evaluate(() => window.__exhibitTest.metrics());
await page.waitForTimeout(2000);
const after = await page.evaluate(() => window.__exhibitTest.metrics());

await page.locator('#cookBtn').click();
await page.locator('[data-guide="biluo"]').click();
await page.locator('[data-cook-view="workshop"]').click();
await page.waitForTimeout(1300);
const markerTexts = await page.locator('.utensil-marker:visible').allTextContents();
await page.locator('[data-utensil-marker="wok"]').click();
const selected = await page.locator('#selectedUtensil').textContent();
await page.screenshot({ path: 'qa-utensil-markers.png' });

await page.locator('#closeCook').click();
await page.evaluate(() => window.__exhibitTest.selectRecord('fillings'));
await page.waitForTimeout(150);
const galleryCount = await page.locator('#detailGallery img').count();
const gallerySources = await page.locator('#detailGallery img').evaluateAll(items => items.map(item => item.getAttribute('src')));
await page.screenshot({ path: 'qa-raw-material-gallery.png' });

console.log(JSON.stringify({
  pixelRatio: after.pixelRatio,
  shadows: after.shadows,
  renderedFramesIn2s: after.renderedFrameCount - before.renderedFrameCount,
  markerTexts,
  selected,
  galleryCount,
  gallerySources,
  errors
}, null, 2));
await browser.close();
