import { defineConfig } from '@playwright/test';

const port = Number(process.env.E2E_PORT || 4173);
const baseURL = `http://127.0.0.1:${port}`;
const localChrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

for (const key of ['HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'http_proxy', 'https_proxy', 'all_proxy']) delete process.env[key];
process.env.NO_PROXY = 'localhost,127.0.0.1';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60_000,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  preserveOutput: 'always',
  reporter: 'list',
  use: {
    baseURL,
    browserName: 'chromium',
    viewport: { width: 1365, height: 768 },
    launchOptions: process.env.CI ? {} : { executablePath: localChrome },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'npm start',
    env: {
      ...process.env,
      PORT: String(port),
      NODE_ENV: 'test',
      OTP_MODE: 'demo',
      APP_BASE_PATH: '/2026-autumn-events',
      TUTORIAL_URL: `http://127.0.0.1:${port}/2026-autumn-events/demo/tutorial`,
      DATABASE_PATH: '.local-data/minimal-e2e-v3.db',
      ADMIN_PASSWORD: 'admin-password',
      ADMIN_LOGINS_PER_IP_15_MINUTES: '100',
    },
    url: `${baseURL}/healthz`,
    reuseExistingServer: false,
    timeout: 30_000,
  },
  outputDir: 'output/playwright/minimal-demo',
});
