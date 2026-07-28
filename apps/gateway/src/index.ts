import { Redis } from "ioredis";
import { loadConfig } from "./config.js";
import { buildApp } from "./app.js";

const config = loadConfig();
const redis = new Redis(config.redisUrl);

const app = buildApp({
  clients: config.clients,
  serviceAUrl: config.serviceAUrl,
  serviceBUrl: config.serviceBUrl,
  redis,
});

app
  .listen({ port: config.port, host: config.host })
  .catch((error: unknown) => {
    app.log.error(error);
    process.exit(1);
  });

for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, () => {
    void app.close().then(() => redis.quit());
  });
}
