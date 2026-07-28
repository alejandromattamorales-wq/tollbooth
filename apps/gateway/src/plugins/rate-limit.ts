import fp from "fastify-plugin";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { apiError } from "@tollbooth/shared";
import { trace } from "@opentelemetry/api";
import type { RateLimiter } from "../rate-limiter/token-bucket.js";
import type { Metrics } from "./metrics.js";

const tracer = trace.getTracer("gateway.rate-limit");

export interface RateLimitPluginOptions {
  limiter: RateLimiter;
}

export default fp<RateLimitPluginOptions>(async function rateLimitPlugin(app: FastifyInstance, opts) {
  app.addHook("preHandler", async (request: FastifyRequest, reply: FastifyReply) => {
    if (!request.client) {
      // Auth already rejected this request (or it's an exempt route like /metrics or /health).
      return;
    }

    const client = request.client;
    const metrics: Metrics | undefined = app.metrics;

    await tracer.startActiveSpan("rate_limit.check", async (span) => {
      try {
        span.setAttribute("client.id", client.id);
        span.setAttribute("client.tier", client.tier);

        const decision = await opts.limiter.check(client.id, client.tierConfig);

        reply.header("X-RateLimit-Limit", client.tierConfig.burst);
        reply.header("X-RateLimit-Remaining", decision.remaining);

        span.setAttribute("rate_limit.allowed", decision.allowed);
        span.setAttribute("rate_limit.remaining", decision.remaining);

        metrics?.rateLimitDecisions.inc({
          client_id: client.id,
          tier: client.tier,
          decision: decision.allowed ? "allowed" : "rejected",
        });
        metrics?.rateLimitTokensRemaining.set({ client_id: client.id }, decision.remaining);

        if (!decision.allowed) {
          const retryAfterSeconds = Math.ceil(decision.retryAfterMs / 1000);
          reply.header("Retry-After", retryAfterSeconds);
          reply
            .code(429)
            .send(apiError("rate_limit_exceeded", `Rate limit exceeded, retry after ${retryAfterSeconds}s`));
        }
      } finally {
        span.end();
      }
    });
  });
});
