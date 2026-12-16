import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "tests/browser", workers: 1, timeout: 30000,
  use: { baseURL: "http://127.0.0.1:8186", headless: true,
    channel: process.env.FOODEASE_BROWSER_CHANNEL,
    viewport: { width: 1440, height: 1000 } },
});
