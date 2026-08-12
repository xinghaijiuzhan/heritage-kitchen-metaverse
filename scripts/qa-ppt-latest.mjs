import { chromium } from 'playwright-core';

const browser = await chromium.launch({
  executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: true,
  args: ['--disable-gpu', '--no-first-run']
});

async function ready(page) {
  await page.goto('http://127.0.0.1:5173/?qa=1', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => document.querySelector('#loading')?.classList.contains('done'), null, { timeout: 60000 });
  await page.waitForTimeout(1200);
}

const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
await ready(page);
await page.screenshot({ path: 'qa-latest-overview.png' });

await page.locator('#roofBtn').click();
await page.waitForTimeout(300);
await page.screenshot({ path: 'qa-latest-roof.png' });
await page.locator('#roofBtn').click();

await page.evaluate(() => window.__exhibitTest.selectRecord('fillings'));
await page.waitForTimeout(250);
await page.screenshot({ path: 'qa-latest-material.png' });
await page.locator('#closeDetail').click();

await page.locator('#cookBtn').click();
await page.locator('[data-guide="biluo"]').click();
await page.locator('[data-cook-view="workshop"]').click();
await page.waitForTimeout(900);
await page.evaluate(() => window.__exhibitTest.selectCooking('bench'));
await page.waitForTimeout(250);
await page.screenshot({ path: 'qa-latest-utensil-action.png' });

await page.evaluate(() => {
  window.__exhibitTest.selectCooking('flour');
  window.__exhibitTest.selectCooking('water');
  window.__exhibitTest.selectCooking('fillings');
  window.__exhibitTest.selectCooking('bench');
  window.__exhibitTest.perform('mix');
  window.__exhibitTest.perform('flatten');
  window.__exhibitTest.perform('fill');
});
await page.waitForTimeout(350);
await page.screenshot({ path: 'qa-latest-making.png' });

await page.evaluate(() => {
  window.__exhibitTest.selectCooking('steamer');
  window.__exhibitTest.perform('steam');
});
await page.waitForTimeout(350);
await page.locator('#finishCooking').click();
await page.waitForTimeout(500);
await page.screenshot({ path: 'qa-latest-result.png' });

const roam = await browser.newPage({ viewport: { width: 1600, height: 900 } });
await ready(roam);
await roam.locator('#walkBtn').click();
await roam.waitForTimeout(900);
await roam.screenshot({ path: 'qa-latest-roam.png' });

const mobile = await browser.newPage({ viewport: { width: 430, height: 900 }, deviceScaleFactor: 1 });
await ready(mobile);
await mobile.screenshot({ path: 'qa-latest-mobile.png' });

console.log(JSON.stringify({ ok: true, files: [
  'qa-latest-overview.png', 'qa-latest-roof.png', 'qa-latest-material.png',
  'qa-latest-utensil-action.png', 'qa-latest-making.png', 'qa-latest-result.png',
  'qa-latest-roam.png', 'qa-latest-mobile.png'
] }, null, 2));
await browser.close();
