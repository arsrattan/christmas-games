import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'

// Multiverse Face-Off client.
// Dev: `vite faceoff/client` on :5175, socket traffic proxied to the server on :3003.
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  plugins: [react()],
  server: {
    port: 5175,
    fs: { allow: [fileURLToPath(new URL('../..', import.meta.url))] }, // shared/ lives at the repo root
    proxy: {
      '/socket.io': { target: 'http://localhost:3003', ws: true },
    },
  },
  build: { outDir: 'dist', emptyOutDir: true },
})
