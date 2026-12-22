// Regenerates the README screenshots in docs/screenshots/.
//
//   1. Start a fresh local stack: the API on :8000 with a newly seeded database, and `npm run dev`.
//   2. cd frontend && npm run screenshots          (WEB=http://localhost:5173 API=http://localhost:8000 by default)
//
// The script adds realistic sample documents through the API (only if there are none yet), then drives
// headless Chrome (CHROME=/path/to/chrome to override) with a throwaway profile.
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import puppeteer from 'puppeteer-core'

const WEB = process.env.WEB || 'http://localhost:5173'
const API = process.env.API || 'http://localhost:8000'
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const OUT = fileURLToPath(new URL('../../docs/screenshots/', import.meta.url))
const PASSWORD = 'docucore-demo'

// ---------- sample data ----------
const tokens = {}
async function token(email) {
  if (!tokens[email]) {
    const res = await fetch(`${API}/api/auth/token`, { method: 'POST', body: new URLSearchParams({ username: email, password: PASSWORD }) })
    if (!res.ok) throw new Error(`Sign-in failed for ${email}: ${res.status}`)
    tokens[email] = (await res.json()).access_token
  }
  return tokens[email]
}
async function api(email, method, path, { json, form } = {}) {
  const headers = { Authorization: `Bearer ${await token(email)}` }
  let body = form
  if (json) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(json) }
  const res = await fetch(`${API}/api${path}`, { method, headers, body })
  if (!res.ok) throw new Error(`${method} ${path} as ${email}: ${res.status} ${await res.text()}`)
  return res.status === 204 ? null : res.json()
}
function upload(email, title, filename, text, studentId) {
  const form = new FormData()
  form.append('title', title)
  if (studentId) form.append('student_id', String(studentId))
  form.append('file', new Blob([text], { type: 'text/plain' }), filename)
  return api(email, 'POST', '/documents', { form })
}

async function addSampleData() {
  if ((await api('admin@example.edu', 'GET', '/documents')).length) return console.log('Documents exist; keeping them.')
  const students = Object.fromEntries((await api('admin@example.edu', 'GET', '/students')).map((s) => [s.student_number, s.id]))
  const ana = 'ana.torres@student.example.edu', ben = 'ben.okafor@student.example.edu'

  const tr = await upload(ben, 'Official transcript, Fall 2026', 'transcript-fall-2026.txt', 'Official transcript. Cumulative GPA 3.8.')
  await api('grad1@example.edu', 'POST', `/documents/${tr.id}/approve`, { json: { comment: 'Verified against the registrar record.' } })

  await upload(ana, 'FAFSA 2027–28 submission', 'fafsa-2027.txt', 'FAFSA financial aid application with 1040 tax return.')

  const visa = await upload('intl1@example.edu', 'Form I-20 renewal', 'i20-renewal.txt', 'Form I-20, F-1 student visa, SEVIS ID N0012345.', students.S1003)
  await api('intl1@example.edu', 'POST', `/documents/${visa.id}/request-changes`, { json: { comment: 'The signature page is missing. Please upload the signed copy.' } })
  const v2 = new FormData()
  v2.append('file', new Blob(['Form I-20, F-1 student visa, signed.'], { type: 'text/plain' }), 'i20-renewal-signed.txt')
  v2.append('comment', 'Signed copy attached.')
  await api('intl1@example.edu', 'POST', `/documents/${visa.id}/versions`, { form: v2 })

  const acc = await upload(ana, 'Testing accommodation request', 'accommodation.txt', 'Accommodation request with a letter from my doctor.')
  await api('dss1@example.edu', 'POST', `/documents/${acc.id}/approve`, { json: { comment: 'Documentation is complete.' } })

  const ev = await upload('reg1@example.edu', 'Enrollment verification, Spring 2027', 'enrollment.txt', 'Proof of enrollment for Spring 2027.', students.S1003)
  await api('reg2@example.edu', 'POST', `/documents/${ev.id}/approve`, { json: { comment: 'Issued.' } })

  await upload(ana, 'Official transcript for study abroad', 'transcript-request.txt', 'Official transcript with grades and GPA.')
  await upload(ben, 'Enrollment verification for loan deferment', 'loan-deferment.txt', 'Proof of enrollment for my student loan servicer.')
  await upload(ben, 'Admission application, PhD Biology', 'phd-application.txt', 'Graduate admission application with personal statement and recommendation letter.')
  await upload(ana, 'Letter from my landlord', 'landlord-letter.txt', 'To whom it may concern.')
  const dup = await upload(ana, 'Transcript copy for scholarship', 'transcript-copy.txt', 'Unofficial transcript, grades and GPA.')
  await api('reg1@example.edu', 'POST', `/documents/${dup.id}/reject`, { json: { comment: 'Unofficial copies can’t be certified. Please request an official transcript.' } })
  console.log('Added sample documents.')
  return { visaId: visa.id }
}

