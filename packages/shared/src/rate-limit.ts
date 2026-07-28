export interface RateLimitDecision {
  allowed: boolean;
  /** Tokens remaining in the bucket immediately after this decision. */
  remaining: number;
  /** Only meaningful when `allowed` is false: how long until enough tokens refill. */
  retryAfterMs: number;
}
