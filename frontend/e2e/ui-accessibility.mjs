// Run against the disposable preview created by scripts/e2e_harness.py.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { AxeBuilder } from '@axe-core/playwright'

const base = new URL(process.env.E2E_BASE_URL)
const api = new URL(process.env.E2E_API_URL || '/api/v1', base)
assert.equal(api.hostname, '127.0.0.1', 'Use a loopback API')
assert.equal(base.hostname, '127.0.0.1', 'Use a loopback preview')
const fixture = JSON.parse(readFileSync(process.env.E2E_UI_FIXTURE, 'utf8'))
const browser = await chromium.launch({ executablePath: process.env.E2E_CHROMIUM_PATH, chromiumSandbox: true })
const sections = {
  attendee: ['My Registrations', 'My Bookings', 'My Tickets', 'Payment History', 'Saved Events', 'Notifications', 'Settings'],
  organizer: ['My Events', 'Create Event', 'Registrations', 'Ticket Management', 'QR Scanner', 'Attendees', 'Analytics', 'Profile', 'Settings'],
  admin: ['User Management', 'Organizers', 'Event Moderation', 'Categories & Venues', 'Registrations', 'Demo Payments', 'Tickets', 'Attendance Reports', 'Analytics', 'Settings'],
}
const sessions = {}
const failures = []
let scans = 0
let views = 0

async function open(role, width, colorScheme) {
  const context = await browser.newContext({
    baseURL: base.origin, viewport: { width, height: width <= 390 ? 780 : 900 },
    colorScheme, reducedMotion: 'reduce', hasTouch: width <= 768,
    storageState: sessions[role],
  })
  const page = await context.newPage()
  page.setDefaultTimeout(9000)
  page.setDefaultNavigationTimeout(30000)
  page.on('pageerror', error => failures.push(`${role} ${width} ${error.name}: ${error.message}`))
  page.on('console', message => {
    if (message.type() !== 'error' || message.text().startsWith('Failed to load resource:')) return
    failures.push(`${role} ${width} ${colorScheme}: console error on ${new URL(page.url()).pathname}`)
  })
  page.on('requestfailed', request => {
    const reason = request.failure()?.errorText
    if (reason !== 'net::ERR_ABORTED') failures.push(`${role} ${width}: ${reason} ${new URL(request.url()).pathname}`)
  })
  page.on('response', response => {
    if (response.status() < 400) return
    if (process.argv.includes('--interactions') && response.status() === 503) return // injected outages
    failures.push(`${role} ${width}: HTTP ${response.status()} ${new URL(response.url()).pathname}`)
  })
  return page
}

async function settle(page) {
  await page.locator('main').waitFor()
  await page.waitForFunction(() => !document.querySelector('.skeleton, .db-skeleton'))
  await page.evaluate(() => document.fonts.ready)
}

async function audit(page, label) {
  const result = await new AxeBuilder({ page }).analyze()
  scans++
  for (const v of result.violations) {
    const nodes = v.nodes.slice(0, 3).map(n => `${n.target} ${n.any[0]?.data?.contrastRatio || ''}`)
    failures.push(`${label}: ${v.id} ${nodes.join(' | ')}`)
  }
}

async function section(page, label) {
  const trigger = page.getByRole('button', { name: 'Open menu', exact: true })
  if (await trigger.isVisible()) await trigger.click()
  await page.locator('.db-nav').getByRole('button', { name: label, exact: true }).click()
  await page.locator('.db-overlay').waitFor({ state: 'hidden' })
  await page.getByRole('heading', { level: 1, name: label, exact: true }).waitFor()
  await settle(page)
}

