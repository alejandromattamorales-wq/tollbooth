import Fastify, { type FastifyError, type FastifyInstance } from "fastify";
import type { Redis } from "ioredis";
import type { ClientsConfig } from "@tollbooth/shared";
import { apiError } from "@tollbooth/shared";
import { ClientRegistry } from "./auth/clients.js";
import { RateLimiter } from "./rate-limiter/token-bucket.js";
import metricsPlugin from "./plugins/metrics.js";
import authPlugin from "./plugins/auth.js";
import rateLimitPlugin from "./plugins/rate-limit.js";
import proxyPlugin from "./plugins/proxy.js";
import healthRoute from "./routes/health.js";

export interface BuildAppOptions {
  clients: ClientsConfig;
  serviceAUrl: string;
  serviceBUrl: string;
  redis: Redis;
  logger?: boolean;
}

export function buildApp(options: BuildAppOptions): FastifyInstance {
  const app = Fastify({ logger: options.logger ?? true });

  const registry = new ClientRegistry(options.clients);
  const limiter = new RateLimiter(options.redis);

  // Registration order matters: metrics + health are exempt from auth/rate-limiting,
  // auth must run before rate-limit (rate-limit reads request.client), and proxy is last.
  void app.register(metricsPlugin);
  void app.register(healthRoute);
  void app.register(authPlugin, { registry });
  void app.register(rateLimitPlugin, { limiter });
  void app.register(proxyPlugin, {
    serviceAUrl: options.serviceAUrl,
    serviceBUrl: options.serviceBUrl,
  });

  app.setErrorHandler((error: FastifyError, _request, reply) => {
    app.log.error(error);
    const statusCode = error.statusCode ?? 500;
    reply.code(statusCode).send(apiError("internal_error", error.message));
  });

  return app;
}
