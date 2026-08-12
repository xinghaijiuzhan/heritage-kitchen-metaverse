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
await page.locator('#cookBtn').click();
const goalCount = await page.locator('[data-guide]').count();
await page.locator('[data-guide="biluo"]').click();

const firstPrompt = await page.locator('#nextStepText').textContent();
const actionsInitiallyEnabled = await page.locator('[data-method]:enabled').count();
await page.evaluate(() => {
  window.__exhibitTest.selectCooking('flour');
  window.__exhibitTest.selectCooking('water');
  window.__exhibitTest.selectCooking('fillings');
});
const afterIngredients = await page.locator('#nextStepText').textContent();

await page.evaluate(() => window.__exhibitTest.selectCooking('bench'));
const mixEnabled = await page.locator('[data-method="mix"]').isEnabled();
const enabledAfterBench = await page.locator('[data-method]:enabled').count();
await page.evaluate(() => {
  window.__exhibitTest.perform('mix');
  window.__exhibitTest.perform('flatten');
  window.__exhibitTest.perform('fill');
});
const branchPrompt = await page.locator('#nextStepText').textContent();
await page.screenshot({ path: 'qa-guided-biluo-branch.png' });

await page.evaluate(() => window.__exhibitTest.selectCooking('steamer'));
const steamEnabled = await page.locator('[data-method="steam"]').isEnabled();
const bakeEnabled = await page.locator('[data-method="bake"]').isEnabled();
await page.evaluate(() => window.__exhibitTest.perform('steam'));
const completedSteps = await page.locator('.guide-step.done').count();
const finishEnabled = await page.locator('#finishCooking').isEnabled();
await page.locator('#finishCooking').click();
const resultTitle = await page.locator('#cookTitle').textContent();
await page.screenshot({ path: 'qa-guided-biluo-complete.png' });

console.log(JSON.stringify({
  goalCount,
  firstPrompt,
  actionsInitiallyEnabled,
  afterIngredients,
  mixEnabled,
  enabledAfterBench,
  branchPrompt,
  steamEnabled,
  bakeEnabled,
  completedSteps,
  finishEnabled,
  resultTitle,
  errors
}, null, 2));
await browser.close();
