import { Redis } from "ioredis";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import { startStubBackend, testClientsConfig, type StubBackend } from "./helpers.js";

const redisUrl = process.env.REDIS_URL ?? "redis://localhost:6379";

describe("auth -> rate-limit -> proxy chain", () => {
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

  it("rejects a request with no API key", async () => {
    const response = await app.inject({ method: "GET", url: "/api/service-a/hello" });
    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe("missing_api_key");
  });

  it("rejects a request with an unknown API key", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/service-a/hello",
      headers: { "x-api-key": "not-a-real-key" },
    });
    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe("invalid_api_key");
  });

  it("proxies an authenticated request through to the backend", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/service-a/hello",
      headers: { "x-api-key": "demo-key-free" },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ message: "hello from service-a" });
    expect(response.headers["x-ratelimit-remaining"]).toBeDefined();
  });

  it("routes service-b traffic to the service-b backend", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/service-b/hello",
      headers: { "x-api-key": "demo-key-free" },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ message: "hello from service-b" });
  });

  it("does not require auth for /health or /metrics", async () => {
    const health = await app.inject({ method: "GET", url: "/health" });
    expect(health.statusCode).toBe(200);

    const metrics = await app.inject({ method: "GET", url: "/metrics" });
    expect(metrics.statusCode).toBe(200);
  });
});
