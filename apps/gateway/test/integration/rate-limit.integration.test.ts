import { Redis } from "ioredis";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import { startStubBackend, testClientsConfig, type StubBackend } from "./helpers.js";

const redisUrl = process.env.REDIS_URL ?? "redis://localhost:6379";

describe("rate limiting end to end", () => {
  const redis = new Redis(redisUrl);
  let serviceA: StubBackend;
  let serviceB: StubBackend;
  let app: ReturnType<typeof buildApp>;

  beforeAll(async () => {
    await redis.ping();
    serviceA = await startStubBackend("service-a");
    serviceB = await startStubBackend("service-b");
    app = buildApp({
      clients: testClientsConfig,
      serviceAUrl: serviceA.url,
      serviceBUrl: serviceB.url,
      redis,
      logger: false,
    });
    await app.ready();
  });

  afterEach(async () => {
    await redis.flushdb();
  });

  afterAll(async () => {
    await app.close();
    await serviceA.close();
    await serviceB.close();
    await redis.quit();
  });

  it("returns 429 with Retry-After once the free tier's burst is exhausted", async () => {
    const headers = { "x-api-key": "demo-key-free" };

    // free tier burst = 5, so the first 5 requests should succeed.
    for (let i = 0; i < 5; i++) {
      const response = await app.inject({ method: "GET", url: "/api/service-a/hello", headers });
      expect(response.statusCode).toBe(200);
    }

    const rejected = await app.inject({ method: "GET", url: "/api/service-a/hello", headers });
    expect(rejected.statusCode).toBe(429);
    expect(rejected.json().error.code).toBe("rate_limit_exceeded");
    expect(Number(rejected.headers["retry-after"])).toBeGreaterThan(0);
  });

  it("tracks separate buckets per client so one client's usage doesn't affect another", async () => {
    const freeHeaders = { "x-api-key": "demo-key-free" };
    const proHeaders = { "x-api-key": "demo-key-pro" };

    for (let i = 0; i < 5; i++) {
      await app.inject({ method: "GET", url: "/api/service-a/hello", headers: freeHeaders });
    }
    const freeExhausted = await app.inject({ method: "GET", url: "/api/service-a/hello", headers: freeHeaders });
    expect(freeExhausted.statusCode).toBe(429);

    const proStillAllowed = await app.inject({ method: "GET", url: "/api/service-a/hello", headers: proHeaders });
    expect(proStillAllowed.statusCode).toBe(200);
  });
});
