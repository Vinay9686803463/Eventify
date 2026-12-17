import { chromium } from 'playwright';
import { AxeBuilder } from '@axe-core/playwright';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const BASE = process.env.E2E_BASE_URL || 'http://localhost:5174';
const API = process.env.E2E_API_URL || 'http://127.0.0.1:8001/api/v1';
const scannerOnly = process.argv.includes('--scanner');
const launch = { executablePath: process.env.E2E_CHROMIUM_PATH };
if (scannerOnly) {
  if (![process.env.E2E_BASE_URL, process.env.E2E_API_URL].every(url => url && new URL(url).hostname === '127.0.0.1')
      || !process.env.E2E_ORGANIZER_FILE) {
    throw new Error('Scanner checks require loopback E2E_BASE_URL, E2E_API_URL and a private E2E_ORGANIZER_FILE');
  }
  launch.args = ['--use-fake-device-for-media-stream'];
  launch.chromiumSandbox = true;
}
let browser;
try { browser = await chromium.launch(launch); } catch {
  const exe = execSync("find ~/.cache/ms-playwright -name chrome -type f | head -1").toString().trim();
  browser = await chromium.launch({ ...launch, executablePath: exe });
}
async function login(email, pw) {
  const r = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: pw }) });
  if (!r.ok) throw new Error(`Test login failed: ${r.status}`);
  const d = await r.json();
  return d;
}
async function openSection(page, section) {
  const menu = page.getByRole('button', { name: 'Open menu', exact: true });
  await page.locator('.db-nav').waitFor({ state: 'attached' });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('button', { name: section, exact: true }).click();
  await page.locator('.db-overlay').waitFor({ state: 'hidden' });
  await page.locator(section === 'QR Scanner' ? '#scan-event' : '.db-panel-title').first().waitFor();
}
if (![BASE, API].every(url => new URL(url).hostname === '127.0.0.1')) throw new Error('Use the isolated harness');
const fixture = JSON.parse(readFileSync(process.env.E2E_FIXTURE_PATH, 'utf8'));
const tokens = scannerOnly ? {
  organizer: await login(...readFileSync(process.env.E2E_ORGANIZER_FILE, 'utf8').trim().split(/\r?\n/)),
} : {
  attendee: await login(...fixture.attendee),
  organizer: await login(...fixture.organizer),
  admin: await login(...fixture.admin),
};
const pages = [
  ['attendee', tokens.attendee, '/attendee', null],
  ['organizer', tokens.organizer, '/organizer', 'QR Scanner'],
  ['admin', tokens.admin, '/admin', 'User Management'],
].filter(([, token]) => token);
const widths = [1920, 1440, 1024, 768, 390, 360];
const failures = [];
function monitor(page, role) {
  page.on('pageerror', error => failures.push(`browser error: ${role} ${error.name}`));
  page.on('console', m => { if (m.type() === 'error') failures.push(`console error: ${role}`); });
  page.on('response', r => { if (r.status() >= 400) failures.push(`HTTP ${r.status()}: ${role}`); });
  page.on('requestfailed', r => { if (r.failure()?.errorText !== 'net::ERR_ABORTED') failures.push(`network error: ${role}`); });
}
for (const w of widths) {
  for (const [role, tok, url, section] of pages) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 900 } });
    const page = await ctx.newPage();
    monitor(page, `${role} ${w}px`);
    await page.goto(`${BASE}${url}`, { waitUntil: 'domcontentloaded' });
    await page.evaluate(([a, r]) => { localStorage.setItem('token', a); if (r) localStorage.setItem('refresh_token', r); }, [tok.access_token, tok.refresh_token]);
    await page.goto(`${BASE}${url}`, { waitUntil: 'domcontentloaded' });
    if (section) await openSection(page, section);
    else await page.locator('.db-stats-grid').waitFor();
    if (scannerOnly) {
      await ctx.grantPermissions(['camera'], { origin: BASE });
      // The simulated camera has a single sensor. Check the requested facing
      // modes as well as whether the outgoing stream was actually released.
      await page.evaluate(() => {
        const devices = navigator.mediaDevices;
        const getStream = devices.getUserMedia.bind(devices);
        window.cameraRequests = [];
        devices.getUserMedia = async (constraints) => {
          const mode = constraints.video?.facingMode;
          const stream = await getStream(constraints);
          window.cameraRequests.push({ mode: mode?.ideal ?? mode, track: stream.getVideoTracks()[0] });
          return stream;
        };
      });
      await page.getByRole('button', { name: 'Start Camera' }).click();
      // A live track alone is insufficient: a hidden reader produces a 0x0 video/canvas.
      await page.waitForFunction(() => {
        const video = document.querySelector('#qr-reader video');
        const canvas = document.querySelector('#qr-reader canvas');
        return video?.clientWidth > 0 && video.clientHeight > 0 && canvas?.width > 0 && canvas.height > 0;
      }, null, { timeout: 8000 });
      const result = await new AxeBuilder({ page }).analyze();
      console.log(`axe streaming ${w}px: ${result.violations.length} violations`);
      for (const v of result.violations) failures.push(`${w}px: ${v.id}`);
      const clipped = await page.locator('#qr-reader').evaluate(reader =>
        reader.scrollWidth > reader.clientWidth + 1 ||
        reader.closest('.db-panel-body').scrollWidth > reader.closest('.db-panel-body').clientWidth + 1);
      if (clipped) failures.push(`clipped camera: ${w}px`);
      for (const [name, count] of [['Use front camera', 2], ['Use rear camera', 3]]) {
        await page.getByRole('button', { name }).click();
        await page.waitForFunction(n => {
          const streams = window.cameraRequests;
          const video = document.querySelector('#qr-reader video');
          return streams.length === n && streams[n - 2].track.readyState === 'ended'
            && video?.srcObject?.getVideoTracks()[0] === streams[n - 1].track && video.videoWidth > 0;
        }, count, { timeout: 8000 });
      }
      const modes = await page.evaluate(() => window.cameraRequests.map(s => s.mode).join(','));
      if (modes !== 'environment,user,environment') failures.push(`switch camera ${w}px: ${modes}`);
      await page.getByRole('button', { name: 'Stop Camera' }).click();
      const released = () => page.waitForFunction(() => window.cameraRequests.every(s => s.track.readyState === 'ended')
        && !document.querySelector('#qr-reader video'), null, { timeout: 8000 });
      await released();
      if (w === 360) {
        for (const action of ['pagehide', 'navigate']) {
          await page.getByRole('button', { name: 'Start Camera' }).click();
          await page.getByRole('button', { name: 'Stop Camera' }).waitFor();
          if (action === 'pagehide') await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
          else await openSection(page, 'My Events');
          await released();
        }
      }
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
  monitor(page, role);
  await page.goto(`${BASE}${url}`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(([a, r]) => { localStorage.setItem('token', a); if (r) localStorage.setItem('refresh_token', r); }, [tok.access_token, tok.refresh_token]);
  await page.goto(`${BASE}${url}`, { waitUntil: 'domcontentloaded' });
  if (section) await openSection(page, section);
  else await page.locator('.db-stats-grid').waitFor();
  const results = await new AxeBuilder({ page }).analyze();
  const serious = results.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
  console.log(`axe ${role}${section ? '/' + section : ''}: violations=${results.violations.length} serious/critical=${serious.length} ${serious.map((v) => v.id).join(',')}`);
  for (const v of results.violations) console.log('  -', v.id, v.impact, JSON.stringify(v.nodes?.[0]?.html || '').slice(0, 160));
  if (results.violations.length) failures.push(`axe-${role}`);
  await ctx.close();
}
await browser.close();
console.log(failures.length ? `FAILURES: ${failures.join(' | ')}` : 'ALL RESPONSIVE + AXE CHECKS PASSED');
process.exit(failures.length ? 1 : 0);
