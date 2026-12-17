import { defineConfig, devices } from '@playwright/test'

const external = process.env.PRINTFLOW_TEST_URL
const browser = process.env.PRINTFLOW_TEST_BROWSER
const device = browser === 'firefox' ? devices['Desktop Firefox'] : browser === 'webkit' ? devices['Desktop Safari'] : devices['Desktop Chrome']
export default defineConfig({
  testDir: './tests/e2e',
  use: {
    ...device,
    baseURL: external || 'http://localhost:4173',
    launchOptions: { timeout: 30000, executablePath: process.env.PRINTFLOW_CHROME },
    trace: 'retain-on-failure',
  },
  webServer: external ? undefined : {
    command: 'npm run dev -- --host localhost --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: true,
  },
  workers: 1,
  timeout: 60000,
  expect: { timeout: 10000 },
})
