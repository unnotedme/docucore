const TOKEN_KEY = 'docucore.token'

export const getToken = () => localStorage.getItem(TOKEN_KEY)
export const setToken = (t) => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY))

export class ApiError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

async function request(path, { method = 'GET', json, form, raw = false } = {}) {
  const headers = {}
  const token = getToken()
  if (token) headers.Authorization = `Bearer ${token}`
  let body
  if (json !== undefined) {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(json)
  } else if (form) {
    body = form
  }
  const res = await fetch(`/api${path}`, { method, headers, body })
  if (res.status === 401 && path !== '/auth/token') {
    setToken(null)
    window.location.assign(`${import.meta.env.BASE_URL}login?expired=1`)
  }
  if (!res.ok) {
    let detail = res.statusText
    try {
      const data = await res.json()
      detail = typeof data.detail === 'string' ? data.detail : data.detail?.map((d) => d.msg).join('; ')
    } catch { /* not JSON */ }
    throw new ApiError(res.status, detail || `Request failed (${res.status})`)
  }
  if (raw) return res
  return res.status === 204 ? null : res.json()
}

// Sign-out uses plain fetch: an expired token must not trigger the 401 redirect above.
export async function logoutRequest() {
  const token = getToken()
  if (!token) return
  try {
    await fetch('/api/auth/logout', { method: 'POST', headers: { Authorization: `Bearer ${token}` } })
  } catch { /* offline: still sign out locally */ }
}

export const api = {
  get: (p) => request(p),
  post: (p, json) => request(p, { method: 'POST', json: json ?? {} }),
  put: (p, json) => request(p, { method: 'PUT', json }),
  del: (p) => request(p, { method: 'DELETE' }),
  upload: (p, form) => request(p, { method: 'POST', form }),
  login: (email, password) => {
    const form = new URLSearchParams({ username: email, password })
    return fetch('/api/auth/token', { method: 'POST', body: form }).then(async (r) => {
      if (!r.ok) throw new ApiError(r.status, (await r.json()).detail)
      return r.json()
    })
  },
  async download(docId, version, filename) {
    const res = await request(`/documents/${docId}/versions/${version}/file`, { raw: true })
    const url = URL.createObjectURL(await res.blob())
    const a = Object.assign(document.createElement('a'), { href: url, download: filename })
    a.click()
    URL.revokeObjectURL(url)
  },
}

export const ROLE_LABELS = { admin: 'Administrator', staff: 'Reviewer', student: 'Student' }

export const STATUS_LABELS = {
  submitted: 'Submitted',
  in_review: 'In review',
  changes_requested: 'Changes requested',
  approved: 'Approved',
  rejected: 'Rejected',
}

export const fmtDate = (d) => (d ? new Date(d).toLocaleString() : '—')
export const fmtSize = (n) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`)
