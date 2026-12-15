import { chromium } from 'playwright';
import { execSync } from 'node:child_process';
let browser;
try { browser = await chromium.launch(); } catch {
  const exe = execSync("find ~/.cache/ms-playwright -name chrome -type f | head -1").toString().trim();
  browser = await chromium.launch({ executablePath: exe });
}
const page = await browser.newPage();
await page.goto('http://localhost:5174/verify-email');
await page.waitForTimeout(1500);
console.log('no-token:', (await page.textContent('body')).includes('No verification token'));
await page.goto('http://localhost:5174/verify-email?token=bogus.token.value');
await page.waitForTimeout(2500);
console.log('bogus-token:', (await page.textContent('body')).includes('invalid or has expired'));
await browser.close();
