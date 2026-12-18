import { chromium } from 'playwright';
import { execSync } from 'node:child_process';
let browser;
try { browser = await chromium.launch(); } catch {
  const exe = execSync("find ~/.cache/ms-playwright -name chrome -type f | head -1").toString().trim();
  browser = await chromium.launch({ executablePath: exe });
}
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto('http://localhost:5174/home', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(3000);
await page.screenshot({ path: '../docs/screenshots/home-desktop.png' });
await page.goto('http://localhost:5174/event/20', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(3000);
await page.screenshot({ path: '../docs/screenshots/event-details.png' });
await browser.close();
console.log('shots done');
