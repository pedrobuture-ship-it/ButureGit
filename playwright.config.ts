import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'testes-ui',
  fullyParallel: true,
  use: { baseURL: 'http://localhost:1420', viewport: { width: 1280, height: 800 }, locale: 'pt-BR', colorScheme: 'light' },
  webServer: { command: 'npm run dev', url: 'http://localhost:1420', reuseExistingServer: true },
});
