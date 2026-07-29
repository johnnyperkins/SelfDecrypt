import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e',
  // Builds dist/ once so the dist-artifact test exercises the shipped file.
  globalSetup: './e2e/globalSetup.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    // Dedicated port so a dev server from another project on vite's
    // default 5173 is never mistaken for this app (reuseExistingServer).
    baseURL: 'http://localhost:5187',
    trace: 'on-first-retry',
  },
  webServer: {
    command: 'npm run dev -- --port 5187 --strictPort',
    url: 'http://localhost:5187',
    reuseExistingServer: !process.env.CI,
  },
  // All three engines, because the riskiest surfaces here are exactly the ones
  // that differ between them: file:// origin rules, navigator.clipboard, and
  // blob download timing - the last of which has already caused one bug.
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'firefox', use: { browserName: 'firefox' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],
})
