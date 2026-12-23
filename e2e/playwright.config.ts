import { defineConfig, devices } from '@playwright/test'

// Démarre l'application si elle ne tourne pas déjà. La base et la boîte e-mail
// de test doivent être lancées (npm run base).
export default defineConfig({
  testDir: '.',
  testMatch: '*.e2e.ts',
  timeout: 60_000,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: { baseURL: 'http://localhost:5173', locale: 'fr-FR', trace: 'retain-on-failure' },
  projects: [
    { name: 'chrome', use: devices['Desktop Chrome'] },
    { name: 'firefox', use: devices['Desktop Firefox'] },
    { name: 'safari-iphone', use: devices['iPhone 15'] },
  ],
  webServer: [
    {
      command: 'npm run migrate && npm run start -w apps/api',
      cwd: '..',
      url: 'http://127.0.0.1:3000/api/health',
      reuseExistingServer: !process.env.CI,
    },
    {
      command: 'npm run dev -w apps/web',
      cwd: '..',
      url: 'http://localhost:5173',
      reuseExistingServer: !process.env.CI,
    },
  ],
})
