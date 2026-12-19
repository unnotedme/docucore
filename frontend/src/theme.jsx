import { useEffect, useState } from 'react'
import { announce } from './announce.js'
import Icon from './components/Icon.jsx'

const KEY = 'docucore.theme'
export const THEME_OPTIONS = [
  { value: 'light', label: 'Light', icon: 'sun', description: 'Dark text on light backgrounds.' },
  { value: 'dark', label: 'Dark', icon: 'moon', description: 'Light text on dark backgrounds. Easier in low light.' },
  { value: 'system', label: 'Match system', icon: 'monitor', description: 'Follows your device setting automatically.' },
]

// index.html applies the saved theme before first paint; this keeps it in sync afterwards.
export function applyTheme(theme) {
  const root = document.documentElement
  if (theme === 'system') root.removeAttribute('data-theme')
  else root.setAttribute('data-theme', theme)
}

export function useTheme() {
  const [theme, setTheme] = useState(() => localStorage.getItem(KEY) || 'system')
  useEffect(() => {
    applyTheme(theme)
    localStorage.setItem(KEY, theme)
  }, [theme])
  return [theme, setTheme]
}

/** Theme picker for the Settings page: a native radio group shown as preview cards. */
export function ThemeOptions() {
  const [theme, setTheme] = useTheme()
  return (
    <fieldset className="theme-options">
      <legend className="label">Theme</legend>
      <div className="theme-grid">
        {THEME_OPTIONS.map((o) => (
          <label key={o.value} className="theme-card">
            <input type="radio" name="theme" value={o.value} checked={theme === o.value}
              aria-labelledby={`theme-${o.value}-title`} aria-describedby={`theme-${o.value}-desc`}
              onChange={() => { setTheme(o.value); announce(`Theme set to ${o.label}`) }} />
            <span className={`theme-preview ${o.value}`} aria-hidden="true">
              <span className="tp-side" /><span className="tp-main"><span className="tp-bar" /><span className="tp-card" /><span className="tp-card short" /></span>
            </span>
            <span className="theme-card-body">
              <span className="theme-card-title"><Icon name={o.icon} size={16} /><span id={`theme-${o.value}-title`}>{o.label}</span><Icon name="check" size={16} className="theme-check" strokeWidth={2.4} /></span>
              <span id={`theme-${o.value}-desc`} className="small muted">{o.description}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}
