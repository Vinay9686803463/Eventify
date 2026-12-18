import { chromium } from 'playwright';
import { AxeBuilder } from '@axe-core/playwright';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const BASE = process.env.E2E_BASE_URL || 'http://localhost:5174';
if (new URL(BASE).hostname !== '127.0.0.1') throw new Error('Use the isolated harness');
const fixture = JSON.parse(readFileSync(process.env.E2E_FIXTURE_PATH, 'utf8'));
let browser;
try { browser = await chromium.launch({ executablePath: process.env.E2E_CHROMIUM_PATH, chromiumSandbox: true }); } catch {
  const exe = execSync("find ~/.cache/ms-playwright -name chrome -type f | head -1").toString().trim();
  browser = await chromium.launch({ executablePath: exe });
}

let scans = 0;
async function scan(page, name, url) {
  await page.goto(`${BASE}${url}`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2500);
  if (new URL(page.url()).pathname !== url || !(await page.locator('main h1').count())) throw new Error(`${name}: incorrect destination`);
  const results = await new AxeBuilder({ page }).analyze();
  scans++;
  if (results.violations.length) process.exitCode = 1;
  const serious = results.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
  console.log(`${name}: violations=${results.violations.length} serious/critical=${serious.length} ${serious.map((v) => v.id).join(',')}`);
  for (const v of results.violations) console.log('  -', v.id, v.impact, JSON.stringify(v.nodes?.[0]?.html || '').slice(0, 200));
  return results.violations.length;
}

// Public pages
for (const [name, url] of [
  ['home', '/home'],
  ['explore', '/explore'],
  ['event', `/event/${process.env.E2E_EVENT_ID || 20}`],
  ['login', '/login'],
  ['not-found (404)', '/this-route-does-not-exist'],
]) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await scan(page, name, url);
  await ctx.close();
}

async function login(page, email, password) {
  await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  // Already authenticated (auto-login after register) → PublicOnly redirects away.
  if (!page.url().includes('/login')) return;
  await page.getByLabel(/Email address/i).fill(email);
  await page.getByLabel(/^Password$/i).fill(password);
  await page.getByRole('button', { name: /sign in/i }).click();
  await page.waitForTimeout(3000);
}

// Authenticated portals (role-based dashboards)
const portals = [
  ['attendee dashboard', 'axe.attendee@example.com', 'StrongPass123!', '/attendee'],
  ['attendee profile', 'axe.attendee@example.com', 'StrongPass123!', '/attendee/profile'],
  ['organizer dashboard', ...fixture.organizer, '/organizer'],
  ['admin dashboard', ...fixture.admin, '/admin'],
];
for (const [name, email, password, url] of portals) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  // Register the axe attendee once; ignore failure if it already exists.
  if (name === 'attendee dashboard') {
    await page.goto(`${BASE}/register`, { waitUntil: 'domcontentloaded' });
    try {
      await page.getByLabel(/Full name/i).fill('Axe Attendee');
      await page.getByLabel(/Email address/i).fill(email);
      await page.getByLabel(/^Password$/i).fill(password);
      await page.getByLabel(/Confirm password/i).fill(password);
      await page.getByRole('button', { name: /create account/i }).click();
      await page.waitForTimeout(2500);
    } catch { /* already registered in an earlier run */ }
  }
  await login(page, email, password);
  const onPortal = !page.url().includes('/login');
  if (!onPortal) throw new Error(`${name}: login failed`);
  await scan(page, name, url);
  await ctx.close();
}

await browser.close();
console.log(`${scans} axe scans`);
