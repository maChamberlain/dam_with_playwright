import { Agent } from 'node:http'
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
    // Not localhost, which is tried as IPv6 too. The backend only answers on IPv4, and when that is slow on a
    // busy computer, trying both can fail.
    // Connections are used again. With a new one for each request, a few test runs in a row use up the ports of
    // the computer, and then some requests time out.
    proxy: { '/api': { target: `http://127.0.0.1:${backendPort}`, agent: new Agent({ keepAlive: true }) } },
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test-setup.ts',
  },
})
