// Run with `python -m tests.email_preview` on disposable PostgreSQL only.
import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync, unlinkSync, watch } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const { E2E_BASE_URL: base, E2E_API_URL: api, E2E_MAIL_DIR: directory } = process.env
if (!directory || ![base, api].every((url) => new URL(url).hostname === '127.0.0.1')) {
  throw new Error('Set loopback E2E_BASE_URL, E2E_API_URL and private E2E_MAIL_DIR')
}
const spec = await (await fetch(new URL('/openapi.json', api))).json()
if (spec.info.title !== 'Eventify isolated mail preview') throw new Error('Wrong test API')

const browser = await chromium.launch({ executablePath: process.env.E2E_CHROMIUM_PATH })
let passed = 0
let stage = 'setup'
function check(condition, label) {
  stage = label
  if (!condition) throw new Error('Assertion failed')
  passed += 1
  console.log(`PASS ${label}`)
}

// The worker writes out links only, never the whole email. Wait for an actual
// filesystem change if the API response beats the worker. Don't log URLs.
function mail(file, count) {
  return new Promise((resolve, reject) => {
    const watcher = watch(directory, read)
    const timer = setTimeout(() => {
      watcher.close()
      reject(new Error('Missing capture'))
    }, 5000)
    function read() {
      if (!existsSync(file)) return
      const lines = readFileSync(file, 'utf8').split('\n').slice(0, -1)
      if (lines.length < count) return
      clearTimeout(timer)
      watcher.close()
      resolve(lines.map((line) => new URL(JSON.parse(line))))
    }
    read()
  })
}

