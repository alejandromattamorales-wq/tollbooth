import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "test/integration/**/*.test.ts"],
    testTimeout: 10_000,
    // These tests share one real Redis instance (deliberately, to prove
    // cross-replica correctness) and use flushdb() between cases, so test
    // files cannot safely run concurrently against it.
    fileParallelism: false,
  },
});
