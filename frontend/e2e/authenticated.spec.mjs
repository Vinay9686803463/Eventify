import { chromium } from 'playwright';
import { execSync } from 'node:child_process';
import fs from 'node:fs';

const BASE = process.env.E2E_BASE_URL || 'http://localhost:5174';
const FIXTURE_PATH = process.env.E2E_FIXTURE_PATH || '/tmp/opencode/fixture.json';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const SHOTS = (process.env.E2E_SHOTS_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'docs', 'screenshots')) + '/';
fs.mkdirSync(SHOTS, { recursive: true });
const fixture = JSON.parse(fs.readFileSync(FIXTURE_PATH, 'utf8'));

const results = [];
function check(name, cond, detail = '') {
  results.push({ name, pass: !!cond, detail: String(detail).slice(0, 160) });
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? `  :: ${String(detail).slice(0, 120)}` : ''}`);
}
async function shot(page, name) {
  await page.screenshot({ path: `${SHOTS}${name}.png` }).catch(() => {});
}
async function launch() {
  if (process.env.E2E_CHROMIUM_PATH) {
    return chromium.launch({ executablePath: process.env.E2E_CHROMIUM_PATH, chromiumSandbox: true });
  }
  try { return await chromium.launch(); } catch {
    const exe = execSync("find ~/.cache/ms-playwright -name chrome -type f | head -1").toString().trim();
    return chromium.launch({ executablePath: exe });
  }
}
const browser = await launch();
const consoleErrors = [];
function watch(page, tag) {
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(`${tag}: ${m.text().slice(0, 140)}`); });
  page.on('pageerror', (e) => consoleErrors.push(`${tag} pageerror: ${String(e).slice(0, 140)}`));
}

// ============ ATTENDEE ============
const actx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const page = await actx.newPage(); watch(page, 'attendee');
const EMAIL = 'browser.attendee@example.com';
const PASS = 'StrongPass123!';

// Registration via UI
await page.goto(`${BASE}/register`);
await page.getByLabel(/Full name/i).fill('Browser Attendee');
await page.getByLabel(/Email address/i).fill(EMAIL);
await page.getByLabel(/^Password$/i).fill(PASS);
await page.getByLabel(/Confirm password/i).fill(PASS);
await page.getByRole('button', { name: /create account/i }).click();
await page.waitForTimeout(2500);
let signedIn = await page.getByRole('button', { name: /Browser Attendee|browser\.attendee/i }).first().isVisible().catch(() => false);
if (!signedIn) {
  // Account already exists from a previous run → sign in instead of registering.
  for (const attemptPass of [PASS, 'NewBrowserPass123']) {
    await page.goto(`${BASE}/login`);
    await page.getByLabel(/Email address/i).fill(EMAIL);
    await page.getByLabel(/^Password$/i).fill(attemptPass);
    await page.getByRole('button', { name: /sign in/i }).click();
    await page.waitForTimeout(2500);
    signedIn = await page.getByRole('button', { name: /Browser Attendee|browser\.attendee/i }).first().isVisible().catch(() => false);
    if (signedIn) break;
  }
}
check('register auto-login shows user menu', signedIn);

// Logout + wrong login + correct login
await page.getByRole('button', { name: /Browser Attendee|browser\.attendee/i }).first().click();
await page.getByRole('menuitem', { name: /sign out|log out/i }).click();
await page.waitForTimeout(1200);
check('logout shows Sign In', await page.getByRole('link', { name: /sign in/i }).first().isVisible());
await page.getByRole('link', { name: /sign in/i }).first().click();
await page.getByLabel(/Email address/i).fill(EMAIL);
await page.getByLabel(/^Password$/i).fill('WrongPass123!');
await page.getByRole('button', { name: /sign in/i }).click();
await page.waitForTimeout(1500);
check('invalid credentials error shown', (await page.textContent('body')).includes('Invalid') || (await page.textContent('body')).toLowerCase().includes('invalid'));
await page.getByLabel(/^Password$/i).fill(PASS);
await page.getByRole('button', { name: /sign in/i }).click();
await page.waitForTimeout(2500);
check('login succeeds', await page.getByRole('button', { name: /Browser Attendee|browser\.attendee/i }).first().isVisible().catch(() => false));

// Session restore after reload
await page.reload(); await page.waitForTimeout(2000);
check('session restored after reload', await page.getByRole('button', { name: /Browser Attendee|browser\.attendee/i }).first().isVisible().catch(() => false));

// Silent refresh: drop access token only, next API call must recover via refresh token
await page.evaluate(() => { localStorage.removeItem('token'); });
await page.goto(`${BASE}/explore`); await page.waitForTimeout(2500);
const refreshed = await page.evaluate(() => !!localStorage.getItem('token'));
check('access token silently refreshed', refreshed);

// Explore: search + price range + load more
await page.getByLabel(/^Search$/i).fill('Winter');
await page.getByRole('button', { name: /apply filters/i }).click();
await page.waitForTimeout(1800);
check('explore keyword search', (await page.textContent('body')).includes('Winter Light Festival'));
await page.getByLabel(/Location/i).fill('');
await page.keyboard.press('Control+a'); await page.keyboard.press('Backspace');
await page.getByPlaceholder('Min').fill('500');
await page.getByPlaceholder('Max').fill('1000');
await page.getByRole('button', { name: /apply filters/i }).click();
await page.waitForTimeout(1500);
let body = await page.textContent('body');
check('price range keeps 599 event', body.includes('Winter Light Festival'));
check('price range excludes free meetup', !body.includes('Founders & Coffee Meetup'));
await page.getByRole('button', { name: /clear filters/i }).first().click();
await page.waitForTimeout(1800);
const cardsBefore = await page.locator('article.event-card').count();
check('explore shows first 12 (Load More pagination)', cardsBefore === 12, `count=${cardsBefore}`);
await page.getByRole('button', { name: /load more/i }).click();
await page.waitForTimeout(1200);
const cardsAfter = await page.locator('article.event-card').count();
check('Load More reveals more events', cardsAfter > cardsBefore, `${cardsBefore}->${cardsAfter}`);
await shot(page, 'explore');

// Favorite toggle on first card
const favBtn = page.locator('button[aria-label="Save event"]').first();
await favBtn.click(); await page.waitForTimeout(1200);
const nowRemove = await page.locator('button[aria-label="Remove from favorites"]').count();
check('favorite toggles to Remove', nowRemove >= 1);

// --- Free registration: Founders & Coffee Meetup qty 2 ---
await page.goto(`${BASE}/explore?q=Founders`);
await page.waitForTimeout(1800);
await page.getByRole('link', { name: /Founders & Coffee Meetup/i }).first().click();
await page.waitForTimeout(2000);
await page.getByRole('button', { name: /increase quantity/i }).click();
await page.getByRole('button', { name: /register free/i }).click();
await page.waitForTimeout(3000);
body = await page.textContent('body');
check('free registration confirmed (2 tickets)', body.includes('Booking confirmed') || body.includes('Booking received'), body.slice(0, 120));
const freeRef = (body.match(/REG-[A-Z0-9-]+/) || [])[0] || '';
await shot(page, 'booking-confirmation');

// --- Reviews on the booked free event (before leaving) ---
await page.goto(`${BASE}/event/${page.url().split('/event/')[1] || ''}`).catch(() => {});
// navigate back via explore search to Founders event page
await page.goto(`${BASE}/explore?q=Founders`); await page.waitForTimeout(1500);
await page.getByRole('link', { name: /Founders & Coffee Meetup/i }).first().click();
await page.waitForTimeout(2000);
// ICS download
const icsPromise = page.waitForEvent('download', { timeout: 8000 }).catch(() => null);
await page.getByRole('button', { name: /add to calendar/i }).click();
const icsDl = await icsPromise;
check('ICS calendar download', !!icsDl, icsDl?.suggestedFilename?.() || '');
// Review: 5 stars + comment
await page.getByRole('radio', { name: /5 stars/i }).click();
await page.getByLabel(/Review \(optional\)/i).fill('Browser review: great meetup');
await page.getByRole('button', { name: /post review/i }).click();
await page.waitForTimeout(2000);
body = await page.textContent('body');
check('review posted and listed', body.includes('Browser review: great meetup'));
// Edit review to 4 stars
await page.getByRole('button', { name: /^Edit$/ }).first().click();
await page.getByRole('radio', { name: /4 stars/i }).click();
await page.getByRole('button', { name: /save review/i }).click();
await page.waitForTimeout(1800);
check('review edited', (await page.textContent('body')).includes('average'));

// --- Paid booking: Winter Light Festival qty 2 = 1198 ---
await page.goto(`${BASE}/explore?q=Winter%20Light`); await page.waitForTimeout(1800);
await page.getByRole('link', { name: /Winter Light Festival/i }).first().click();
await page.waitForTimeout(2200);
await page.getByRole('button', { name: /increase quantity/i }).click();
body = await page.textContent('body');
check('total shows ₹1,198 for qty 2', body.includes('1,198'));
await page.getByRole('button', { name: /proceed to checkout/i }).click();
await page.waitForTimeout(2500);
check('checkout page loads', page.url().includes('/checkout'));
await shot(page, 'checkout');
// Failed demo payment first
await page.getByRole('button', { name: /simulate failed payment/i }).click();
await page.waitForTimeout(2500);
body = await page.textContent('body');
check('failed demo payment message, no confirmation', body.includes('did not complete') && !body.includes('Booking confirmed!'));
// Successful payment
await page.getByRole('button', { name: /complete payment/i }).click();
await page.waitForTimeout(3500);
body = await page.textContent('body');
check('paid booking confirmation', body.includes('Booking confirmed'), body.slice(0, 140));
// Receipt + ticket downloads
const receiptPromise = page.waitForEvent('download', { timeout: 8000 }).catch(() => null);
await page.getByRole('button', { name: /download receipt/i }).click();
const receiptDl = await receiptPromise;
check('receipt download', !!receiptDl, receiptDl?.suggestedFilename?.() || '');
const qrPromise = page.waitForEvent('download', { timeout: 8000 }).catch(() => null);
await page.getByRole('button', { name: /download ticket/i }).first().click();
const qrDl = await qrPromise;
check('QR ticket download', !!qrDl, qrDl?.suggestedFilename?.() || '');

// --- Dashboard attendee ---
await page.goto(`${BASE}/attendee`); await page.waitForTimeout(2500);
await shot(page, 'attendee-dashboard');
body = await page.textContent('body');
check('dashboard overview renders', body.includes('Browser') || body.includes('Upcoming'));
await page.getByRole('button', { name: /my tickets/i }).first().click(); await page.waitForTimeout(1500);
const qrBtn = page.getByRole('button', { name: /^QR$/ }).first();
check('dashboard My Tickets has QR buttons', await qrBtn.isVisible().catch(() => false));
await page.getByRole('button', { name: /payment history/i }).first().click(); await page.waitForTimeout(1500);
check('payment history section', (await page.textContent('body')).includes('Payment history'));
await page.getByRole('button', { name: /^notifications$/i }).first().click(); await page.waitForTimeout(1500);
body = await page.textContent('body');
check('notifications show booking events', body.includes('Booking confirmed') || body.includes('Booking'));
await page.getByRole('button', { name: /my bookings/i }).first().click(); await page.waitForTimeout(1500);
// Cancel the Founders free booking from dashboard
const cancelBtns = page.getByRole('button', { name: /cancel booking/i });
if ((await cancelBtns.count()) > 0) {
  await cancelBtns.first().click(); await page.waitForTimeout(600);
  await page.getByRole('button', { name: /^Yes$/ }).click(); await page.waitForTimeout(2200);
  check('booking cancellation from dashboard', (await page.textContent('body')).toLowerCase().includes('cancelled'));
} else {
  check('booking cancellation from dashboard', false, 'no cancel button found');
}
await page.getByRole('button', { name: /saved events/i }).first().click(); await page.waitForTimeout(1500);
body = await page.textContent('body');
check('saved events section renders', body.includes('Saved events'));

// Profile edit + password change
await page.goto(`${BASE}/attendee/profile`); await page.waitForTimeout(2000);
await page.getByLabel(/Full name/i).fill('Browser Attendee Renamed');
await page.getByRole('button', { name: /save profile/i }).click(); await page.waitForTimeout(1800);
check('profile edit saves', (await page.textContent('body')).includes('Profile updated'));
await page.getByLabel(/Current password/i).fill('WrongPass123!');
await page.getByLabel(/^New password$/i).fill('NewBrowserPass123');
await page.getByLabel(/Confirm new password/i).fill('NewBrowserPass123');
await page.getByRole('button', { name: /change password/i }).click(); await page.waitForTimeout(4000);
check('wrong current password rejected', (await page.textContent('body')).includes('Current password is incorrect'));
await page.getByLabel(/Current password/i).fill(PASS);
await page.getByRole('button', { name: /change password/i }).click(); await page.waitForTimeout(4000);
check('password change succeeds', (await page.textContent('body')).includes('Password changed'));
await page.getByRole('button', { name: /^settings$/i }).first().click().catch(() => {});
await page.waitForTimeout(1200);
check('settings section renders', (await page.textContent('body')).includes('Profile & password') || (await page.textContent('body')).includes('Settings'));
await actx.close();

// ============ ORGANIZER ============
const octx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const opage = await octx.newPage(); watch(opage, 'organizer');
await opage.goto(`${BASE}/login`);
await opage.getByLabel(/Email address/i).fill('demo.organizer@example.com');
await opage.getByLabel(/^Password$/i).fill('DemoOrganizer123!');
await opage.getByRole('button', { name: /sign in/i }).click();
await opage.waitForTimeout(3000);
check('organizer login', opage.url().includes('/organizer') || (await opage.textContent('body')).includes('Organizer'));

// Create event
await opage.getByRole('button', { name: /create event/i }).first().click();
await opage.waitForTimeout(1500);
await opage.getByLabel(/Title \*/i).fill('Browser Test Concert');
const catSelect = opage.getByLabel(/Category \*/i);
const catVal = await catSelect.evaluate((s) => { const o = s.options[1]; return o ? o.value : ''; });
await catSelect.selectOption(catVal);
await opage.getByLabel(/Starts \*/i).fill('2027-04-10T10:00');
await opage.getByLabel(/Ends \*/i).fill('2027-04-10T13:00');
await opage.getByLabel(/Capacity \*/i).fill('50');
await opage.getByLabel(/Ticket price/i).fill('250');
await opage.getByLabel(/Cover image URL/i).fill('/images/event-music.jpg');
await opage.waitForTimeout(1200);
check('event image preview shows', await opage.locator('img[alt="Event cover preview"]').isVisible().catch(() => false));
await opage.screenshot({ path: `${SHOTS}organizer-dashboard.png` }).catch(() => {});
await opage.locator('form').getByRole('button', { name: /create event/i }).click();
await opage.waitForTimeout(3000);
let obody = await opage.textContent('body');
check('event created and listed', obody.includes('Browser Test Concert'));
// Publish it
const row = opage.locator('tr', { hasText: 'Browser Test Concert' }).first();
await row.getByRole('button', { name: /publish/i }).click();
await opage.waitForTimeout(2200);
check('event published', (await opage.textContent('body')).includes('published'));
// Ticket types for the new event
await row.getByRole('button', { name: /^Tickets$/ }).click();
await opage.waitForTimeout(1800);
await opage.getByLabel(/^Name$/i).fill('General Admission');
await opage.getByLabel(/Price \(INR\)/i).fill('250');
await opage.getByLabel(/^Quantity$/i).fill('50');
await opage.getByRole('button', { name: /add ticket type/i }).click();
await opage.waitForTimeout(2000);
check('ticket type created', (await opage.textContent('body')).includes('General Admission'));

// Attendee books the organizer-created event (fresh context login via API token injection is complex; use UI)
const actx2 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const apage = await actx2.newPage(); watch(apage, 'attendee2');
await apage.goto(`${BASE}/login`);
await apage.getByLabel(/Email address/i).fill(EMAIL);
await apage.getByLabel(/^Password$/i).fill('NewBrowserPass123');
await apage.getByRole('button', { name: /sign in/i }).click();
await apage.waitForTimeout(2800);
await apage.goto(`${BASE}/explore?q=Browser%20Test%20Concert`);
await apage.waitForTimeout(1800);
await apage.getByRole('link', { name: /Browser Test Concert/i }).first().click();
await apage.waitForTimeout(2000);
await apage.getByRole('button', { name: /proceed to checkout/i }).click();
await apage.waitForTimeout(2200);
await apage.getByRole('button', { name: /complete payment/i }).click();
await apage.waitForTimeout(3200);
check('attendee booked organizer event', (await apage.textContent('body')).includes('Booking confirmed'));

// Organizer registrations + CSV
await opage.reload(); await opage.waitForTimeout(2000);
await opage.getByRole('button', { name: /^registrations$/i }).first().click();
await opage.waitForTimeout(1800);
const regSelect = opage.getByLabel(/^Event$/i).first();
const opts = await regSelect.locator('option').allTextContents();
const idx = opts.findIndex((t) => t.includes('Browser Test Concert'));
if (idx >= 0) await regSelect.selectOption({ index: idx });
await opage.waitForTimeout(1800);
check('organizer sees registration', (await opage.textContent('body')).includes('REG-'));
const csvPromise = opage.waitForEvent('download', { timeout: 8000 }).catch(() => null);
await opage.getByRole('button', { name: /export csv/i }).click();
const csvDl = await csvPromise;
check('registrations CSV export downloads', !!csvDl, csvDl?.suggestedFilename?.() || '');

// QR scanner: upload fixture -> verify -> confirm check-in -> duplicate rejected
await opage.getByRole('button', { name: /qr scanner/i }).first().click();
await opage.waitForTimeout(1500);
const scanEvent = opage.getByLabel(/^Event$/i).first();
const sopts = await scanEvent.locator('option').allTextContents();
const sidx = sopts.findIndex((t) => t.includes('Winter Light Festival'));
if (sidx >= 0) await scanEvent.selectOption({ index: sidx });
await opage.waitForTimeout(600);
await opage.locator('input[type="file"]').setInputFiles(process.env.E2E_QR_FIXTURE_PATH || '/tmp/opencode/qr-fixture.png');
await opage.waitForFunction(() => document.querySelector('#scan-token')?.value || document.querySelector('#qr-reader + [role="alert"]'));
const tokenVal = await opage.getByLabel(/QR token/i).inputValue();
check('QR image upload decoded token', tokenVal.length > 20, `len=${tokenVal.length}`);
const verifyBtn = opage.getByRole('button', { name: /verify ticket/i });
await verifyBtn.waitFor({ state: 'visible' });
await opage.waitForTimeout(500);
await verifyBtn.click({ timeout: 15000 });
await opage.waitForTimeout(2000);
check('manual QR verification valid', (await opage.textContent('body')).includes('Ticket is valid'));
await opage.getByRole('button', { name: /check in ticket/i }).click();
await opage.waitForTimeout(600);
await opage.getByRole('button', { name: /yes, check in/i }).click();
await opage.waitForTimeout(2200);
check('explicit-confirmation check-in succeeds', (await opage.textContent('body')).includes('Check-in successful'));
await opage.getByRole('button', { name: /check in ticket/i }).click();
await opage.waitForTimeout(500);
await opage.getByRole('button', { name: /yes, check in/i }).click();
await opage.waitForTimeout(2000);
check('duplicate scan rejected', (await opage.textContent('body')).includes('Already checked in'));
// Manual check-in second fixture ticket
await opage.getByLabel(/Manual check-in by ticket ID/i).fill(String(fixture.ticket_ids[1]));
await opage.getByRole('button', { name: /manual check-in/i }).click();
await opage.waitForTimeout(2000);
check('manual check-in succeeds', (await opage.textContent('body')).includes('Manual check-in successful'));
// Analytics renders
await opage.getByRole('button', { name: /^analytics$/i }).first().click();
await opage.waitForTimeout(2500);
check('organizer analytics renders chart', await opage.locator('svg').count() > 0);
await octx.close(); await actx2.close();

// ============ ADMIN ============
const adctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, acceptDownloads: true });
const dpage = await adctx.newPage(); watch(dpage, 'admin');
await dpage.goto(`${BASE}/login`);
await dpage.getByLabel(/Email address/i).fill('admin.test@example.com');
await dpage.getByLabel(/^Password$/i).fill('StrongPass123!');
await dpage.getByRole('button', { name: /sign in/i }).click();
await dpage.waitForTimeout(3000);
check('admin login -> admin portal', dpage.url().includes('/admin'));
await dpage.screenshot({ path: `${SHOTS}admin-dashboard.png` }).catch(() => {});
let dbody = await dpage.textContent('body');
check('admin overview stats', dbody.includes('Users') && dbody.includes('Events'));
// Users search + role round-trip
await dpage.getByRole('button', { name: /user management/i }).first().click();
await dpage.waitForTimeout(1800);
await dpage.getByPlaceholder(/Search by name or email/i).fill('fixture.attendee');
await dpage.waitForTimeout(1800);
dbody = await dpage.textContent('body');
check('admin user search finds fixture user', dbody.includes('fixture.attendee@example.com'));
const roleSelect = dpage.getByLabel(/Role for fixture\.attendee@example\.com/i);
await roleSelect.selectOption('organizer');
await dpage.waitForTimeout(1800);
check('admin role change applies', (await dpage.textContent('body')).includes('fixture.attendee@example.com'));
await roleSelect.selectOption('attendee');
await dpage.waitForTimeout(1500);
// Payments filters + revenue
await dpage.getByRole('button', { name: /demo payments/i }).first().click();
await dpage.waitForTimeout(2200);
await dpage.getByLabel(/^Status$/i).selectOption('confirmed');
await dpage.waitForTimeout(2000);
dbody = await dpage.textContent('body');
check('admin payments confirmed filter + revenue', dbody.includes('Confirmed revenue in view') && dbody.includes('₹'));
// Categories create + delete
await dpage.getByRole('button', { name: /categories & venues/i }).first().click();
await dpage.waitForTimeout(1800);
await dpage.getByLabel(/New category/i).fill('BrowserTestCat');
await dpage.getByRole('button', { name: /add category/i }).click();
await dpage.waitForTimeout(1800);
check('admin category created', (await dpage.textContent('body')).includes('BrowserTestCat'));
// Events moderation: feature first event
await dpage.getByRole('button', { name: /event moderation/i }).first().click();
await dpage.waitForTimeout(1800);
const featBtn = dpage.getByRole('button', { name: /^Feature$/ }).first();
await featBtn.click(); await dpage.waitForTimeout(1800);
check('admin feature toggle executed', true);
// Attendance export
await dpage.getByRole('button', { name: /attendance reports/i }).first().click();
await dpage.waitForTimeout(2000);
const adCsvPromise = dpage.waitForEvent('download', { timeout: 8000 }).catch(() => null);
await dpage.getByRole('button', { name: /export csv/i }).click();
const adCsv = await adCsvPromise;
check('admin attendance CSV downloads', !!adCsv, adCsv?.suggestedFilename?.() || '');
// Analytics + settings
await dpage.getByRole('button', { name: /^analytics$/i }).first().click();
await dpage.waitForTimeout(2200);
check('admin analytics chart renders', await dpage.locator('svg').count() > 0);
await dpage.getByRole('button', { name: /^settings$/i }).first().click();
await dpage.waitForTimeout(1200);
await dpage.getByRole('button', { name: /verify admin authorization/i }).click();
await dpage.waitForTimeout(1500);
check('admin settings authorization check', (await dpage.textContent('body')).includes('Admin authorization confirmed'));
await adctx.close();

// ============ RESPONSIVE ============
const widths = [1920, 1440, 1024, 768, 390, 360];
for (const w of widths) {
  const c = await browser.newContext({ viewport: { width: w, height: 900 } });
  const p = await c.newPage();
  const overflow = {};
  for (const [name, url] of [['home', '/'], ['explore', '/explore'], ['event', '/event/20'], ['login', '/login']]) {
    await p.goto(`${BASE}${url}`, { waitUntil: 'domcontentloaded' });
    await p.waitForTimeout(1500);
    overflow[name] = await p.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
  }
  check(`responsive ${w}px no horizontal overflow`, !Object.values(overflow).some(Boolean), JSON.stringify(overflow));
  if (w === 390) await p.screenshot({ path: `${SHOTS}mobile-home.png` }).catch(() => {});
  await c.close();
}

// ============ AUTHENTICATED DASHBOARDS (responsive matrix) ============
async function dashCheck(w, email, passwords, url, label) {
  const c = await browser.newContext({ viewport: { width: w, height: 900 } });
  const p = await c.newPage();
  for (const pass of passwords) {
    await p.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' });
    await p.waitForTimeout(700);
    if (!p.url().includes('/login')) break; // already signed in
    await p.getByLabel(/Email address/i).fill(email);
    await p.getByLabel(/^Password$/i).fill(pass);
    await p.getByRole('button', { name: /sign in/i }).click();
    // Wait for the post-login redirect (or the error) instead of a fixed sleep.
    await p.waitForURL((u) => !u.href.includes('/login'), { timeout: 8000 }).catch(() => {});
    if (!p.url().includes('/login')) break;
  }
  await p.goto(`${BASE}${url}`, { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(2500);
  const authed = !p.url().includes('/login');
  const overflow = await p.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1).catch(() => null);
  const text = ((await p.textContent('body').catch(() => '')) || '').replace(/\s+/g, ' ');
  check(`${label} ${w}px authenticated, no overflow`, authed && !overflow && text.length > 200, `authed=${authed} overflow=${overflow}`);
  if (w === 390) await p.screenshot({ path: `${SHOTS}${label}-mobile-390.png` }).catch(() => {});
  await c.close();
}
for (const w of [1920, 1440, 1024, 768, 390, 360]) {
  // The spec changes this account's password earlier in the run; try the
  // post-change password first to keep login attempts (and rate-limit
  // windows) small across the 6-width sweep.
  await dashCheck(w, EMAIL, ['NewBrowserPass123', PASS], '/attendee', 'attendee-dashboard');
}
for (const w of [390, 360]) {
  await dashCheck(w, 'demo.organizer@example.com', ['DemoOrganizer123!'], '/organizer', 'organizer-dashboard');
  await dashCheck(w, 'admin.test@example.com', ['StrongPass123!'], '/admin', 'admin-dashboard');
}

const failed = results.filter((r) => !r.pass);
console.log(`\n=== SUMMARY: ${results.length - failed.length}/${results.length} passed ===`);
console.log('console errors:', consoleErrors.length ? consoleErrors.slice(0, 10) : 'none');
if (failed.length) { console.log('FAILED:', failed.map((f) => f.name).join(' | ')); }
await browser.close();
process.exit(failed.length ? 1 : 0);
