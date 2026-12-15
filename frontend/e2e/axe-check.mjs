import { chromium } from 'playwright';
import { AxeBuilder } from '@axe-core/playwright';
import { execSync } from 'node:child_process';

const BASE = 'http://localhost:5174';
let browser;
try { browser = await chromium.launch(); } catch {
  const exe = execSync("find ~/.cache/ms-playwright -name chrome -type f | head -1").toString().trim();
  browser = await chromium.launch({ executablePath: exe });
}
const pages = [
  ['home', '/'],
  ['explore', '/explore'],
  ['event', '/event/20'],
  ['login', '/login'],
];
for (const [name, url] of pages) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(`${BASE}${url}`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2200);
  const results = await new AxeBuilder({ page }).analyze();
  const serious = results.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
  console.log(`${name}: violations=${results.violations.length} serious/critical=${serious.length} ${serious.map((v) => v.id).join(',')}`);
  for (const v of results.violations) console.log('  -', v.id, v.impact, JSON.stringify(v.nodes?.[0]?.html || '').slice(0, 200));
  await ctx.close();
}
await browser.close();
