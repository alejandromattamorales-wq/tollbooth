import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Redis, Result } from "ioredis";
import type { RateLimitDecision, Tier } from "@tollbooth/shared";

const scriptPath = fileURLToPath(new URL("./token-bucket.lua", import.meta.url));
const script = readFileSync(scriptPath, "utf-8");

declare module "ioredis" {
  interface RedisCommander<Context> {
    tokenBucket(
      key: string,
      rate: string,
      burst: string,
      cost: string,
    ): Result<[allowed: number, tokensRemaining: string, retryAfterMs: number], Context>;
  }
}

export class RateLimiter {
  private readonly redis: Redis;

  constructor(redis: Redis) {
    this.redis = redis;
    redis.defineCommand("tokenBucket", { numberOfKeys: 1, lua: script });
  }

  async check(clientId: string, tier: Tier, cost = 1): Promise<RateLimitDecision> {
    const [allowed, tokensRemaining, retryAfterMs] = await this.redis.tokenBucket(
      `ratelimit:${clientId}`,
      String(tier.rate),
      String(tier.burst),
      String(cost),
    );

    return {
      allowed: allowed === 1,
      remaining: Math.floor(Number(tokensRemaining)),
      retryAfterMs,
    };
  }
}
