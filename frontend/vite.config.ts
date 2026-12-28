import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// The end-to-end tests set these to run beside a server that is already up.
const port = Number(process.env.FRONTEND_PORT ?? 5173)
const backendPort = Number(process.env.BACKEND_PORT ?? 8080)

export default defineConfig({
  plugins: [react()],
  // One for each port, so that two servers do not rebuild each other's.
  cacheDir: `node_modules/.vite/${port}`,
  server: {
    port,
    strictPort: true,
    proxy: { '/api': `http://localhost:${backendPort}` },
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test-setup.ts',
  },
})
