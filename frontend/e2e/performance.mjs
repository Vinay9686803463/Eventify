// Loopback wall time, including response bodies; never use the production database.
import assert from 'node:assert/strict'
import { api, browser, fixture, open, session } from './lab.mjs'

const samples = new Map()
const counts = new Map()
function track(page) {
  const requests = []
  page.on('request', r => {
    if (r.url().startsWith(api) && r.method() !== 'OPTIONS') requests.push(r.url())
  })
  return label => {
    if (!counts.has(label)) counts.set(label, { runs: 0, total: 0, duplicates: 0 })
    const row = counts.get(label)
    row.runs++
    row.total += requests.length
    row.duplicates += requests.length - new Set(requests).size
    requests.length = 0
  }
}
async function time(label, action) {
  const start = performance.now()
  const value = await action()
  if (!samples.has(label)) samples.set(label, [])
  samples.get(label).push(performance.now() - start)
  return value
}
async function measure(label, role, path, data) {
  const { access_token } = await session(role)
  const headers = { 'Content-Type': 'application/json' }
  if (role) headers.Authorization = `Bearer ${access_token}`
  return time(label, async () => {
    const response = await fetch(api + path, {
      method: data ? 'POST' : 'GET', headers, body: JSON.stringify(data), redirect: 'error',
    })
    assert.ok(response.ok, `${label}: HTTP ${response.status}`)
    return response.headers.get('content-type').includes('json') ? response.json() : response.arrayBuffer()
  })
}
const id = fixture.eventId
try {
  for (const [label, role, path] of [
    ['health', null, '/health'], ['catalogue', null, '/events?page_size=100'],
    ['search', null, '/events?q=Winter'], ['detail', null, `/events/${id}`],
    ['availability', null, `/events/${id}/availability`],
    ['attendee', 'attendee', '/attendee/dashboard'], ['organizer', 'organizer', '/organizer/events?page_size=100'],
    ['admin users', 'admin', '/auth/users?page_size=1'], ['payments', 'admin', '/admin/payments'],
    ['attendance', 'organizer', `/events/${id}/attendance/summary`],
    ['ticket PNG', 'attendee', `/tickets/${fixture.ticket_ids[0]}/download`],
  ]) {
    for (let n = 0; n < 20; n++) {
      const result = await measure(label, role, path)
      if (label === 'search') assert.equal(result.total, 1)
    }
  }
  for (let n = 0; n < 10; n++) {
    const reg = await measure('reserve', 'guest', `/events/${id}/register`, { ticket_type_id: fixture.paidType })
    await measure('checkout', 'guest', `/registrations/${reg.id}/payment-demo`, { outcome: 'success' })
    await measure('cancel', 'guest', `/registrations/${reg.id}/cancel`, {})
  }
  const group = await measure('group booking', 'guest', `/events/${id}/register`, { ticket_type_id: fixture.paidType, quantity: 10 })
  const paid = await measure('group payment', 'guest', `/registrations/${group.id}/payment-demo`, { outcome: 'success' })
  assert.equal(paid.tickets.length, 10)
  for (const ticket of paid.tickets) {
    const { qr_token } = await measure('sign QR', 'guest', `/tickets/${ticket.id}/qr`)
    await measure('check-in', 'organizer', `/events/${id}/check-in`, { qr_token })
  }
  for (let n = 0; n < 5; n++) {
    for (const role of ['attendee', 'organizer', 'admin']) {
      const page = await open(role)
      const record = track(page)
      await time(`UI ${role}`, async () => {
        await page.goto(`/${role}`)
        await page.locator('.db-stat-value').first().waitFor()
        await page.waitForFunction(() => !document.querySelector('.db-skeleton') &&
          ![...document.querySelectorAll('.db-stat-value')].some(node => node.textContent.trim() === '—'))
      })
      record(role)
      await page.context().close()
    }
    const page = await open('attendee')
    const record = track(page)
    await time('UI home (fresh)', async () => {
      await page.goto('/home')
      await page.locator('#featured .event-card-title').first().waitFor()
    })
    record('home')
    await time('UI Explore', async () => {
      await page.locator('.nav-links a[href="/explore"]').first().click()
      await page.locator('#q').waitFor()
      await page.locator('article.event-card').first().waitFor()
    })
    record('Explore')
    await page.locator('#q').fill('Winter')
    await time('UI search', async () => {
      await page.getByRole('button', { name: 'Apply filters' }).click()
      await page.waitForFunction(() => document.querySelectorAll('article.event-card').length === 1)
    })
    record('search')
    await time('UI details', async () => {
      await page.getByRole('link', { name: /Winter Light Festival/ }).first().click()
      await page.getByRole('button', { name: 'Proceed to Checkout', disabled: false }).waitFor()
    })
    record('details')
    await time('UI checkout', async () => {
      await page.getByRole('button', { name: 'Proceed to Checkout' }).click()
      await page.getByRole('button', { name: /Complete Payment/ }).waitFor()
    })
    record('checkout')
    await page.goto(`/booking-confirmation/${fixture.registrationId}`)
    const download = page.getByRole('button', { name: 'Download Ticket' }).first()
    await download.waitFor()
    record('confirmation')
    await time('UI download', async () => {
      const ready = page.waitForEvent('download')
      await download.click()
      assert.equal(await (await ready).failure(), null)
    })
    record('download')
    await page.context().close()
  }
} finally {
  await browser.close()
  for (const [label, { runs, total, duplicates }] of counts) {
    console.log(`Requests ${label}: runs=${runs} total=${total} duplicates=${duplicates}`)
  }
  for (const [label, values] of samples) {
    values.sort((a, b) => a - b)
    const n = values.length
    const median = (values[Math.floor(n / 2)] + values[Math.floor((n - 1) / 2)]) / 2
    console.log(`${label}: n=${n} median=${median.toFixed(2)} p95=${values[Math.ceil(n * 0.95) - 1].toFixed(2)} ms`)
  }
}
