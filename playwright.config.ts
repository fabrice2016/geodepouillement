import { defineConfig, devices } from '@playwright/test'

// Tests d'écran : parcours principaux rejoués dans un vrai navigateur (Chromium de Playwright, profil neuf à chaque test :
// les données du projet sont isolées de celles du navigateur habituel). Réutilise le serveur de développement s'il tourne déjà
// (Vite refuse un second serveur sur le même projet), sinon le démarre. PW_URL=http://localhost:5173/ : utilise ce serveur-là.
const URL = process.env.PW_URL
// PW_CHANNEL=msedge (ou chrome) : navigateur installé sur le poste, sans télécharger le Chromium de Playwright
const CHANNEL = process.env.PW_CHANNEL
export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.e2e.ts',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  retries: 0,
  reporter: [['list']],
  use: { baseURL: URL ?? 'http://localhost:5176/', locale: 'fr-FR', viewport: { width: 1440, height: 900 }, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 }, ...(CHANNEL ? { channel: CHANNEL } : {}) } }],
  webServer: URL ? undefined : { command: 'npx vite --port 5176 --strictPort', url: 'http://localhost:5176/', reuseExistingServer: true, timeout: 60_000 },
})
