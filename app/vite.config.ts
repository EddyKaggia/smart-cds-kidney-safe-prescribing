/// <reference types="node" />
/// <reference types="vitest/config" />
import { resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

/**
 * Content-Security-Policy for the built app: scripts only from the app itself, FHIR and
 * authorisation servers over HTTPS (plus the local development server). Added at build time
 * only, because Vite's development server needs an inline script. Hosting should also send it
 * as a header, with frame-ancestors for EHRs that embed the app (meta tags cannot set that).
 */
// Plain-HTTP servers the app may call: the local Docker stack. VITE_CSP_CONNECT_SRC replaces
// them for other environments (the Inferno tests add Inferno; a hosted build could set none).
const LOCAL_SERVERS = process.env.VITE_CSP_CONNECT_SRC ?? "http://localhost:8090 http://localhost:9090 http://localhost:8092";
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  `connect-src 'self' https: ${LOCAL_SERVERS}`.trim(),
  "img-src 'self' data:",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

function contentSecurityPolicy(): Plugin {
  return {
    name: "content-security-policy",
    apply: "build",
    transformIndexHtml: () => [
      { tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content: CSP }, injectTo: "head-prepend" },
    ],
  };
}

// Two pages, as SMART App Launch expects: the launch URL the EHR opens (launch.html, served at
// /launch) and the redirect URL it returns to after authorisation (index.html). A third,
// population.html (/population), is the pharmacist's review list from the population service.
// base "./" so the built app works from any path, e.g. GitHub Pages.
export default defineConfig({
  base: "./",
  plugins: [react(), contentSecurityPolicy()],
  build: {
    rollupOptions: {
      input: {
        index: resolve(import.meta.dirname, "index.html"),
        launch: resolve(import.meta.dirname, "launch.html"),
        population: resolve(import.meta.dirname, "population.html"),
      },
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test-setup.ts"],
  },
});
