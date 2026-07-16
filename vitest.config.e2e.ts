import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  resolve: {
    alias: {
      "@src": path.resolve(__dirname, "./src"),
      "@tests": path.resolve(__dirname, "./tests"),
    },
  },
  test: {
    include: process.env.E2E_ALL ? ["tests/e2e/**/*.test.ts"] : ["tests/e2e/journeys/**/*.test.ts"],
    environment: "node",
    globals: true,
    globalSetup: "./tests/e2e/setup.ts",
    testTimeout: 120000,
    // Each e2e file launches its own headless Chrome; at the default
    // worker count (= CPU cores) the browsers starve each other and
    // timing-sensitive tests (splash animations, tutorial steps) time out.
    maxWorkers: 4,
    minWorkers: 1,
  },
});
