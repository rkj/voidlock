import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  resolve: {
    alias: {
      "@src": path.resolve(__dirname, "./src"),
    },
  },
  test: {
    environment: "node",
    globals: true,
    include: ["tests/**/*.test.ts"],
    exclude: ["node_modules", "dist", "tests/e2e"],
    // The suite is currently unstable at higher parallelism on this machine:
    // workers can hit `[vitest-worker]: Timeout calling "onTaskUpdate"`.
    maxWorkers: 2,
    onConsoleLog(log: string, type: 'stdout' | 'stderr'): boolean | void {
      if (
        log.includes("ConfigManager: Validation failed") ||
        log.includes("Not implemented: HTMLCanvasElement's getContext") ||
        log.includes("[InputBinder] Element not found") ||
        log.includes("Configuration saved to LocalStorage") ||
        log.includes("Advisor queueing blocking message") ||
        log.includes("Advisor showing message") ||
        log.includes("NavOrch: handleExternalScreenChange") ||
        log.includes("TutorialManager enabled") ||
        log.includes("Tutorial: onScreenShow")
      ) {
        return false;
      }
    },
  },
  esbuild: {
    jsxFactory: "createElement",
    jsxFragment: "Fragment",
  },
});
