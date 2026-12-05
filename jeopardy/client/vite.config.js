import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'

// Merry Doomsday team-Jeopardy client.
// Dev: `vite jeopardy/client` on :5174, socket traffic proxied to the server on :3002.
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  plugins: [react()],
  server: {
    port: 5174,
    // shared/ (hero list + picker) lives at the repo root, outside this Vite root
    fs: { allow: [fileURLToPath(new URL('../..', import.meta.url))] },
    proxy: {
      '/socket.io': { target: 'http://localhost:3002', ws: true },
      '/api': 'http://localhost:3002',
    },
  },
  build: { outDir: 'dist', emptyOutDir: true },
})
