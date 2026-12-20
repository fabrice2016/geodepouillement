import { defineConfig, devices } from '@playwright/test'

// Tests d'écran : parcours principaux rejoués dans un vrai navigateur (Chromium de Playwright, profil neuf à chaque test :
// les données du projet sont isolées de celles du navigateur habituel). Réutilise le serveur de développement s'il tourne déjà
// (Vite refuse un second serveur sur le même projet), sinon le démarre.
export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.e2e.ts',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  retries: 0,
  reporter: [['list']],
  use: { baseURL: 'http://localhost:5176/', locale: 'fr-FR', viewport: { width: 1440, height: 900 }, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } }],
  webServer: { command: 'npx vite --port 5176 --strictPort', url: 'http://localhost:5176/', reuseExistingServer: true, timeout: 60_000 },
})
