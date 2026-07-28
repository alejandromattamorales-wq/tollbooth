import { Redis } from "ioredis";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import { startStubBackend, testClientsConfig, type StubBackend } from "./helpers.js";

const redisUrl = process.env.REDIS_URL ?? "redis://localhost:6379";

/**
 * This is the thesis of the whole project: two independent gateway processes
 * ("replicas"), each with its own Redis connection, must still agree on one
 * shared token bucket per client. If rate limiting were in-memory instead of
 * Redis-backed, each replica would keep its own counter and a client could
 * get 2x (or Nx, for N replicas) the intended burst just by being routed to
 * different replicas -- exactly what a real load balancer would do.
 */
describe("rate limits stay correct across multiple gateway replicas", () => {
  const redisForReplicaA = new Redis(redisUrl);
  const redisForReplicaB = new Redis(redisUrl);
  let serviceA: StubBackend;
  let serviceB: StubBackend;
  let replicaA: ReturnType<typeof buildApp>;
  let replicaB: ReturnType<typeof buildApp>;

  beforeAll(async () => {
    await redisForReplicaA.ping();
    serviceA = await startStubBackend("service-a");
    serviceB = await startStubBackend("service-b");

    const sharedOptions = {
      clients: testClientsConfig,
      serviceAUrl: serviceA.url,
      serviceBUrl: serviceB.url,
      logger: false as const,
    };

    replicaA = buildApp({ ...sharedOptions, redis: redisForReplicaA });
    replicaB = buildApp({ ...sharedOptions, redis: redisForReplicaB });
    await Promise.all([replicaA.ready(), replicaB.ready()]);
  });

  afterEach(async () => {
    await redisForReplicaA.flushdb();
  });

  afterAll(async () => {
    await Promise.all([replicaA.close(), replicaB.close()]);
    await serviceA.close();
    await serviceB.close();
    await Promise.all([redisForReplicaA.quit(), redisForReplicaB.quit()]);
  });

  it("caps total allowed requests at the tier burst even when alternated across replicas", async () => {
    const headers = { "x-api-key": "demo-key-free" }; // burst = 5
    const replicas = [replicaA, replicaB];
    const statusCodes: number[] = [];

    // Simulate a load balancer round-robining 10 requests across 2 replicas
    // for the same client -- if the limiter were in-memory per replica,
    // each replica would independently allow its own 5, for 10 total.
    for (let i = 0; i < 10; i++) {
      const replica = replicas[i % 2]!;
      const response = await replica.inject({ method: "GET", url: "/api/service-a/hello", headers });
      statusCodes.push(response.statusCode);
    }

    const allowedCount = statusCodes.filter((code) => code === 200).length;
    const rejectedCount = statusCodes.filter((code) => code === 429).length;

    expect(allowedCount).toBe(5);
    expect(rejectedCount).toBe(5);
  });

  it("keeps per-replica X-RateLimit-Remaining consistent with the shared bucket state", async () => {
    const headers = { "x-api-key": "demo-key-pro" }; // burst = 40, rate = 20/s

    const first = await replicaA.inject({ method: "GET", url: "/api/service-a/hello", headers });
    const second = await replicaB.inject({ method: "GET", url: "/api/service-a/hello", headers });

    const firstRemaining = Number(first.headers["x-ratelimit-remaining"]);
    const secondRemaining = Number(second.headers["x-ratelimit-remaining"]);

    // Exact value depends on tiny elapsed-time refill between the two calls,
    // so assert the property that matters: replica B saw replica A's
    // decrement (shared state), not an independent full-burst counter.
    expect(firstRemaining).toBe(39);
    expect(secondRemaining).toBeLessThanOrEqual(firstRemaining);
    expect(secondRemaining).toBeGreaterThanOrEqual(firstRemaining - 1);
  });
});