async function matrix(width, theme, axe) {
  const prefix = `${width}px ${theme}`
  const affected = process.argv.includes('--affected')
  async function check(page, name) {
    await settle(page)
    views++
    assert.equal(await page.getByRole('heading', { level: 1 }).count(), 1, `${prefix} ${name} heading`)
    assert.equal(await page.locator('.db-notice.warn,.error-state').count(), 0, `${prefix} ${name} data error`)
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme === 'dark'), theme === 'dark')
    const problems = await page.evaluate(() => {
      const issues = []
      if (document.documentElement.scrollWidth > innerWidth + 1) issues.push('page overflow')
      for (const el of document.querySelectorAll('main, .db-panel, .db-panel-body, .detail-card, .booking-card, .db-topbar, .navbar-inner, .auth-card, .db-table-wrap, .filters-panel, .event-card, .footer-grid, .db-stat-card, form, button, a.btn')) {
        if (!el.clientWidth || el.closest('table, .db-sidebar:not(.is-open)')) continue
        const rect = el.getBoundingClientRect()
        if (rect.right > innerWidth + 1 || rect.left < -1 ||
            (el.scrollWidth > el.clientWidth + 1 && !el.matches('.db-table-wrap'))) {
          issues.push(`${el.className || el.tagName} ${el.clientWidth}/${el.scrollWidth}`)
        }
      }
      return [...new Set(issues)]
    })
    if (problems.length) failures.push(`${prefix} ${name}: ${problems.join(', ')}`)
    if (axe) await audit(page, `${prefix} ${name}`)
  }
  if (!affected) {
    const guest = await open('guest', width, theme)
    for (const path of ['/home', '/explore', '/explore?view=categories', '/login', '/register', '/forgot-password', '/reset-password', '/verify-email', '/unauthorized', '/not-found']) {
      await guest.goto(path, { waitUntil: 'domcontentloaded' })
      await check(guest, path)
    }
    await guest.context().close()
  }
  for (const [role, names] of Object.entries(sections)) {
    const page = await open(role, width, theme)
    await page.goto(`/${role}`, { waitUntil: 'domcontentloaded' })
    await page.locator('.db-stats-grid').first().waitFor()
    if (!affected) await check(page, `${role} overview`)
    for (const name of names) {
      if (affected && !['My Bookings', 'Ticket Management', 'Registrations', 'Attendees', 'Categories & Venues', 'User Management', 'Analytics'].includes(name)) continue
      await section(page, name)
      const picker = page.locator('#reg-event, #admin-event-select, #ticket-event, #scan-event')
      if (await picker.count()) await picker.selectOption(String(fixture.eventId))
      if (name === 'User Management' || name === 'Organizers') await page.locator('.db-table tbody tr').first().waitFor()
      if (name === 'Analytics') await page.locator('.recharts-wrapper svg').first().waitFor()
      if (name === 'Create Event') await page.locator('#ev-title').waitFor()
      if (name === 'Attendees') await page.locator('summary').click()
      await check(page, `${role} ${name}`)
    }
    if (role === 'attendee') {
      if (affected) {
        const buyer = await open('buyer', width, theme)
        await buyer.goto(`/event/${fixture.fullId}`)
        await buyer.getByRole('button', { name: 'Join waitlist' }).waitFor()
        await check(buyer, 'Sold-out event')
        await buyer.context().close()
        if (width === 360) {
          await page.goto(`/booking-confirmation/${fixture.registrationId}`)
          await page.locator('.booking-row').first().waitFor()
          await check(page, 'Confirmation')
        }
        await page.context().close()
        continue
      }
      for (const path of ['/attendee/profile', `/booking-confirmation/${fixture.registrationId}`, `/event/${fixture.eventId}`]) {
        await page.goto(path, { waitUntil: 'domcontentloaded' })
        await page.getByRole('heading', { level: 1 }).waitFor()
        await check(page, path)
      }
      await page.getByRole('button', { name: 'Proceed to Checkout' }).click()
      await page.getByRole('heading', { name: 'Checkout' }).waitFor()
      assert.equal(await page.evaluate(() => scrollY), 0, 'Checkout should start at the heading')
      await check(page, 'Checkout')
    }
    await page.context().close()
  }
  console.log(`${prefix}: completed all views`)
}

