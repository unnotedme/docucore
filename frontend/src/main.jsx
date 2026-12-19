import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App.jsx'
import { IS_DEMO, startDemoBackend } from './demo/backend.js'
import './styles.css'

const root = createRoot(document.getElementById('root'))

function renderApp() {
  root.render(
    <StrictMode>
      <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '') || '/'}>
        <App />
      </BrowserRouter>
    </StrictMode>,
  )
}

function BootScreen({ error }) {
  return (
    <main className="boot">
      <div className="boot-card">
        <div className="brand-mark" aria-hidden="true">D</div>
        <h1>DocuCore demo</h1>
        {error ? (
          <div role="alert">
            <p>The demo couldn’t start: {error}</p>
            <button className="btn btn-primary" onClick={() => location.reload()}>Try again</button>
          </div>
        ) : (
          <div role="status">
            <span className="boot-spinner" aria-hidden="true" />
            <p>Starting the backend in your browser… The first visit takes a few seconds.</p>
          </div>
        )}
        <p className="muted boot-note">Everything runs on this device. Nothing you upload is sent anywhere, and the data resets when you reload.</p>
      </div>
    </main>
  )
}

if (IS_DEMO) {
  document.title = 'Starting · DocuCore demo'
  root.render(<BootScreen />)
  startDemoBackend().then(renderApp, (e) => root.render(<BootScreen error={e.message} />))
} else {
  renderApp()
}
