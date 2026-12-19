// Screen-reader announcements for results that do not move focus (approvals, uploads, saved rules...).
// App renders one polite live region with id "announcer"; this writes into it.
let timer

export function announce(message) {
  const el = document.getElementById('announcer')
  if (!el) return
  el.textContent = ''
  clearTimeout(timer)
  // A short delay makes screen readers treat a repeated message as new.
  timer = setTimeout(() => { el.textContent = message }, 60)
}
