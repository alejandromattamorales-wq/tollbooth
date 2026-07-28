import { Redis } from "ioredis";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import type { Tier } from "@tollbooth/shared";
import { RateLimiter } from "./token-bucket.js";

const redisUrl = process.env.REDIS_URL ?? "redis://localhost:6379";

describe("RateLimiter (token bucket, real Redis)", () => {
  const redis = new Redis(redisUrl);
  const limiter = new RateLimiter(redis);

  beforeAll(async () => {
    await redis.ping();
  });

  afterEach(async () => {
    await redis.flushdb();
  });

  afterAll(async () => {
    await redis.quit();
  });

  it("allows requests up to the burst capacity", async () => {
    const tier: Tier = { rate: 1, burst: 3 };
    const results = [];
    for (let i = 0; i < 3; i++) {
      results.push(await limiter.check("client-a", tier));
    }
    expect(results.every((result) => result.allowed)).toBe(true);
  });

  it("rejects once the bucket is exhausted", async () => {
    const tier: Tier = { rate: 1, burst: 2 };
    await limiter.check("client-b", tier);
    await limiter.check("client-b", tier);
    const rejected = await limiter.check("client-b", tier);

    expect(rejected.allowed).toBe(false);
    expect(rejected.retryAfterMs).toBeGreaterThan(0);
  });

  it("refills tokens over time", async () => {
    const tier: Tier = { rate: 10, burst: 1 };
    await limiter.check("client-c", tier);
    const immediatelyAfter = await limiter.check("client-c", tier);
    expect(immediatelyAfter.allowed).toBe(false);

    await new Promise((resolve) => setTimeout(resolve, 150));
    const afterRefill = await limiter.check("client-c", tier);
    expect(afterRefill.allowed).toBe(true);
  });

  it("gives each client its own independent bucket", async () => {
    const tier: Tier = { rate: 1, burst: 1 };
    await limiter.check("client-d", tier);
    const otherClient = await limiter.check("client-e", tier);
    expect(otherClient.allowed).toBe(true);
  });

  it("sets a TTL on the bucket key so idle clients don't linger forever", async () => {
    const tier: Tier = { rate: 5, burst: 5 };
    await limiter.check("client-f", tier);
    const ttl = await redis.ttl("ratelimit:client-f");
    expect(ttl).toBeGreaterThan(0);
  });
});
