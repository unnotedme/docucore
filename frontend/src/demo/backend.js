// GitHub Pages has no server, so the demo build answers fetch('/api/...') from a Web Worker running the
// real Python backend (see worker.js). Every page load starts from fresh demo data.
export const IS_DEMO = import.meta.env.VITE_DEMO === '1'

let worker
let nextId = 1
const pending = new Map()

export function startDemoBackend() {
  return new Promise((resolve, reject) => {
    worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }) => {
      if (data.type === 'ready') return resolve()
      if (data.type === 'failed') return reject(new Error(data.message))
      const p = pending.get(data.id)
      if (!p) return
      pending.delete(data.id)
      p(new Response(data.status === 204 ? null : data.body, { status: data.status, headers: data.headers }))
    }
    worker.onerror = (e) => reject(new Error(e.message || 'The demo backend failed to start'))
    worker.postMessage({ type: 'boot', bundleUrl: `${import.meta.env.BASE_URL}demo/docucore-backend.tar.gz` })

    const realFetch = window.fetch.bind(window)
    window.fetch = async (input, init) => {
      const req = new Request(input, init)
      const url = new URL(req.url)
      if (url.origin !== location.origin || !url.pathname.startsWith('/api/')) return realFetch(input, init)
      // Request serializes FormData into multipart bytes and sets the boundary header for us.
      const body = ['GET', 'HEAD'].includes(req.method) ? null : new Uint8Array(await req.arrayBuffer())
      const id = nextId++
      return new Promise((done) => {
        pending.set(id, done)
        worker.postMessage({ id, method: req.method, url: url.pathname + url.search, headers: [...req.headers], body })
      })
    }
  })
}
