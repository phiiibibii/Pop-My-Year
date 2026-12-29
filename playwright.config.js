import { defineConfig } from '@playwright/test';

const port = process.env.PLAYWRIGHT_TEST_PORT ?? '3100';
const host = '127.0.0.1';
const baseURL = `http://${host}:${port}`;

export default defineConfig({
  testDir: './tests',
  timeout: 180_000,
  workers: 1,
  use: { baseURL, channel: 'chromium', actionTimeout: 15000, viewport: { width: 1440, height: 1000 } },
  webServer: { command: 'node server.js', url: baseURL, env: { HOST: host, PORT: port }, reuseExistingServer: false },
});
