import { defineConfig, devices } from '@playwright/test'

/**
 * Browser e2e for the online learning platform (doc reader + igclass).
 *
 * Expects an already running app (default http://localhost:3000) with the doc
 * and igclass modules enabled and seeded content:
 *
 *   ENABLED_MODULES=doc,igclass DOC_ENABLED=true IGCLASS_ENABLED=true pnpm dev
 *   pnpm test:browser
 *
 * Set E2E_SESSION_COOKIE to reuse a logged-in session when CAPTCHA is enabled.
 */
export default defineConfig({
  testDir: 'test/browser',
  testMatch: '**/*.pw.ts',
  timeout: 120_000,
  expect: { timeout: 60_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: process.env.E2E_BASE_URL || 'http://localhost:3000',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure'
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } }
  ]
})
