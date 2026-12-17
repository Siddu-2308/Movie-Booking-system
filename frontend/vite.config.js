import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";
export default defineConfig({
  plugins: [tailwindcss()],
  // Match Nginx's /api path so cookies work the same way during local development.
  server: { proxy: { "/api": process.env.API_URL || "http://127.0.0.1:8080" } },
});
