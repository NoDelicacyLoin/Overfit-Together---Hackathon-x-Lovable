import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { createRequire } from "node:module";

const repositoryRoot = fileURLToPath(new URL("../../", import.meta.url));
const require = createRequire(import.meta.url);
const privateDirectories = [".git", "personal", ".planning", ".codex"].map(
  (directory) =>
    `${resolve(repositoryRoot, directory).replaceAll("\\", "/")}/**`,
);
export default defineConfig({
  root: repositoryRoot,
  publicDir: resolve(repositoryRoot, "app/frontend/public"),
  envDir: false,
  resolve: {
    alias: {
      react: dirname(require.resolve("react/package.json")),
      "react-dom": dirname(require.resolve("react-dom/package.json")),
    },
  },
  cacheDir: resolve(repositoryRoot, ".codex/temp/repo-layout/vite-cache"),
  optimizeDeps: { entries: [resolve(repositoryRoot, "index.html")] },
  build: {
    outDir: resolve(repositoryRoot, ".codex/temp/repo-layout/dist"),
    emptyOutDir: true,
  },
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    watch: { ignored: privateDirectories },
    fs: {
      allow: [repositoryRoot],
      deny: [
        "**/.env",
        "**/.env.*",
        "**/*.{crt,pem,key,p12}",
        ...privateDirectories,
      ],
    },
    proxy: {
      "/api": "http://127.0.0.1:8787",
      "/generate-brief": "http://127.0.0.1:8787",
    },
  },
  test: { environment: "node", include: ["app/tests/**/*.test.{ts,tsx}"] },
});
