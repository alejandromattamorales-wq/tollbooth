import fp from "fastify-plugin";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { apiError } from "@tollbooth/shared";
import { trace } from "@opentelemetry/api";
import type { ClientRecord } from "../auth/clients.js";
import { ClientRegistry } from "../auth/clients.js";

const API_KEY_HEADER = "x-api-key";
const tracer = trace.getTracer("gateway.auth");

declare module "fastify" {
  interface FastifyRequest {
    client?: ClientRecord;
  }
}

export interface AuthPluginOptions {
  registry: ClientRegistry;
}

export default fp<AuthPluginOptions>(async function authPlugin(app: FastifyInstance, opts) {
  app.addHook("preHandler", async (request: FastifyRequest, reply: FastifyReply) => {
    if (request.url === "/metrics" || request.url === "/health") {
      return;
    }

    await tracer.startActiveSpan("auth.verify", async (span) => {
      try {
        const apiKey = request.headers[API_KEY_HEADER];
        if (typeof apiKey !== "string" || apiKey.length === 0) {
          span.setAttribute("auth.result", "missing_api_key");
          reply.code(401).send(apiError("missing_api_key", "X-API-Key header is required"));
          return;
        }

        const client = opts.registry.lookup(apiKey);
        if (!client) {
          span.setAttribute("auth.result", "invalid_api_key");
          reply.code(401).send(apiError("invalid_api_key", "API key is not recognized"));
          return;
        }

        span.setAttribute("auth.result", "ok");
        span.setAttribute("client.id", client.id);
        span.setAttribute("client.tier", client.tier);
        request.client = client;
      } finally {
        span.end();
      }
    });
  });
});
