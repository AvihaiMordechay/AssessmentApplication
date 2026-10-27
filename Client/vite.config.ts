import path from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const clientDir = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      // The shared package build is CommonJS for Nest. Vite loads the TypeScript source.
      "@assessment/shared": path.resolve(clientDir, "../Shared/src/index.ts"),
    },
  },
  server: {
    port: 5173,
  },
  test: {
    environment: "jsdom",
    env: {
      VITE_API_BASE_URL: "http://localhost:3000",
    },
  },
});
