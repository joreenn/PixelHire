import { defineConfig, devices } from '@playwright/test'

const url = 'http://127.0.0.1:4173'

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 45_000,
  reporter: 'list',
  use: { ...devices['Desktop Chrome'], baseURL: url, trace: 'retain-on-failure' },
  webServer: {
    command: 'npm run dev:demo -- --port 4173 --strictPort --bypass-lock',
    url: `${url}/api/health`,
    timeout: 60_000,
    reuseExistingServer: false,
  },
})
