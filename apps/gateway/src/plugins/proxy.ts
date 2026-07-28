import fp from "fastify-plugin";
import httpProxy from "@fastify/http-proxy";
import type { FastifyInstance } from "fastify";

export interface ProxyPluginOptions {
  serviceAUrl: string;
  serviceBUrl: string;
}

export default fp<ProxyPluginOptions>(async function proxyPlugin(app: FastifyInstance, opts) {
  await app.register(httpProxy, {
    upstream: opts.serviceAUrl,
    prefix: "/api/service-a",
    rewritePrefix: "",
  });

  await app.register(httpProxy, {
    upstream: opts.serviceBUrl,
    prefix: "/api/service-b",
    rewritePrefix: "",
  });
});
