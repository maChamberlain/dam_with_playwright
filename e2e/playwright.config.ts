import { defineConfig, devices } from '@playwright/test'

const mvnw = process.platform === 'win32' ? '.\\mvnw.cmd' : './mvnw'

// Set E2E_PORT_OFFSET=10000 to run while the usual ports are in use.
const offset = Number(process.env.E2E_PORT_OFFSET ?? 0)
const backendPort = 8080 + offset
const frontendPort = 5173 + offset

export default defineConfig({
  testDir: './tests',
  outputDir: '../_temporary/playwright/results',
  reporter: 'line',
  use: { baseURL: `http://localhost:${frontendPort}`, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: `${mvnw} -B -q spring-boot:run`,
      cwd: '../backend',
      // A new store for each run, so tests never touch local content.
      env: {
        DAM_REPOSITORY_DIR: `../_temporary/e2e-repository/${Date.now()}`,
        SERVER_PORT: String(backendPort),
      },
      url: `http://localhost:${backendPort}/api/status`,
      timeout: 180_000,
    },
    {
      command: 'npm run dev',
      cwd: '../frontend',
      env: { FRONTEND_PORT: String(frontendPort), BACKEND_PORT: String(backendPort) },
      url: `http://localhost:${frontendPort}`,
    },
  ],
})
