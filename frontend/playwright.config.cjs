const { defineConfig } = require('@playwright/test');
module.exports = defineConfig({
  testDir: './tests',
  workers: 1,
  use: { baseURL: 'http://127.0.0.1:3194', channel: 'chrome', reducedMotion: 'reduce' },
  webServer: {
    command: 'node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3194',
    url: 'http://127.0.0.1:3194',
  },
});
