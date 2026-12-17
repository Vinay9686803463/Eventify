// Independent PostgreSQL clone. Exercise handoffs between the three portals.
import assert from 'node:assert/strict'
import { api, base, browser, fixture as f, open, session } from './lab.mjs'

const problems = []
const button = (scope, name) => scope.getByRole('button', { name, exact: true })
const row = (page, text) => page.getByRole('row').filter({ hasText: text })
const visible = (page, text) => page.getByText(text, { exact: true }).first().waitFor()
let checks = 0
function pass(label) {
  console.log('PASS', label)
  checks++
}
async function call(role, path, method = 'GET', body, expected = 200, extra = {}) {
  const { access_token } = await session(role)
  const headers = { 'Content-Type': 'application/json', Origin: base, ...extra }
  if (access_token) headers.Authorization = `Bearer ${access_token}`
  const r = await fetch(api + path, { headers, method, body: JSON.stringify(body), redirect: 'error' })
  assert.equal(r.status, expected, `${role} ${method} ${path}: ${r.status}`)
  assert.equal(r.headers.get('access-control-allow-origin'), base)
  assert.equal(r.headers.get('cache-control'), 'no-store')
  if (r.headers.get('content-type')?.includes('application/json')) return r.json()
}
async function portal(role, width) {
  const page = await open(role, width)
  page.on('requestfailed', r => {
    if (r.failure().errorText !== 'net::ERR_ABORTED') problems.push(r.failure().errorText)
  })
  page.on('response', r => {
    if (r.status() >= 400) problems.push(`${r.status()} ${new URL(r.url()).pathname}`)
  })
  page.on('console', m => { if (m.type() === 'error') problems.push('console error') })
  page.on('pageerror', e => problems.push(e.name))
  return page
}
async function stats(page, path, expected) {
  await page.goto(path)
  await page.waitForFunction(values => {
    const cells = [...document.querySelectorAll('.db-stat-value')].map(c => c.textContent.trim())
    return JSON.stringify(cells) === JSON.stringify(values)
  }, expected)
}

