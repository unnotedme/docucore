import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// The in-browser demo loads this exact Pyodide release from the CDN; the smoke test uses the npm copy.
const pyodideVersion = JSON.parse(readFileSync(new URL('./node_modules/pyodide/package.json', import.meta.url))).version

export default defineConfig({
  // GitHub Pages serves the site from /<repo>/; the deploy workflow sets VITE_BASE.
  base: process.env.VITE_BASE || '/',
  define: { __PYODIDE_VERSION__: JSON.stringify(pyodideVersion) },
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': process.env.API_URL || 'http://localhost:8000' },
  },
})
