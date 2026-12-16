import { chromium } from 'playwright';
import { AxeBuilder } from '@axe-core/playwright';
import { execSync } from 'node:child_process';

const BASE = process.env.E2E_BASE_URL || 'http://localhost:5174';
const API = process.env.E2E_API_URL || 'http://127.0.0.1:8001/api/v1';
let browser;
try { browser = await chromium.launch(); } catch {
  const exe = execSync("find ~/.cache/ms-playwright -name chrome -type f | head -1").toString().trim();
  browser = await chromium.launch({ executablePath: exe });
}
async function login(email, pw) {
  const r = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: pw }) });
  if (!r.ok) throw new Error(`login ${email} ${r.status}`);
  const d = await r.json();
  return d;
}
// test accounts: attendee via register API, organizer seeded, admin promoted in prep step
const tokens = {
  attendee: await login('resp.attendee@example.com', 'StrongPass123!').catch(async () => {
    await fetch(`${API}/auth/register`, { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ full_name: 'Responsive Attendee', email: 'resp.attendee@example.com', password: 'StrongPass123!' }) });
    return login('resp.attendee@example.com', 'StrongPass123!');
  }),
  organizer: await login('demo.organizer@example.com', 'DemoOrganizer123!'),
  admin: await login('admin.test@example.com', 'StrongPass123!'),
};
const pages = [
  ['attendee', tokens.attendee, '/attendee', null],
  ['organizer', tokens.organizer, '/organizer', 'QR Scanner'],
  ['admin', tokens.admin, '/admin', 'User Management'],
];
const widths = [1920, 1440, 1024, 768, 390, 360];
const failures = [];
for (const w of widths) {
  for (const [role, tok, url, section] of pages) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 900 } });
    const page = await ctx.newPage();
    await page.goto(`${BASE}${url}`, { waitUntil: 'domcontentloaded' });
    await page.evaluate(([a, r]) => { localStorage.setItem('token', a); if (r) localStorage.setItem('refresh_token', r); }, [tok.access_token, tok.refresh_token]);
    await page.goto(`${BASE}${url}`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(2200);
    if (section) {
      await page.getByRole('button', { name: new RegExp(section, 'i') }).first().click().catch(() => {});
      await page.waitForTimeout(1200);
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
    const label = `${role} ${w}px${section ? ' /' + section : ''}`;
    console.log(`${overflow ? 'OVERFLOW' : 'OK      '} ${label}`);
    if (overflow) failures.push(label);
    await ctx.close();
  }
}
// Axe on authenticated pages (1440px)
for (const [role, tok, url, section] of pages) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(`${BASE}${url}`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(([a, r]) => { localStorage.setItem('token', a); if (r) localStorage.setItem('refresh_token', r); }, [tok.access_token, tok.refresh_token]);
  await page.goto(`${BASE}${url}`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2500);
  if (section) {
    await page.getByRole('button', { name: new RegExp(section, 'i') }).first().click().catch(() => {});
    await page.waitForTimeout(1500);
  }
  const results = await new AxeBuilder({ page }).analyze();
  const serious = results.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
  console.log(`axe ${role}${section ? '/' + section : ''}: violations=${results.violations.length} serious/critical=${serious.length} ${serious.map((v) => v.id).join(',')}`);
  for (const v of results.violations) console.log('  -', v.id, v.impact, JSON.stringify(v.nodes?.[0]?.html || '').slice(0, 160));
  if (serious.length) failures.push(`axe-${role}`);
  await ctx.close();
}
await browser.close();
console.log(failures.length ? `FAILURES: ${failures.join(' | ')}` : 'ALL RESPONSIVE + AXE CHECKS PASSED');
process.exit(failures.length ? 1 : 0);
