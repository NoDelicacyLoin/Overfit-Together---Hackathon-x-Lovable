import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
export default defineConfig({
  build: { outDir: ".codex/temp/delivery/dist", emptyOutDir: true },
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": "http://127.0.0.1:8787",
      "/generate-brief": "http://127.0.0.1:8787",
    },
  },
  test: { environment: "node", include: ["tests/**/*.test.{ts,tsx}"] },
});
