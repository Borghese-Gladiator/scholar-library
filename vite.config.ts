import path from "node:path";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";
import { folioApi } from "./server/dev-plugin";

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    folioApi(),
    VitePWA({
      registerType: "autoUpdate",
      manifest: {
        name: "Folio Notes",
        short_name: "Folio",
        description: "Offline-first plain text notes.",
        theme_color: "#ffffff",
        background_color: "#ffffff",
        display: "standalone",
        start_url: "/",
        icons: [
          { src: "pwa-192x192.png", sizes: "192x192", type: "image/png" },
          { src: "pwa-512x512.png", sizes: "512x512", type: "image/png" },
          { src: "maskable-icon-512x512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [/^\/api\//],
      },
    }),
  ],
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  test: {
    include: ["tests/**/*.test.ts", ".awb-proof/**/*.test.ts"],
    testTimeout: 30000,
  },
});