try {
  const buyer = await portal('guest', 390)
  const organizer = await portal('organizer')
  const admin = await portal('admin')
  const full = `/events/${f.fullId}`
  const event = `/events/${f.eventId}`
  const response = await buyer.goto(`/event/${f.fullId}`)
  assert.equal(response.headers()['x-frame-options'], 'DENY')
  assert.match(response.headers()['permissions-policy'], /camera=\(self\)/)
  assert.match(response.headers()['content-security-policy'], /script-src 'self'/)
  assert.ok((await buyer.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content')).includes(new URL(api).origin))
  await button(buyer, 'Join waitlist').click()
  await button(buyer, 'Leave waitlist').waitFor()
  await buyer.reload()
  await button(buyer, 'Leave waitlist').click()
  await button(buyer, 'Join waitlist').click()
  await button(buyer, 'Leave waitlist').waitFor()
  assert.equal((await call('guest', full + '/availability')).on_waitlist, true)
  assert.equal((await call('attendee', full + '/availability')).on_waitlist, false)
  pass('mobile join, reload, leave and rejoin; user-specific state and SPA headers')

  await organizer.goto('/organizer?section=attendees')
  await organizer.locator('#reg-event').selectOption(String(f.fullId))
  await organizer.getByText('Waitlist (1 waiting)').click()
  await visible(organizer, 'waiting')
  await visible(organizer, '0 of 1 tickets checked in')
  await call('other', `/organizer${full}/waitlist`, 'GET', undefined, 403)
  pass('organizer attendance, waitlist and ownership')

  await call('attendee', `/registrations/${f.fullBooking}/cancel`, 'POST')
  await buyer.goto('/attendee?section=notifications')
  await visible(buyer, 'Waitlist update')
  await buyer.goto('/attendee?section=tickets')
  await visible(buyer, 'Small Workshop')
  assert.ok(await button(buyer, 'QR').isEnabled())
  assert.equal((await call('guest', full + '/availability')).available_seats, 0)
  await stats(buyer, '/attendee', ['1', '1', '1', '0'])
  pass('FIFO free promotion, alert, usable ticket and dashboard totals')

  await organizer.goto('/organizer?section=tickets')
  await organizer.locator('#ticket-event').selectOption(String(f.eventId))
  await button(row(organizer, 'Standard'), 'Edit').click()
  await organizer.locator('#tt-name').fill('Reserved seating')
  await organizer.locator('#tt-qty').fill('3')
  await button(organizer, 'Save ticket type').click()
  await visible(organizer, 'Reserved seating')
  assert.equal((await call(null, event + '/ticket-types'))[0].remaining, 1)
  await buyer.goto(`/event/${f.eventId}`)
  await visible(buyer, 'Reserved seating')
  assert.ok(await button(buyer, 'Increase quantity').isDisabled())
  await button(buyer, 'Proceed to Checkout').click()
  await buyer.locator('#co-qty').fill('2')
  const pay = buyer.getByRole('button', { name: /Complete Payment/ })
  assert.ok(await pay.isDisabled())
  await buyer.locator('#co-qty').fill('1')
  assert.ok(await pay.isEnabled())
  pass('tier edits respect prior sales, quantity bounds on detail and checkout')

  const pending = await call('guest', event + '/register', 'POST', { ticket_type_id: f.paidType }, 201)
  await buyer.goto('/attendee?section=bookings')
  await button(buyer, 'Complete demo payment').click()
  await visible(row(buyer, 'Winter Light Festival'), 'confirmed')
  const reg = await call('guest', `/registrations/${pending.id}`)
  assert.equal(reg.tickets.length, 1)
  await stats(buyer, '/attendee', ['2', '2', '2', '0'])
  const all = await call('organizer', '/organizer/events?page_size=100')
  const listed = String(all.total)
  const revenue = '₹1,797'
  assert.equal(Number(all.items.find(e => e.id === f.eventId).confirmed_revenue), 1797)
  await stats(organizer, '/organizer', [listed, listed, listed, revenue])
  assert.equal(Number((await call('admin', '/admin/payments')).revenue_total), 1797)
  const users = String((await call('admin', '/auth/users')).total)
  await stats(admin, '/admin', [listed, '2', '1', users])
  pass('pending checkout recovery; all three portal totals reconcile with demo bookings')

  for (const role of ['attendee', 'organizer', 'other']) {
    for (const suffix of ['qr', 'download']) {
      await call(role, `/tickets/${reg.tickets[0].id}/${suffix}`, 'GET', undefined, 403)
    }
  }
  await call('attendee', `/registrations/${pending.id}/receipt`, 'GET', undefined, 403)
  await call('attendee', `/registrations/${pending.id}/cancel`, 'POST', undefined, 403)
  await call('attendee', `/registrations/${pending.id}/payment-demo`, 'POST', { outcome: 'success' }, 403)
  pass('other customers and staff cannot mint customer QRs; receipt, cancellation and payment IDOR denied')

  const comment = '<img src=x onerror="window.untrustedMarkup=true">'
  const review = await call('guest', event + '/reviews', 'POST', { rating: 5, comment }, 201)
  await buyer.goto(`/event/${f.eventId}`)
  await visible(buyer, comment)
  assert.equal(await buyer.locator('img[onerror]').count(), 0)
  assert.equal(await buyer.evaluate(() => window.untrustedMarkup), undefined)
  await call('admin', `${event}/reviews/${review.id}`, 'DELETE', undefined, 204)
  pass('stored review markup remains text and admin moderation works')

  await admin.goto('/admin?section=categories')
  await admin.locator('#new-cat').fill('Live dance')
  await button(admin, 'Add category').click()
  await button(row(admin, 'Live dance'), 'Edit').click()
  await admin.locator('#new-cat').fill('Modern dance')
  await admin.locator('#new-cat-desc').fill('Performing arts')
  await button(admin, 'Save category').click()
  await visible(row(admin, 'Modern dance'), 'Performing arts')
  await admin.locator('#v-name').fill('Gallery')
  await admin.locator('#v-addr').fill('18 Park Road')
  await admin.locator('#v-city').fill('Bengaluru')
  await admin.locator('#v-cap').fill('24')
  await button(admin, 'Add venue').click()
  await button(row(admin, 'Gallery'), 'Edit').click()
  await admin.locator('#v-cap').fill('30')
  await button(admin, 'Save venue').click()
  await visible(row(admin, 'Gallery'), '30')
  await button(row(admin, 'Gallery'), 'Deactivate').click()
  await button(row(admin, 'Gallery'), 'Activate').waitFor()
  assert.ok(!(await call(null, '/venues')).some(v => v.name === 'Gallery'))
  await button(row(admin, 'Gallery'), 'Activate').click()
  await button(row(admin, 'Gallery'), 'Deactivate').waitFor()
  assert.ok((await call(null, '/venues')).some(v => v.name === 'Gallery' && v.capacity === 30))
  await stats(admin, '/admin', [listed, '3', '2', users])
  pass('category and venue creation, edits, deactivation, public visibility and counts')
  await admin.goto('/admin?section=categories')
  for (const name of ['Modern dance', 'Gallery']) {
    await button(row(admin, name), 'Delete').click()
    await button(row(admin, name), 'Yes').click()
    await row(admin, name).waitFor({ state: 'detached' })
    await admin.locator('.db-skeleton').first().waitFor({ state: 'hidden' })
    assert.equal(await row(admin, name).count(), 0)
  }
  await stats(admin, '/admin', [listed, '2', '1', users])
  pass('confirmed deletion of unused catalog records')

  await admin.goto('/admin?section=users')
  await button(admin, 'Next').click()
  await visible(admin, 'Page 2 of 2')
  await admin.getByLabel('Search users').fill(f.other[0])
  const person = row(admin, f.other[0])
  await button(person, 'Deactivate').click()
  await button(person, 'Yes').click()
  await button(person, 'Activate').waitFor()
  await call('other', '/auth/me', 'GET', undefined, 401)
  await button(person, 'Activate').click()
  await button(person, 'Deactivate').waitFor()
  await call('other', '/auth/me')
  pass('user pagination, search and immediate disabled-account enforcement')

  for (const route of ['/admin', '/organizer']) {
    await buyer.goto(route)
    await buyer.waitForURL('**/unauthorized')
  }
  await organizer.goto('/admin')
  await organizer.waitForURL('**/unauthorized')
  pass('portal route guards')
  for (let i = 1; i <= 11; i++) {
    await call(null, '/auth/reset-password', 'POST',
      { token: 'invalid.token', new_password: 'InvalidExample123' }, i === 11 ? 429 : 400,
      { 'X-Forwarded-For': `192.0.2.${i}` })
  }
  pass('untrusted XFF does not reset the live Uvicorn limiter')
  assert.deepEqual(problems, [])
  pass('no unexpected browser, network or HTTP errors')
  console.log(`Workflow checks passed: ${checks}`)
} finally {
  await browser.close()
}