async function exercise(width) {
  const local = `mail-${randomBytes(8).toString('hex')}`
  const email = `${local}@example.com`
  const file = join(directory, `${local}.jsonl`)
  const password = randomBytes(12).toString('hex')
  const next = randomBytes(12).toString('hex')
  const context = await browser.newContext({ viewport: { width, height: 850 } })
  const page = await context.newPage()
  page.setDefaultTimeout(8000)
  const authPosts = new Map()
  let errors = 0
  let leaked = false
  page.on('pageerror', () => { errors++ })
  await context.route('**/*', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    if (url.searchParams.has('token') || req.headers().referer?.includes('token=')) leaked = true
    if (url.origin !== base && !req.url().startsWith(`${api}/`)) return route.abort()
    if (req.method() === 'POST') authPosts.set(url.pathname, (authPosts.get(url.pathname) || 0) + 1)
    return route.continue()
  })
  const postCount = (path) => authPosts.get(`/api/v1/auth/${path}`) || 0
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)
  const button = (name) => page.getByRole('button', { name, exact: true })
  const visible = (text) => page.getByText(text, { exact: true }).first().waitFor()
  const alert = (pattern) => page.getByRole('alert').filter({ hasText: pattern }).waitFor()
  const clean = () => !page.url().includes('token=')
  const reset = async (confirmation) => {
    await page.locator('#reset-new').fill(next)
    await page.locator('#reset-confirm').fill(confirmation)
    await button('Set new password').click()
  }
  try {
    console.log(`Email flows: ${width}px`)
    stage = 'register'
    await page.goto(`${base}/register`)
    await page.getByLabel(/Full name/i).fill('Email Test')
    await page.getByLabel(/Email address/i).fill(email)
    await page.getByLabel(/^Password$/i).fill(password)
    await page.getByLabel(/Confirm password/i).fill(password)
    await button('Create Account').click()
    await page.waitForURL((url) => url.pathname !== '/register')
    const links = await mail(file, 2)
    const first = links.find((url) => url.pathname === '/verify-email')
    check(links.length === 2 && links.some((url) => url.href === `${base}/explore`) &&
      first?.hash.startsWith('#token='), 'welcome + separate verification links')
    await page.goto(`${base}/attendee/profile`)
    await visible('Not verified')
    check(await fits(), 'unverified account can open profile without overflow')
    await button('Resend verification email').click()
    await page.getByRole('status').filter({ hasText: /Verification requested/i }).waitFor()
    const resend = (await mail(file, 3))[2]
    check(postCount('verify-email/request') === 1 && resend.href !== first.href &&
      resend.pathname === '/verify-email', 'resend generates one new link')
    stage = 'verification and profile badge'
    await page.goto(resend.href)
    await visible('Your email is verified. Thank you!')
    check(clean() && postCount('verify-email/confirm') === 1 && await fits(),
      'one verification POST, link scrubbed')
    await page.getByRole('link', { name: 'Go to profile' }).click()
    await visible('Verified')
    await page.reload()
    await visible('Verified')
    check(await button('Resend verification email').count() === 0, 'badge survives reload, resend hidden')
    const refresh = await page.evaluate(() => localStorage.getItem('refresh_token'))
    await page.evaluate(() => localStorage.clear())
    await page.goto(`${base}/verify-email`)
    await alert(/No verification token/)
    await page.goto(`${base}/verify-email#token=invalid.invalid.invalid`)
    await alert(/invalid or has expired/)
    check(clean() && await fits(), 'missing and invalid verification links')
    await page.goto(`${base}/login`)
    await page.goto(resend.href)
    await visible('Your email is verified. Thank you!')
    check(postCount('verify-email/confirm') === 3 && await page.evaluate(() => !localStorage.getItem('token')),
      'repeated confirmation works signed out without creating a session')

    stage = 'forgot-password errors'
    await page.goto(`${base}/login`)
    await page.getByRole('link', { name: 'Forgot password?' }).click()
    await page.locator('#forgot-email').fill(`absent-${email}`)
    const forgot = `${api}/auth/forgot-password`
    await page.route(forgot, (route) => route.abort(), { times: 1 })
    await button('Send reset link').click()
    await alert(/check your connection/i)
    await page.route(forgot, (route) => route.fulfill({
      status: 429, json: { code: 'rate_limited' },
    }), { times: 1 })
    await button('Send reset link').click()
    await alert(/too many requests/i)
    check(await fits(), 'offline and rate-limit errors allow retry')
    await button('Send reset link').click()
    const status = page.getByRole('status').filter({ hasText: /15 minutes/ })
    const generic = await status.innerText()
    await page.goto(`${base}/forgot-password`)
    await page.locator('#forgot-email').fill(email)
    await button('Send reset link').click()
    check(generic === await status.innerText() && !generic.includes(email) && await fits(),
      'same response for unknown and registered addresses')
    const recovery = (await mail(file, 4))[3]
    check(recovery.pathname === '/reset-password' && recovery.hash.startsWith('#token='),
      'captured reset link is fragment-only')
    stage = 'password reset'
    await page.goto(`${base}/reset-password`)
    await alert(/No reset token/)
    await page.goto(recovery.href)
    await reset(password)
    await alert(/do not match/)
    check(postCount('reset-password') === 0 && clean() && await fits(), 'password mismatch blocked locally')
    await reset(next)
    await visible('Password updated. Redirecting to sign in…')
    await page.waitForURL(`${base}/login`)
    check(postCount('reset-password') === 1, 'password reset redirects to login')
    await page.goto(recovery.href)
    await reset(next)
    await alert(/invalid or has expired/)
    check(clean() && !leaked && await fits(), 'used link rejected, no token sent in URL or referrer')
    const stale = await context.request.post(`${api}/auth/refresh`, { data: { refresh_token: refresh } })
    check(stale.status() === 401, 'pre-reset refresh token rejected')
    stage = 'sign-in after password reset'
    await page.goto(`${base}/attendee?section=tickets`)
    await page.locator('#login-email').fill(email)
    await page.locator('#login-password').fill(password)
    await button('Sign In').click()
    await visible('Invalid email or password')
    await page.locator('#login-password').fill(next)
    await button('Sign In').click()
    await page.getByRole('heading', { name: 'My tickets', exact: true }).first().waitFor()
    check(page.url().endsWith('section=tickets'), 'new password works and restores booking email destination')
    await page.goto(`${base}/attendee?section=bookings`)
    await page.getByRole('heading', { name: 'My bookings', exact: true }).first().waitFor()
    check(errors === 0 && await fits(), 'bookings destination, no browser exceptions or overflow')
  } finally {
    await context.close()
    if (existsSync(file)) unlinkSync(file)
  }
}

try {
  for (const width of [1440, 360]) await exercise(width)
  console.log(`Email checks passed: ${passed}`)
} catch (error) {
  // Playwright traces can include URLs or form data; keep failure output safe.
  const location = error.stack?.match(/email\.spec\.mjs:\d+:\d+/)?.[0] || ''
  console.error(`FAIL ${stage} (${error.name}, ${location})`)
  process.exitCode = 1
} finally {
  await browser.close()
}
