/**
 * Application version, injected at build time via Vite `define`
 * (voidlock-aiu1o: importing package.json leaked the dependency list
 * into the bundle). Falls back to "dev" outside a Vite build (node tests).
 */
declare const __APP_VERSION__: string;

export const APP_VERSION: string =
  typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "dev";
