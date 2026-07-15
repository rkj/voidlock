import { defineConfig } from "vite";
import path from "path";
import { readFileSync } from "fs";

const pkg = JSON.parse(
  readFileSync(path.resolve(__dirname, "package.json"), "utf8"),
) as { version: string };

export default defineConfig(({ command }) => ({
  root: "src",
  base: command === "build" ? "/voidlock/" : "/",
  publicDir: "../public",
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  build: {
    outDir: "../dist",
    emptyOutDir: true,
  },
  resolve: {
    alias: {
      "@src": path.resolve(__dirname, "./src"),
    },
  },
  esbuild: {
    jsxFactory: "createElement",
    jsxFragment: "Fragment",
  },
}));
