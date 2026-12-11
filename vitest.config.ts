import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    // Component tests (*.test.tsx) opt into jsdom with a file comment.
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
    css: false,
  },
});
