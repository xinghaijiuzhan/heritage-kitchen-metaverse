import { chromium } from 'playwright-core';

const browser = await chromium.launch({
  executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: true,
  args: ['--disable-gpu', '--no-first-run']
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('console', message => {
  if (message.type() === 'error') errors.push(`console: ${message.text()}`);
});
page.on('pageerror', error => errors.push(`page: ${error.message}`));

await page.goto('http://127.0.0.1:5173/?qa=1', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction(() => document.querySelector('#loading')?.classList.contains('done'), null, { timeout: 60000 });
await page.screenshot({ path: 'qa-overview.png' });
await page.locator('#roofBtn').click();
await page.waitForTimeout(250);
await page.screenshot({ path: 'qa-roof.png' });
await page.locator('#roofBtn').click();

await page.locator('[data-view="workshop"]').click();
await page.waitForTimeout(1100);
const wokPoint = await page.evaluate(() => window.__exhibitTest.screenPoint('wok'));
await page.mouse.move(wokPoint.x, wokPoint.y);
await page.waitForTimeout(100);
const hoverCursor = await page.locator('#scene').evaluate(element => getComputedStyle(element).cursor);
const hoverHint = await page.locator('#hoverHint').textContent();
await page.evaluate(() => window.__exhibitTest.selectRecord('wok'));
await page.waitForTimeout(250);
await page.screenshot({ path: 'qa-wok-highlight.png' });
const detailVisible = await page.locator('#detail').isVisible();
const detailTitle = detailVisible ? await page.locator('#detailTitle').textContent() : null;
if (detailVisible) {
  await page.locator('#closeDetail').click();
}

await page.locator('#cookBtn').click();
await page.locator('[data-guide="biluo"]').click();
await page.waitForTimeout(1100);
await page.evaluate(() => {
  window.__exhibitTest.selectCooking('flour');
  window.__exhibitTest.selectCooking('water');
  window.__exhibitTest.selectCooking('fillings');
  window.__exhibitTest.selectCooking('bench');
  window.__exhibitTest.perform('mix');
  window.__exhibitTest.perform('flatten');
  window.__exhibitTest.perform('fill');
  window.__exhibitTest.selectCooking('steamer');
  window.__exhibitTest.perform('steam');
  window.__exhibitTest.finish();
});
const collectedCount = await page.locator('#ingredientProgress .ingredient-chip').count();
const cookingTitle = await page.locator('#cookTitle').textContent();
const cookingLog = await page.locator('#actionLog').textContent();
const cookingComplete = cookingTitle.includes('毕罗') && cookingLog.includes('和面') && cookingLog.includes('蒸制');
await page.screenshot({ path: 'qa-free-cooking-biluo.png' });

await page.locator('#changeGuide').click();
await page.locator('[data-guide="sushan"]').click();
await page.evaluate(() => {
  window.__exhibitTest.selectCooking('dairy');
  window.__exhibitTest.selectCooking('sweetener');
  window.__exhibitTest.selectCooking('ice');
  window.__exhibitTest.selectCooking('flowers');
  window.__exhibitTest.selectCooking('wok');
  window.__exhibitTest.perform('soften');
  window.__exhibitTest.selectCooking('bench');
  window.__exhibitTest.perform('shape');
  window.__exhibitTest.perform('garnish');
  window.__exhibitTest.selectCooking('vat');
  window.__exhibitTest.perform('chill');
  window.__exhibitTest.finish();
});
const petalIngredient = (await page.locator('#ingredientProgress').textContent()).includes('食用玫瑰花瓣');
const dessertTitle = await page.locator('#cookTitle').textContent();
const dessertComplete = dessertTitle.includes('玫瑰蜜酥山');
await page.screenshot({ path: 'qa-free-cooking-sushan.png' });
await page.locator('#closeCook').click();
const status = await page.locator('#statusText').textContent();

console.log(JSON.stringify({ status, hoverCursor, hoverHint, detailVisible, detailTitle, collectedCount, cookingTitle, cookingComplete, petalIngredient, dessertTitle, dessertComplete, errors }, null, 2));
await browser.close();
