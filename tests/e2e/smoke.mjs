import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const baseUrl = (process.env.E2E_URL || 'http://127.0.0.1:4173/').replace(//?$/, '/');
const checkLiveApi = process.env.E2E_CHECK_API === '1';
const artifactDir = 'e2e-artifacts';
mkdirSync(artifactDir, { recursive: true });

const pageErrors = [];
const consoleErrors = [];

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const page = await context.newPage();

page.on('pageerror', err => {
  pageErrors.push(err.message || String(err));
});

page.on('console', msg => {
  if (msg.type() !== 'error') return;
  const text = msg.text();
  // Local static vite preview does not mount the Cloudflare Worker /api/* endpoints.
  if (!checkLiveApi && (//api//.test(text) || /Failed to load resource: the server responded with a status of 404/.test(text))) {
    return;
  }
  consoleErrors.push(text);
});

try {
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 30_000 });

  const arena = page.locator('#arena');
  await arena.waitFor({ state: 'visible', timeout: 15_000 });
  const box = await arena.boundingBox();
  if (!box || box.width < 300 || box.height < 200) {
    throw new Error(`Invalid #arena canvas bounds: ${JSON.stringify(box)}`);
  }

  // Start screen -> Lobby -> Brief -> Deploy
  await page.locator('#start').waitFor({ state: 'visible', timeout: 15_000 });
  await page.locator('#enter-lobby').click();

  await page.locator('#menu').waitFor({ state: 'visible', timeout: 10_000 });
  await page.locator('#begin').click();

  await page.locator('#brief').waitFor({ state: 'visible', timeout: 10_000 });
  await page.locator('#deploy').click();

  // Active gameplay HUD visible
  await page.locator('#hud').waitFor({ state: 'visible', timeout: 10_000 });
  await page.waitForTimeout(400);

  // Move and fire briefly in the real game loop
  await page.mouse.move(box.x + box.width * 0.65, box.y + box.height * 0.45);
  await page.keyboard.down('KeyD');
  await page.keyboard.down('KeyW');
  await page.mouse.down();
  await page.waitForTimeout(350);
  await page.mouse.up();
  await page.keyboard.up('KeyW');
  await page.keyboard.up('KeyD');

  await page.screenshot({ path: `${artifactDir}/playtest.png` });

  // Pause flow
  await page.keyboard.press('Escape');
  await page.locator('#pause').waitFor({ state: 'visible', timeout: 5_000 });

  if (checkLiveApi) {
    const apiResults = await page.evaluate(async () => {
      const check = async path => {
        const res = await fetch(path, { cache: 'no-store' });
        return { path, status: res.status, ok: res.ok };
      };
      return Promise.all([check('/api/announcements'), check('/api/push/key')]);
    });
    for (const r of apiResults) {
      if (!r.ok) throw new Error(`Live API check failed for ${r.path}: HTTP ${r.status}`);
    }
    console.log('Live API checks passed:', JSON.stringify(apiResults));
  }

  if (pageErrors.length > 0 || consoleErrors.length > 0) {
    throw new Error(`Runtime errors detected. pageErrors=${JSON.stringify(pageErrors)} consoleErrors=${JSON.stringify(consoleErrors)}`);
  }

  console.log(`E2E smoke passed against ${baseUrl} (canvas ${Math.round(box.width)}x${Math.round(box.height)})`);
} catch (err) {
  await page.screenshot({ path: `${artifactDir}/failure.png` }).catch(() => undefined);
  throw err;
} finally {
  await browser.close();
}
