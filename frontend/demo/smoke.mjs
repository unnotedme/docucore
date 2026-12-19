// CI check that the real backend still boots and works inside Pyodide, exactly as the Pages demo runs it.
// Run: npm run demo:smoke   (needs network access to the Pyodide CDN and PyPI)
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { loadPyodide } from 'pyodide'

const here = new URL('.', import.meta.url)
const packages = JSON.parse(readFileSync(new URL('packages.json', here)))
execFileSync('sh', [fileURLToPath(new URL('build-bundle.sh', here))], { stdio: 'inherit' })

const py = await loadPyodide()
await py.loadPackage(packages.pyodide, { messageCallback: () => {} })
await py.pyimport('micropip').install(packages.pypi)
py.unpackArchive(new Uint8Array(readFileSync(new URL('../public/demo/docucore-backend.tar.gz', here))), 'gztar', { extractDir: '/home/pyodide/docucore' })
py.runPython('import sys; sys.path.insert(0, "/home/pyodide/docucore"); import bridge')
const handle = py.pyimport('bridge').handle

async function call(method, url, { token, form, multipart, raw } = {}) {
  const headers = token ? [['authorization', `Bearer ${token}`]] : []
  let body = null
  if (form) { headers.push(['content-type', 'application/x-www-form-urlencoded']); body = new TextEncoder().encode(new URLSearchParams(form).toString()) }
  if (multipart) { const req = new Request('http://x/', { method: 'POST', body: multipart }); headers.push(['content-type', req.headers.get('content-type')]); body = new Uint8Array(await req.arrayBuffer()) }
  const [status, , out] = (await handle(method, url, py.toPy(headers), body ? py.toPy(body) : null)).toJs()
  const text = new TextDecoder().decode(new Uint8Array(out))
  return raw ? { status, text } : { status, json: text ? JSON.parse(text) : null }
}
const expect = (ok, what) => { if (!ok) { console.error(`FAIL: ${what}`); process.exit(1) } console.log(`ok - ${what}`) }

expect((await call('GET', '/api/health')).status === 200, 'health check')
expect((await call('POST', '/api/auth/token', { form: { username: 'admin@example.edu', password: 'wrong' } })).status === 401, 'wrong password rejected')
const { json: { access_token: token } } = await call('POST', '/api/auth/token', { form: { username: 'reg1@example.edu', password: 'docucore-demo' } })
expect(Boolean(token), 'demo sign-in')
const students = (await call('GET', '/api/students', { token })).json
const grad = students.find((s) => s.program === 'Graduate')
const fd = new FormData()
fd.append('title', 'Official transcript')
fd.append('student_id', String(grad.id))
fd.append('file', new Blob(['Official transcript, cumulative GPA 3.9'], { type: 'text/plain' }), 'transcript.txt')
const up = await call('POST', '/api/documents', { token, multipart: fd })
expect(up.status === 201, 'upload')
expect(up.json.document_type?.code === 'TRANSCRIPT', 'auto-classified as transcript')
expect(up.json.department?.code === 'GRAD', 'routed to Graduate School by rule')
const file = await call('GET', `/api/documents/${up.json.id}/versions/1/file`, { token, raw: true })
expect(file.status === 200 && file.text.includes('GPA 3.9'), 'download returns the uploaded file')
console.log('Demo backend smoke test passed.')
