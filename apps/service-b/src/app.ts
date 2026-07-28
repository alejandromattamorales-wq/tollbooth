import Fastify, { type FastifyInstance } from "fastify";
import { orders, simulateLatency } from "./data.js";

export function buildApp(): FastifyInstance {
  const app = Fastify({ logger: true });

  app.get("/health", async () => ({ status: "ok", service: "service-b" }));

  app.get("/hello", async () => {
    await simulateLatency();
    return { message: "hello from service-b", service: "service-b" };
  });

  app.get("/orders", async () => {
    await simulateLatency();
    return { orders };
  });

  app.get<{ Params: { id: string } }>("/orders/:id", async (request, reply) => {
    await simulateLatency();
    const order = orders.find((candidate) => candidate.id === request.params.id);
    if (!order) {
      return reply.code(404).send({ error: { code: "not_found", message: "order not found" } });
    }
    return order;
  });

  return app;
}
