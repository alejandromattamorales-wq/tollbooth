# tollbooth

A small, distributed API gateway that demonstrates why rate limiting needs to be **backed by shared state, not per-process memory**, once you run more than one replica.

It's a thin TypeScript/Fastify reverse proxy in front of two toy backend services, adding API-key auth, a Redis-backed token-bucket rate limiter, Prometheus metrics, Grafana dashboards, and OpenTelemetry distributed tracing — all runnable locally with one `docker compose up`.

## Architecture

```mermaid
flowchart LR
  Client -->|X-API-Key| LB[nginx load balancer]
  LB --> G1[gateway-1]
  LB --> G2[gateway-2]
  G1 --> Redis[(Redis: token buckets)]
  G2 --> Redis
  G1 --> A[service-a]
  G1 --> B[service-b]
  G2 --> A
  G2 --> B
  G1 -. OTLP traces .-> Jaeger
  G2 -. OTLP traces .-> Jaeger
  A -. OTLP traces .-> Jaeger
  B -. OTLP traces .-> Jaeger
  Prometheus -->|scrape /metrics| G1
  Prometheus -->|scrape /metrics| G2
  Grafana --> Prometheus
```

Only the load balancer is exposed to the "internet" (your host machine) — gateway replicas, backend services, and Redis stay on the internal Docker network, modeling a real deployment topology.

Two gateway replicas sit behind the load balancer specifically so the demo can prove the rate limiter's central claim: **a client's rate limit is enforced correctly no matter which replica happens to handle the request.** That's only true because the limiter's state lives in Redis, not in each gateway process's memory.

## Tech stack

