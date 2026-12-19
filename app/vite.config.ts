import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

const host = process.env.TAURI_DEV_HOST;

export default defineConfig({
  // The web build is served from the root of its site; VITE_BASE serves it
  // under a path instead.
  base: process.env.VITE_BASE ?? "/",
  plugins: [
    react(),
    tailwindcss(),
    // The browser build is a PWA: a manifest, and a service worker that
    // precaches the whole build so the app installs and starts offline. The
    // desktop build (Tauri sets TAURI_ENV_PLATFORM) needs neither.
    VitePWA({
      disable: !!process.env.TAURI_ENV_PLATFORM,
      registerType: "prompt",
      injectRegister: false,
      manifest: {
        id: "./",
        name: "Renju Note — Renju Analysis & Play",
        short_name: "Renju Note",
        description:
          "Play Renju against the quintet-ai engine and analyse positions with search depth, evaluation, principal variations, and VCT/VCF mate solvers.",
        display: "standalone",
        background_color: "#ffffff",
        theme_color: "#ffffff",
        icons: [
          { src: "pwa-192x192.png", sizes: "192x192", type: "image/png" },
          { src: "pwa-512x512.png", sizes: "512x512", type: "image/png" },
          {
            src: "maskable-512x512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,wasm,svg,png,ico}"],
        // The engine's WebAssembly module is a few MB.
        maximumFileSizeToCacheInBytes: 16 * 1024 * 1024,
      },
    }),
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      ignored: ["**/src-tauri/**"],
    },
  },
  worker: {
    format: "es",
  },
});
