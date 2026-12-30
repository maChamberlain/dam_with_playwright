import { defineConfig, devices } from '@playwright/test'

const mvnw = process.platform === 'win32' ? '.\\mvnw.cmd' : './mvnw'

// Set E2E_PORT_OFFSET=10000 to run while the usual ports are in use.
const offset = Number(process.env.E2E_PORT_OFFSET ?? 0)
const backendPort = 8080 + offset
const frontendPort = 5173 + offset

// The session of the owner that every test is signed in as.
const state = `../_temporary/playwright/owner-${backendPort}.json`

export default defineConfig({
  testDir: './tests',
  outputDir: '../_temporary/playwright/results',
  reporter: 'line',
  use: { baseURL: `http://127.0.0.1:${frontendPort}`, trace: 'retain-on-failure' },
  projects: [
    { name: 'setup', testMatch: 'owner.setup.ts', metadata: { state }, use: { ...devices['Desktop Chrome'] } },
    {
      name: 'chromium',
      testIgnore: 'api/trash.spec.ts',
      use: { ...devices['Desktop Chrome'], storageState: state },
      dependencies: ['setup'],
    },
    // It empties the trash, also of what other tests are about to put back. So it waits for them.
    {
      name: 'trash',
      testMatch: 'api/trash.spec.ts',
      use: { ...devices['Desktop Chrome'], storageState: state },
      dependencies: ['chromium'],
    },
  ],
  webServer: [
    {
      command: `${mvnw} -B -q spring-boot:run`,
      cwd: '../backend',
      // A new store for each run, so tests never touch local content.
      env: {
        DAM_REPOSITORY_DIR: `../_temporary/e2e-repository/${Date.now()}`,
        SERVER_PORT: String(backendPort),
      },
      url: `http://127.0.0.1:${backendPort}/api/status`,
      timeout: 180_000,
    },
    {
      // One address, as trying both that localhost has can fail on a busy computer.
      command: 'npm run dev -- --host 127.0.0.1',
      cwd: '../frontend',
      env: { FRONTEND_PORT: String(frontendPort), BACKEND_PORT: String(backendPort) },
      url: `http://127.0.0.1:${frontendPort}`,
    },
  ],
})
