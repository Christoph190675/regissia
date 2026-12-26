import { defineConfig, devices } from '@playwright/test'

// Fausse IA : les parcours n'appellent jamais un vrai fournisseur.
const AI_TEST_URL = 'http://127.0.0.1:4010'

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
      command: 'node apps/api/test/fake-ai.ts',
      cwd: '..',
      env: { AI_TEST_URL },
      url: AI_TEST_URL,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: 'npm run migrate && npm run start -w apps/api',
      cwd: '..',
      env: { AI_TEST_URL },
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
