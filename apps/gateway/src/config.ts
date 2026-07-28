import { readFileSync } from "node:fs";
import { z } from "zod";
import { clientsConfigSchema, type ClientsConfig } from "@tollbooth/shared";

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(3000),
  HOST: z.string().default("0.0.0.0"),
  REDIS_URL: z.string().min(1).default("redis://localhost:6379"),
  CLIENTS_CONFIG_PATH: z.string().min(1),
  SERVICE_A_URL: z.string().url().default("http://localhost:4001"),
  SERVICE_B_URL: z.string().url().default("http://localhost:4002"),
  OTEL_EXPORTER_OTLP_ENDPOINT: z.string().url().default("http://localhost:4318"),
  INSTANCE_ID: z.string().default(() => `gateway-${process.pid}`),
});

export interface GatewayConfig {
  port: number;
  host: string;
  redisUrl: string;
  serviceAUrl: string;
  serviceBUrl: string;
  otelExporterEndpoint: string;
  instanceId: string;
  clients: ClientsConfig;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): GatewayConfig {
  const parsedEnv = envSchema.parse(env);
  const raw = readFileSync(parsedEnv.CLIENTS_CONFIG_PATH, "utf-8");
  const clients = clientsConfigSchema.parse(JSON.parse(raw));

  return {
    port: parsedEnv.PORT,
    host: parsedEnv.HOST,
    redisUrl: parsedEnv.REDIS_URL,
    serviceAUrl: parsedEnv.SERVICE_A_URL,
    serviceBUrl: parsedEnv.SERVICE_B_URL,
    otelExporterEndpoint: parsedEnv.OTEL_EXPORTER_OTLP_ENDPOINT,
    instanceId: parsedEnv.INSTANCE_ID,
    clients,
  };
}
