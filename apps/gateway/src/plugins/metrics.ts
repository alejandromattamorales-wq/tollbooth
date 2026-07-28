import fp from "fastify-plugin";
import type { FastifyInstance } from "fastify";
import { Counter, Histogram, Gauge, Registry, collectDefaultMetrics } from "prom-client";

export interface Metrics {
  registry: Registry;
  httpRequestsTotal: Counter<"method" | "route" | "status_code" | "client_id">;
  httpRequestDuration: Histogram<"method" | "route" | "status_code">;
  rateLimitDecisions: Counter<"client_id" | "tier" | "decision">;
  rateLimitTokensRemaining: Gauge<"client_id">;
  proxyUpstreamDuration: Histogram<"upstream" | "status_code">;
}

export function createMetrics(): Metrics {
  const registry = new Registry();
  collectDefaultMetrics({ register: registry });

  return {
    registry,
    httpRequestsTotal: new Counter({
      name: "http_requests_total",
      help: "Total number of requests handled by the gateway",
      labelNames: ["method", "route", "status_code", "client_id"],
      registers: [registry],
    }),
    httpRequestDuration: new Histogram({
      name: "http_request_duration_seconds",
      help: "Gateway request duration in seconds",
      labelNames: ["method", "route", "status_code"],
      registers: [registry],
    }),
    rateLimitDecisions: new Counter({
      name: "rate_limit_decisions_total",
      help: "Rate limit allow/reject decisions",
      labelNames: ["client_id", "tier", "decision"],
      registers: [registry],
    }),
    rateLimitTokensRemaining: new Gauge({
      name: "rate_limit_tokens_remaining",
      help: "Tokens remaining in a client's bucket after the last decision",
      labelNames: ["client_id"],
      registers: [registry],
    }),
    proxyUpstreamDuration: new Histogram({
      name: "proxy_upstream_duration_seconds",
      help: "Upstream backend response time as observed by the gateway",
      labelNames: ["upstream", "status_code"],
      registers: [registry],
    }),
  };
}

declare module "fastify" {
  interface FastifyInstance {
    metrics: Metrics;
  }
}

export default fp(async function metricsPlugin(app: FastifyInstance) {
  const metrics = createMetrics();
  app.decorate("metrics", metrics);

  app.get("/metrics", async (_request, reply) => {
    reply.header("Content-Type", metrics.registry.contentType);
    return metrics.registry.metrics();
  });

  app.addHook("onResponse", async (request, reply) => {
    if (request.url === "/metrics") {
      return;
    }
    const route = request.routeOptions?.url ?? request.url;
    const durationSeconds = reply.elapsedTime / 1000;
    const clientId = request.client?.id ?? "anonymous";
    const statusCode = String(reply.statusCode);

    metrics.httpRequestsTotal.inc({ method: request.method, route, status_code: statusCode, client_id: clientId });
    metrics.httpRequestDuration.observe({ method: request.method, route, status_code: statusCode }, durationSeconds);
  });
});
