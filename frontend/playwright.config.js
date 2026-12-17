import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests",
  use: {
    baseURL: "http://127.0.0.1:15173",
    viewport: { width: 1440, height: 960 },
    reducedMotion: "reduce",
  },
  webServer: {
    // Run the same checkout flow against Vite locally or the compiled site behind Nginx in CI.
    command: process.env.NGINX_BIN
      ? "bash ../tests/nginx.sh"
      : "npm run dev -- --host 127.0.0.1 --port 15173 --strictPort",
    env: { API_URL: "http://127.0.0.1:18080" },
    url: "http://127.0.0.1:15173",
  },
});
