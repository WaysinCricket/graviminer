import { defineConfig } from "vite";

export default defineConfig({
  // Relative paths work on GitHub project Pages and in local previews.
  base: "./",
  build: {
    target: "es2020",
    sourcemap: true,
    assetsInlineLimit: 4096,
  },
  server: {
    host: true,
    port: 5173,
  },
  preview: {
    host: true,
    port: 4173,
  },
});
