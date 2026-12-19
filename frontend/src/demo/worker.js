// Runs the real DocuCore FastAPI backend inside the browser with Pyodide (Python on WebAssembly).
// The main thread sends API requests here; nothing leaves the visitor's browser.
/* global __PYODIDE_VERSION__ */
import packages from '../../demo/packages.json'

const PYODIDE = `https://cdn.jsdelivr.net/pyodide/v${__PYODIDE_VERSION__}/full/`

async function boot(bundleUrl) {
  const { loadPyodide } = await import(/* @vite-ignore */ `${PYODIDE}pyodide.mjs`)
  const py = await loadPyodide({ indexURL: PYODIDE })
  await py.loadPackage(packages.pyodide)
  await py.pyimport('micropip').install(packages.pypi)
  const bundle = await fetch(bundleUrl)
  if (!bundle.ok) throw new Error(`Could not load the demo backend (${bundle.status})`)
  py.unpackArchive(await bundle.arrayBuffer(), 'gztar', { extractDir: '/home/pyodide/docucore' })
  py.runPython(`
import sys
sys.path.insert(0, "/home/pyodide/docucore")
import bridge
`)
  return py.pyimport('bridge').handle
}

let ready
self.onmessage = async ({ data }) => {
  if (data.type === 'boot') {
    ready = boot(data.bundleUrl)
    try {
      await ready
      self.postMessage({ type: 'ready' })
    } catch (e) {
      self.postMessage({ type: 'failed', message: String(e?.message || e) })
    }
    return
  }
  const { id, method, url, headers, body } = data
  try {
    const handle = await ready
    const result = await handle(method, url, headers, body)
    const [status, outHeaders, outBody] = result.toJs()
    result.destroy()
    const bytes = new Uint8Array(outBody)
    self.postMessage({ id, status, headers: outHeaders, body: bytes }, [bytes.buffer])
  } catch (e) {
    const msg = new TextEncoder().encode(JSON.stringify({ detail: `Demo backend error: ${e?.message || e}` }))
    self.postMessage({ id, status: 500, headers: [['content-type', 'application/json']], body: msg })
  }
}