async function interactions(theme) {
  const guest = await open('guest', 360, theme)
  const key = (page, value) => page.keyboard.press(value)
  const state = (page, name) => audit(page, `${theme} ${name}`)
  async function focused(page, selector) {
    await page.locator(`${selector}:focus-visible`).waitFor()
    assert.ok(await page.evaluate(() => {
      const el = document.activeElement
      const box = el.getBoundingClientRect()
      const center = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
      return el.contains(center) && parseFloat(getComputedStyle(el).outlineWidth) >= 2
    }), `Visible focus on ${selector}`)
  }
  const unavailable = route => route.fulfill({ status: 503, json: { detail: 'Temporarily unavailable' } })
  await guest.goto('/')
  await guest.waitForURL('/login')
  await guest.locator('#login-email').waitFor()
  await key(guest, 'Tab')
  await focused(guest, '.skip-link')
  await key(guest, 'Enter')
  await guest.locator('main:focus').waitFor()
  await key(guest, 'Tab')
  await focused(guest, '.auth-header .brand')
  await key(guest, 'Tab')
  await focused(guest, '#login-email')
  await key(guest, 'Enter')
  await guest.getByRole('alert').waitFor()
  await state(guest, 'login validation')
  await key(guest, 'Shift+Tab')
  await key(guest, 'Shift+Tab')
  await focused(guest, '.mobile-toggle')
  await key(guest, 'Enter')
  await key(guest, 'Tab')
  await focused(guest, '.mobile-menu a')
  await state(guest, 'public mobile menu')
  await key(guest, 'Escape')
  await focused(guest, '.mobile-toggle')

  // Exercise multiple real API pages even on a small seeded catalogue.
  const catalogue = await guest.request.get(`${api}/events?status=published&page_size=100`)
  const { items, total } = await catalogue.json()
  assert.ok(total > 12 && total === items.length, 'Use a seeded, isolated catalogue of 13–100 events')
  await guest.route('**/api/v1/events?*', route => {
    const url = new URL(route.request().url())
    url.searchParams.set('page_size', '10')
    return route.continue({ url: url.href })
  })
  await guest.goto('/home')
  await settle(guest)
  assert.equal(await guest.locator('.stats-strip .stat-value').first().innerText(), String(total))
  const featured = items.filter(e => e.is_featured && Date.parse(e.start_datetime) > Date.now()).slice(0, 6)
  assert.deepEqual(await guest.locator('#featured .event-card-title').allTextContents(), featured.map(e => e.title))
  await guest.goto('/explore')
  await settle(guest)
  const more = guest.getByRole('button', { name: /Load more events/ })
  for (let count = 12; count < total; count += 12) await more.click()
  assert.equal(await guest.locator('article.event-card').count(), total)
  assert.equal(await more.count(), 0)
  const day = date => new Date(date).toLocaleDateString('sv-SE', { timeZone: 'Asia/Kolkata' })
  const today = items.filter(e => day(e.start_datetime) === day(Date.now()))
  await guest.getByLabel('Date', { exact: true }).selectOption('today')
  await guest.getByRole('button', { name: 'Apply filters' }).click()
  await guest.waitForURL('**/explore?date=today')
  await guest.locator('.results-count').filter({ hasText: new RegExp(`^${today.length} events? found$`) }).waitFor()
  if (today.length) await guest.locator('.event-card-title', { hasText: today[0].title }).first().waitFor()
  await settle(guest)
  assert.deepEqual(await guest.locator('.event-card-title').allTextContents(), today.slice(0, 12).map(e => e.title))
  await guest.unroute('**/api/v1/events?*')
  await guest.goto('/explore?q=nonexistent-ui-fixture-87634')
  await guest.getByText('No events match your filters').waitFor()
  await state(guest, 'empty results')
  await guest.route('**/api/v1/events?*', unavailable, { times: 1 })
  await guest.goto('/explore?q=festival')
  await guest.getByRole('alert').waitFor()
  await state(guest, 'event list error')
  await guest.getByRole('button', { name: 'Try again' }).click()
  await guest.locator('.event-card:not(.skeleton-card)').first().waitFor()
  await guest.context().close()

  const attendee = await open('attendee', 1440, theme)
  await attendee.goto(`/event/${fixture.eventId}`)
  await attendee.locator('.user-trigger').press('Enter')
  await focused(attendee, '.dropdown-item')
  await key(attendee, 'End')
  assert.match(await attendee.locator(':focus').innerText(), /Sign out/)
  await key(attendee, 'Escape')
  await focused(attendee, '.user-trigger')
  await attendee.getByRole('radio', { name: '5 stars' }).press('ArrowLeft')
  assert.ok(await attendee.getByRole('radio', { name: '4 stars' }).isChecked())
  assert.ok(await attendee.locator('.rating-option:has(:focus-visible)').evaluate(el => parseFloat(getComputedStyle(el).outlineWidth) >= 2))
  await attendee.goto(`/booking-confirmation/${fixture.registrationId}`)
  await attendee.getByText('Booking confirmed!').waitFor()
  const summary = await attendee.locator('.booking-row').allTextContents()
  assert.doesNotMatch(summary.join(' '), /EventEvent|to be announced/)
  await attendee.getByRole('link', { name: 'View My Tickets' }).click()
  await attendee.locator('.db-table td').first().waitFor()
  assert.notEqual(await attendee.locator('.db-table td:nth-child(2)').first().innerText(), '—')
  await attendee.getByRole('button', { name: 'Collapse sidebar' }).click()
  await state(attendee, 'collapsed sidebar')
  await attendee.locator('.db-user-trigger').press('ArrowDown')
  await focused(attendee, '.db-dropdown-item')
  await state(attendee, 'account menu')
  await key(attendee, 'Enter')
  await attendee.getByRole('heading', { level: 1, name: 'My profile' }).waitFor()
  await attendee.locator('.db-nav').getByRole('link', { name: 'My Bookings' }).press('Enter')
  await attendee.getByRole('heading', { level: 1, name: 'My Bookings' }).waitFor()
  await attendee.locator('.db-topbar').getByRole('button', { name: 'Notifications' }).press('Enter')
  await attendee.getByRole('heading', { level: 1, name: 'Notifications' }).waitFor()
  await attendee.goBack()
  await attendee.getByRole('heading', { level: 1, name: 'My Bookings' }).waitFor()
  await attendee.goto('/checkout')
  await attendee.getByText('Unable to load checkout').waitFor()
  await state(attendee, 'missing checkout state')

  let release
  const gate = new Promise(resolve => { release = resolve })
  await attendee.route('**/api/v1/tickets/me', async route => {
    await gate
    await unavailable(route)
  }, { times: 1 })
  await attendee.goto('/attendee?section=tickets', { waitUntil: 'domcontentloaded' })
  await attendee.getByText('Loading My Tickets…').waitFor()
  await state(attendee, 'ticket list loading')
  release()
  await attendee.getByRole('alert').filter({ hasText: 'could not be loaded' }).waitFor()
  assert.equal(await attendee.getByText('No tickets yet').count(), 0)
  await state(attendee, 'ticket list error')
  await attendee.getByRole('button', { name: 'Retry' }).click()
  await attendee.locator('.db-table td').first().waitFor()
  await attendee.context().close()

  const organizer = await open('organizer', 360, theme)
  await organizer.goto('/organizer')
  await settle(organizer)
  await key(organizer, 'Tab')
  await key(organizer, 'Tab')
  await focused(organizer, '.db-mobile-toggle')
  await key(organizer, 'Enter')
  await focused(organizer, '.db-sidebar .db-icon-btn')
  assert.ok(await organizer.locator('.db-main').evaluate(el => el.inert), 'Background main should be inert while drawer is open')
  await state(organizer, 'dashboard drawer')
  await key(organizer, 'Escape')
  await focused(organizer, '.db-mobile-toggle')
  await key(organizer, 'Enter')
  await focused(organizer, '.db-sidebar .db-icon-btn')
  await organizer.locator('.db-nav-item:not(.active)').first().press('Enter')
  await organizer.locator('main:focus').waitFor()
  await organizer.getByRole('button', { name: 'Edit', exact: true }).first().click()
  assert.ok(await organizer.locator('#ev-title').inputValue())
  await state(organizer, 'edit event')
  await section(organizer, 'Create Event')
  assert.equal(await organizer.locator('#ev-title').inputValue(), '')
  await organizer.route('**/api/v1/organizer/events/*/registrations*', unavailable, { times: 1 })
  await section(organizer, 'Registrations')
  await organizer.getByRole('alert').waitFor()
  assert.equal(await organizer.locator('table').count(), 0)
  await state(organizer, 'registrations error')
  await organizer.context().close()

  const admin = await open('admin', 768, theme)
  const revenue = admin.waitForResponse(resp => resp.url().includes('/api/v1/admin/payments?'))
  await admin.goto('/admin?section=analytics')
  const amount = Number((await (await revenue).json()).revenue_total)
  assert.ok(amount > 0)
  await admin.getByText(`₹${amount.toLocaleString('en-IN')}`, { exact: true }).waitFor()
  await section(admin, 'User Management')
  await admin.getByLabel('Search users').fill('no-such-user-ui-fixture')
  await admin.getByText('No users found').waitFor()
  await state(admin, 'user search empty')
  await section(admin, 'Settings')
  await admin.getByRole('button', { name: 'Verify admin authorization' }).press('Enter')
  await admin.getByRole('status').filter({ hasText: 'Admin authorization confirmed' }).waitFor()
  await state(admin, 'admin authorization success')
  await admin.setViewportSize({ width: 360, height: 780 })
  await section(admin, 'Tickets')
  await admin.locator('#admin-event-select').selectOption(String(fixture.eventId))
  await admin.locator('.db-table-wrap[tabindex="0"]').press('ArrowRight')
  await admin.waitForFunction(() => document.querySelector('.db-table-wrap')?.scrollLeft > 0)
  await admin.context().close()
  console.log(`${theme}: keyboard, navigation, state and data assertions completed`)
}

try {
  const roles = Object.keys(sections)
  if (process.argv.includes('--affected')) roles.push('buyer')
  for (const role of roles) {
    const [email, password] = fixture[role === 'buyer' ? 'guest' : role]
    const res = await fetch(`${api}/auth/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }), redirect: 'error',
    })
    assert.ok(res.ok, `${role} login: ${res.status}`)
    const { access_token, refresh_token } = await res.json()
    sessions[role] = { cookies: [], origins: [{ origin: base.origin, localStorage: [
      { name: 'token', value: access_token }, { name: 'refresh_token', value: refresh_token },
    ] }] }
  }
  for (const theme of (process.env.E2E_THEMES || 'light,dark').split(',')) {
    if (process.argv.includes('--interactions')) {
      await interactions(theme)
      continue
    }
    const widths = process.argv.includes('--affected') ? '1440,768,360' : process.env.E2E_WIDTHS || '1440,768,360'
    for (const width of widths.split(',').map(Number)) {
      await matrix(width, theme, !process.argv.includes('--layout-only'))
    }
  }
} finally {
  await browser.close()
  console.log(`${views} views, ${scans} axe scans, ${failures.length} failures`)
  for (const failure of failures) console.error(failure)
  if (failures.length) process.exitCode = 1
}
