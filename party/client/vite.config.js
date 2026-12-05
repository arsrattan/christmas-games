import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'

// The party hub client: lobby + both games' views in one bundle.
// Dev: `npm run dev` (hub server on :3000, this on :5173 with socket/API traffic proxied).
const target = 'http://localhost:3000'
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  plugins: [react()],
  server: {
    port: 5173,
    // the games' clients and shared/ live outside this Vite root
    fs: { allow: [fileURLToPath(new URL('../..', import.meta.url))] },
    proxy: {
      '/socket.io': { target, ws: true },
      '/api': target,
      '/team-icons': target,
      '/photos': target,
    },
  },
  build: { outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 900 },
})
