import Fastify, { type FastifyInstance } from "fastify";
import type { ClientsConfig } from "@tollbooth/shared";

export interface StubBackend {
  url: string;
  app: FastifyInstance;
  close: () => Promise<void>;
}

export async function startStubBackend(name: string): Promise<StubBackend> {
  const app = Fastify({ logger: false });
  app.get("/hello", async () => ({ message: `hello from ${name}` }));
  const url = await app.listen({ port: 0, host: "127.0.0.1" });
  return { url, app, close: () => app.close() };
}

export const testClientsConfig: ClientsConfig = {
  tiers: {
    free: { rate: 2, burst: 5 },
    pro: { rate: 20, burst: 40 },
  },
  clients: [
    { apiKey: "demo-key-free", id: "demo-free", tier: "free" },
    { apiKey: "demo-key-pro", id: "demo-pro", tier: "pro" },
  ],
};
