import { defineConfig } from "@playwright/test"

const MOCK = "http://localhost:8797"

/** Runs the app's dev server against a fresh mock backend, and the site build from docs/. One worker: the mock keeps state. */
export default defineConfig({
  testDir: "tests/e2e",
  workers: 1,
  timeout: 90_000,
  use: {
    baseURL: "http://localhost:5197",
    viewport: { width: 1440, height: 900 },
    trace: "retain-on-failure",
  },
  webServer: [
    { command: "node mock/server.mjs", env: { PORT: "8797" }, url: `${MOCK}/api/health` },
    {
      command: "npx vite --port 5197 --strictPort",
      env: { VITE_BACKEND_URL: MOCK },
      url: "http://localhost:5197",
    },
    {
      command: "npm run build:site && npx vite preview --outDir ../docs --port 5198 --strictPort",
      url: "http://localhost:5198/studio/",
    },
  ],
})