// ---------- screenshots ----------
const SHOTS = [
  { name: 'login', path: '/login', as: null, theme: 'light' },
  { name: 'dashboard', path: '/', as: 'reg1@example.edu', theme: 'light' },
  { name: 'dashboard-dark', path: '/', as: 'reg1@example.edu', theme: 'dark' },
  { name: 'documents', path: '/documents', as: 'admin@example.edu', theme: 'light' },
  { name: 'document-detail', path: '/documents/VISA', as: 'intl1@example.edu', theme: 'light', fullPage: true },
  { name: 'upload', path: '/upload', as: 'ana.torres@student.example.edu', theme: 'light' },
  {
    name: 'routing', path: '/routing', as: 'admin@example.edu', theme: 'dark',
    async act(page) {
      await page.type('#t-title', 'Official transcript')
      await page.select('#t-student', String(await page.$$eval('#t-student option', (o) => o.find((x) => x.textContent.includes('Graduate'))?.value)))
      await page.click('form button.btn-primary')
      await new Promise((r) => setTimeout(r, 700))
    },
  },
  { name: 'audit', path: '/audit', as: 'admin@example.edu', theme: 'light' },
  { name: 'settings', path: '/settings', as: 'ana.torres@student.example.edu', theme: 'dark' },
  {
    name: 'mobile-menu', path: '/documents', as: 'reg1@example.edu', theme: 'light', viewport: { width: 390, height: 844 },
    async act(page) { await page.click('[aria-controls=sidebar]'); await new Promise((r) => setTimeout(r, 500)) },
  },
]

const seeded = await addSampleData()
const visaId = seeded?.visaId ?? (await api('admin@example.edu', 'GET', '/documents')).find((d) => d.title.startsWith('Form I-20'))?.id
mkdirSync(OUT, { recursive: true })
const profile = mkdtempSync(join(tmpdir(), 'docucore-shots-'))
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, userDataDir: profile, args: ['--hide-scrollbars', '--font-render-hinting=none'] })
try {
  for (const shot of SHOTS) {
    const page = await browser.newPage()
    await page.setViewport({ ...(shot.viewport || { width: 1280, height: 800 }), deviceScaleFactor: 2 })
    await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }])
    const auth = shot.as ? await token(shot.as) : null
    await page.evaluateOnNewDocument((t, theme) => {
      localStorage.setItem('docucore.theme', theme)
      if (t) localStorage.setItem('docucore.token', t); else localStorage.removeItem('docucore.token')
    }, auth, shot.theme)
    await page.goto(WEB + shot.path.replace('VISA', String(visaId)), { waitUntil: 'networkidle0' })
    await page.waitForSelector('h1')
    await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; caret-color: transparent !important; }' })
    if (shot.act) await shot.act(page)
    await page.evaluate(() => document.activeElement?.blur())
    await new Promise((r) => setTimeout(r, 400))
    if (shot.fullPage) {
      // Grow the window to the page height instead of using fullPage, so 100vh elements (the sidebar) span it all.
      const height = await page.evaluate(() => document.documentElement.scrollHeight)
      await page.setViewport({ width: 1280, height, deviceScaleFactor: 2 })
      await new Promise((r) => setTimeout(r, 400))
    }
    await page.screenshot({ path: join(OUT, `${shot.name}.png`) })
    console.log(`saved docs/screenshots/${shot.name}.png`)
    await page.close()
  }
} finally {
  await browser.close()
  rmSync(profile, { recursive: true, force: true })
}
// Open keep-alive sockets can hold the event loop; we're done.
process.exit(0)
