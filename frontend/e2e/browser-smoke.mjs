import { chromium } from 'playwright';

const base = process.env.E2E_BASE_URL || 'http://localhost:5173';
const results = [];
let browser;
try {
  browser = await chromium.launch();
} catch {
  // Fallback to the other downloaded Chromium build if versions differ.
  const { execSync } = await import('node:child_process');
  const exe = execSync("find ~/.cache/ms-playwright -name chrome -type f | head -1").toString().trim();
  browser = await chromium.launch({ executablePath: exe });
}
async function check(name, url, viewport) {
  const page = await browser.newPage({ viewport });
  const errors = [];
  const failed = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 160)); });
  page.on('pageerror', (e) => errors.push(`pageerror: ${String(e).slice(0, 160)}`));
  page.on('requestfailed', (r) => failed.push(`${r.url().slice(0, 100)} ${r.failure()?.errorText || ''}`));
  page.on('response', (r) => { if (r.status() >= 400) failed.push(`${r.status()} ${r.url().slice(0, 110)}`); });
  let title = '';
  try {
    await page.goto(`${base}${url}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(2500);
    title = await page.title();
  } catch (e) {
    errors.push(`goto: ${String(e).slice(0, 160)}`);
  }
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1).catch(() => null);
  const bodyText = (await page.textContent('body').catch(() => '')) || '';
  results.push({ name, url, viewport: `${viewport.width}x${viewport.height}`, title, overflowX: overflow, textStart: bodyText.replace(/\s+/g, ' ').slice(0, 90), errors: [...new Set(errors)].slice(0, 4), failed: [...new Set(failed)].slice(0, 6) });
  await page.screenshot({ path: `/tmp/opencode/shot-${name}.png`, fullPage: false }).catch(() => {});
  await page.close();
}
await check('home-desktop', '/', { width: 1440, height: 900 });
await check('home-mobile', '/', { width: 390, height: 844 });
await check('explore', '/explore', { width: 1440, height: 900 });
await check('event-detail', '/event/20', { width: 1440, height: 900 });
await check('login', '/login', { width: 390, height: 844 });
await check('register', '/register', { width: 390, height: 844 });
await check('forgot', '/forgot-password', { width: 390, height: 844 });

// Unknown route must render the 404 page (not a blank screen or redirect loop).
{
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 160)));
  await page.goto(`${base}/this-route-does-not-exist`, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(2000);
  const body = ((await page.textContent('body').catch(() => '')) || '').toLowerCase();
  results.push({
    name: 'not-found-404',
    url: '/this-route-does-not-exist',
    viewport: '390x844',
    overflowX: false,
    textStart: body.replace(/\s+/g, ' ').slice(0, 90),
    errors,
    failed: [],
    pass: body.includes('404') && body.includes('page not found'),
  });
  await page.close();
}
console.log(JSON.stringify(results, null, 1));
await browser.close();
