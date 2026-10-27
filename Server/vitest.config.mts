import swc from "unplugin-swc";
import { defineConfig } from "vitest/config";

// NestJS 12 ships ESM. Vitest loads those packages; the phase plan allows either runner.
export default defineConfig({
  plugins: [
    swc.vite({
      module: { type: "es6" },
      jsc: {
        target: "es2022",
        parser: {
          syntax: "typescript",
          decorators: true,
        },
        transform: {
          legacyDecorator: true,
          decoratorMetadata: true,
        },
      },
    }),
  ],
  test: {
    environment: "node",
    include: ["src/**/*.spec.ts"],
    setupFiles: ["./test/setup-env.ts"],
    fileParallelism: false,
    testTimeout: 30000,
  },
});
