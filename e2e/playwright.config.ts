import { defineConfig, devices } from '@playwright/test'

const mvnw = process.platform === 'win32' ? '.\\mvnw.cmd' : './mvnw'

export default defineConfig({
  testDir: './tests',
  outputDir: '../_temporary/playwright/results',
  reporter: 'line',
  use: { baseURL: 'http://localhost:5173', trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: `${mvnw} -B -q spring-boot:run`,
      cwd: '../backend',
      // A new store for each run, so tests never touch local content.
      env: { DAM_REPOSITORY_DIR: `../_temporary/e2e-repository/${Date.now()}` },
      url: 'http://localhost:8080/api/status',
      timeout: 180_000,
    },
    {
      command: 'npm run dev',
      cwd: '../frontend',
      url: 'http://localhost:5173',
    },
  ],
})
