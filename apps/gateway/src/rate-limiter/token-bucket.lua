-- Atomic token-bucket rate limiter.
--
-- KEYS[1] = ratelimit:{clientId}
-- ARGV[1] = rate  (tokens refilled per second, float)
-- ARGV[2] = burst (bucket capacity / max tokens, float)
-- ARGV[3] = cost  (tokens consumed by this request, float)
--
-- Runs atomically inside Redis's single-threaded event loop, so concurrent
-- gateway replicas calling this script for the same client serialize
-- correctly through it -- there is no read-then-write race window like there
-- would be if the Node process did a GET, computed in JS, and then SET.
--
-- Uses Redis's own clock (TIME) rather than a client-supplied timestamp, so
-- refill math stays correct even if the two gateway containers' system
-- clocks have drifted apart from each other.

local key = KEYS[1]
local rate = tonumber(ARGV[1])
local burst = tonumber(ARGV[2])
local cost = tonumber(ARGV[3])

local bucket = redis.call('HMGET', key, 'tokens', 'ts')
local tokens = tonumber(bucket[1])
local lastRefillMs = tonumber(bucket[2])

local timeParts = redis.call('TIME')
local nowMs = math.floor(tonumber(timeParts[1]) * 1000 + tonumber(timeParts[2]) / 1000)

if tokens == nil then
  tokens = burst
  lastRefillMs = nowMs
end

local elapsedMs = math.max(0, nowMs - lastRefillMs)
tokens = math.min(burst, tokens + (elapsedMs / 1000) * rate)

local allowed = 0
local retryAfterMs = 0

if tokens >= cost then
  tokens = tokens - cost
  allowed = 1
else
  local deficit = cost - tokens
  retryAfterMs = math.ceil((deficit / rate) * 1000)
end

redis.call('HMSET', key, 'tokens', tostring(tokens), 'ts', tostring(nowMs))

-- Self-expire idle clients' keys instead of retaining state forever for
-- every API key that has ever made a single request.
local ttlSeconds = math.ceil((burst / rate) + 5)
redis.call('PEXPIRE', key, ttlSeconds * 1000)

return { allowed, tostring(tokens), retryAfterMs }