- **Gateway & services**: TypeScript, [Fastify](https://fastify.dev/), [`@fastify/http-proxy`](https://github.com/fastify/fastify-http-proxy)
- **Rate limiting**: [ioredis](https://github.com/redis/ioredis), a custom atomic Lua script (token bucket)
- **Metrics**: [prom-client](https://github.com/siimon/prom-client), Prometheus, Grafana
- **Tracing**: [OpenTelemetry JS SDK](https://opentelemetry.io/docs/languages/js/), Jaeger (OTLP receiver)
- **Validation**: [Zod](https://zod.dev/)
- **Testing**: [Vitest](https://vitest.dev/)
- **Tooling**: pnpm workspaces, flat-config ESLint, strict TypeScript

## Project structure

```
tollbooth/
├── apps/
│   ├── gateway/          # the reverse proxy: auth, rate limiting, metrics, tracing, proxying
│   │   ├── src/
│   │   │   ├── plugins/         # metrics, auth, rate-limit, proxy (Fastify plugins)
│   │   │   ├── rate-limiter/    # token-bucket.lua + its TS wrapper
│   │   │   ├── auth/            # static API-key -> client/tier registry
│   │   │   └── telemetry/       # OpenTelemetry NodeSDK bootstrap
│   │   └── test/integration/    # auth, rate-limit, and the cross-replica payoff test
│   ├── service-a/        # toy "users" backend
│   └── service-b/        # toy "orders" backend
├── packages/shared/       # Zod schemas + types shared across apps
└── infra/
    ├── docker-compose.yml
    ├── clients.json              # demo API keys, tiers
    ├── nginx/nginx.conf          # round-robin LB across the 2 gateway replicas
    ├── prometheus/prometheus.yml
    └── grafana/                  # auto-provisioned datasource + dashboard
```

## Features

- [x] API-key authentication with per-client tiers
- [x] Redis-backed token-bucket rate limiting, atomic via a Lua script
- [x] Correct rate limiting across multiple gateway replicas (the actual thesis of this project)
- [x] Reverse proxying to backend services with trace-context propagation
- [x] Prometheus metrics (`/metrics`) with a provisioned Grafana dashboard
- [x] OpenTelemetry distributed tracing exported to Jaeger
- [ ] JWT / OAuth2 auth (documented as a future extension, not built — see [Security](#security))

## Getting started

Prerequisites: Docker with Compose v2, or Node.js 22 + a local Redis if you want to run things outside containers.

```bash
git clone <this-repo>
cd tollbooth
pnpm install
pnpm compose:up   # docker compose -f infra/docker-compose.yml up --build
```

This starts: 2 gateway replicas, both toy backends, Redis, nginx (the LB, on `:8080`), Prometheus (`:9090`), Grafana (`:3001`), and Jaeger (`:16686`).

Running without Docker (e.g. for gateway development): start a local Redis, copy `.env.example` to `.env` in `apps/gateway`, then `pnpm --filter @tollbooth/gateway build && pnpm --filter @tollbooth/gateway start`.

## Demo script

Two API keys are pre-configured in `infra/clients.json`: `demo-key-free` (tier `free`: burst 5, refills 2/s) and `demo-key-pro` (tier `pro`: burst 40, refills 20/s).

**1. No API key → 401:**
```bash
curl -i http://localhost:8080/api/service-a/hello
```

**2. Valid key → 200, with rate-limit headers:**
```bash
curl -i -H "X-API-Key: demo-key-free" http://localhost:8080/api/service-a/hello
# X-RateLimit-Limit: 5
# X-RateLimit-Remaining: 4
```

**3. Exhaust the burst → 429 with Retry-After:**
```bash
for i in $(seq 1 8); do
  curl -s -o /dev/null -w "%{http_code}\n" -H "X-API-Key: demo-key-free" \
    http://localhost:8080/api/service-a/hello
done
# 200 200 200 200 200 429 429 429
```
nginx round-robins each of those requests across `gateway-1` and `gateway-2` — the 429 still shows up at exactly request 6 because both replicas check the same Redis-backed bucket, not two independent in-memory counters.

**4. See it in Grafana**: open `http://localhost:3001` (anonymous viewer access is enabled) → the "Tollbooth Gateway Overview" dashboard shows request rate, latency percentiles, and rate-limit allow/reject rate updating live.

**5. See it in Jaeger**: open `http://localhost:16686`, search for `service=gateway`, open a trace, and expand the waterfall — `auth.verify` → `rate_limit.check` → the proxied HTTP call → the backend's own span.

## Rate limiting design

The limiter is a token bucket, one per client, stored as a Redis hash (`ratelimit:{clientId}` → `{tokens, ts}`), refilled continuously based on elapsed time rather than on a fixed tick.

**Why a Lua script, not plain Redis commands from Node:** a naive implementation — `GET` the current token count, compute the new value in JavaScript, `SET` it back — is two round trips with a window in between. With two gateway replicas hitting the same key concurrently, both can read the same (stale) token count and both admit a request that should have been rejected: a classic check-then-act race. The script in [`token-bucket.lua`](apps/gateway/src/rate-limiter/token-bucket.lua) does the read, refill math, and write in one `EVAL`, which Redis runs atomically on its single-threaded event loop — concurrent callers serialize through it correctly, regardless of which gateway process they came from.

A second, smaller detail: the script reads time via Redis's own `TIME` command rather than trusting a timestamp from the calling gateway. Two containers' clocks can drift; anchoring the refill math to one clock (Redis's) keeps it correct regardless.

[`test/integration/replicas.integration.test.ts`](apps/gateway/test/integration/replicas.integration.test.ts) is the automated proof: it boots two independent gateway instances against one real Redis, alternates requests between them for a single client (simulating what the nginx LB does), and asserts the combined allowed count is still capped exactly at the tier's burst — not doubled, as it would be if each replica kept its own in-memory counter.

## Observability

**Metrics** (`GET /metrics`, unauthenticated and exempt from rate limiting):

| Metric | Type | Labels |
|---|---|---|
| `http_requests_total` | Counter | `method`, `route`, `status_code`, `client_id` |
| `http_request_duration_seconds` | Histogram | `method`, `route`, `status_code` |
| `rate_limit_decisions_total` | Counter | `client_id`, `tier`, `decision` |
| `rate_limit_tokens_remaining` | Gauge | `client_id` |
| `proxy_upstream_duration_seconds` | Histogram | `upstream`, `status_code` |

Labeling by `client_id` is only safe here because the demo has a handful of static clients; in a system with many/unbounded clients you'd drop that label to avoid cardinality blowup.

**Tracing**: hand-picked OpenTelemetry instrumentations (`http`, `undici`, `fastify`, `ioredis` on the gateway; `http` only on the toy services — no Collector in between, traces go straight to Jaeger's native OTLP receiver). Two manual spans, `auth.verify` and `rate_limit.check`, wrap logic that's otherwise invisible in a trace (in-memory lookups, the Redis call's *decision*, not just the call itself). `service.instance.id` is set per gateway container so Jaeger visibly shows traces alternating between `gateway-1` and `gateway-2`.

## Security

- Auth is a static API key (`X-API-Key` header) checked against `infra/clients.json`, loaded and Zod-validated once at boot into an in-memory map — no per-request I/O.
- Both a missing key and an unrecognized key return the same generic 401, so the API doesn't distinguish "you sent nothing" from "you sent something wrong" to a caller probing for valid keys.
- **Not built, documented as a future extension**: JWT/OAuth2, key rotation or expiry, per-key scopes, dynamic client management.

## Testing

- **Unit** (`apps/gateway/src/**/*.test.ts`): the token-bucket Lua script against a **real** Redis (not a mock — the whole point is proving the actual script's atomicity), plus the client registry and Zod schema validation.
- **Integration** (`apps/gateway/test/integration/`): the full auth → rate-limit → proxy chain against a stub backend, 429/`Retry-After` behavior end to end, and the cross-replica payoff test described above.
- Run `pnpm test` from the repo root (needs `REDIS_URL` pointed at a real Redis — see CI config for the exact env var).
- A full `docker compose up` + manual curl smoke test (the demo script above) is a pre-demo checklist item, not a CI gate — it's slower and heavier than the automated tests already cover.

## Deployment

This project is scoped to run locally via Docker Compose — that's the primary, fully-supported path. Running the whole stack (2 gateways + Redis + Prometheus + Grafana + Jaeger) live 24/7 has real ongoing hosting cost, which isn't necessary to demonstrate the idea.

If you wanted to take it further: the gateway alone deploys cleanly as 2 machines on Fly.io (reproducing the replica story) against a free-tier hosted Redis (Upstash/Redis Cloud); Prometheus/Grafana/Jaeger would stay local-only or be swapped for a hosted equivalent (Grafana Cloud). This is documented as a possible next step, not implemented here.

## License

MIT
