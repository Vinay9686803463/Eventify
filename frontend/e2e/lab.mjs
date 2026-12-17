import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'

export const base = process.env.E2E_BASE_URL
export const api = process.env.E2E_API_URL
for (const url of [base, api]) assert.equal(new URL(url).hostname, '127.0.0.1')
assert.notEqual(new URL(api).origin, base)
export const fixture = JSON.parse(readFileSync(process.env.E2E_FIXTURE_PATH, 'utf8'))
export const browser = await chromium.launch({
  executablePath: process.env.E2E_CHROMIUM_PATH, chromiumSandbox: true,
})
const sessions = new Map()
export async function session(role) {
  if (!role) return {}
  if (!sessions.has(role)) {
    const [email, password] = fixture[role]
    const response = await fetch(`${api}/auth/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }), redirect: 'error',
    })
    assert.equal(response.status, 200, `${role} login`)
    sessions.set(role, await response.json())
  }
  return sessions.get(role)
}

export async function open(role, width = 1440, colorScheme = 'light') {
  const { access_token, refresh_token } = await session(role)
  const context = await browser.newContext({
    baseURL: base, viewport: { width, height: 900 }, colorScheme, reducedMotion: 'reduce',
    storageState: role ? { cookies: [], origins: [{ origin: base, localStorage: [
      { name: 'token', value: access_token }, { name: 'refresh_token', value: refresh_token },
    ] }] } : undefined,
  })
  const page = await context.newPage()
  page.setDefaultTimeout(12000)
  return page
}
