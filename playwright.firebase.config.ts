import { defineConfig } from '@playwright/test'
import base from './playwright.config'

const url = 'http://127.0.0.1:5180'

export default defineConfig({
  ...base,
  testDir: './tests/firebase',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  use: { ...base.use, baseURL: url },
  webServer: {
    command: 'npm run dev:firebase -- --port 5180 --strictPort --bypass-lock',
    url: `${url}/api/health`,
    timeout: 60_000,
    reuseExistingServer: false,
  },
})
