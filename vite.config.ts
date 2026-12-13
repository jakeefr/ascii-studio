import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
const backend = `http://127.0.0.1:${process.env.FORM_PORT || 4317}`;
export default defineConfig({
  plugins: [react()],
  optimizeDeps: { entries: ["index.html"] },
  build: {
    outDir: "dist/ui",
    assetsDir: "static",
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("/node_modules/zod/")) return "validation";
        },
      },
    },
  },
  server: {
    host: "127.0.0.1",
    port: 4318,
    strictPort: true,
    watch: {
      ignored: [
        "**/.local-data/**",
        "**/outputs/**",
        "**/test-results/**",
        "**/.superpowers/**",
      ],
    },
    fs: {
      deny: [
        ".env",
        ".env.*",
        "*.{crt,pem,key}",
        "**/.git/**",
        "**/.local-data/**",
        "**/outputs/**",
        "**/.mcp.json*",
        "**/*.form.json",
        "**/*.ascii.json",
      ],
    },
    proxy: {
      "/api": backend,
      "/assets": backend,
      "/outputs": backend,
    },
  },
  test: {
    include: ["tests/**/*.test.ts"],
    testTimeout: 60000,
    hookTimeout: 60000,
    fileParallelism: false,
  },
});
