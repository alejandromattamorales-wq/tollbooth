import Fastify, { type FastifyInstance } from "fastify";
import { simulateLatency, users } from "./data.js";

export function buildApp(): FastifyInstance {
  const app = Fastify({ logger: true });

  app.get("/health", async () => ({ status: "ok", service: "service-a" }));

  app.get("/hello", async () => {
    await simulateLatency();
    return { message: "hello from service-a", service: "service-a" };
  });

  app.get("/users", async () => {
    await simulateLatency();
    return { users };
  });

  app.get<{ Params: { id: string } }>("/users/:id", async (request, reply) => {
    await simulateLatency();
    const user = users.find((candidate) => candidate.id === request.params.id);
    if (!user) {
      return reply.code(404).send({ error: { code: "not_found", message: "user not found" } });
    }
    return user;
  });

  return app;
}
