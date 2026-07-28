import { describe, expect, it } from "vitest";
import { clientsConfigSchema } from "./clients-config.js";

const validConfig = {
  tiers: { free: { rate: 2, burst: 5 }, pro: { rate: 20, burst: 40 } },
  clients: [{ apiKey: "demo-key-free", id: "demo-free", tier: "free" }],
};

describe("clientsConfigSchema", () => {
  it("accepts a valid config", () => {
    expect(clientsConfigSchema.safeParse(validConfig).success).toBe(true);
  });

  it("rejects a client referencing an unknown tier", () => {
    const result = clientsConfigSchema.safeParse({
      ...validConfig,
      clients: [{ apiKey: "k", id: "c", tier: "enterprise" }],
    });
    expect(result.success).toBe(false);
  });

  it("rejects duplicate API keys", () => {
    const result = clientsConfigSchema.safeParse({
      ...validConfig,
      clients: [
        { apiKey: "same-key", id: "a", tier: "free" },
        { apiKey: "same-key", id: "b", tier: "pro" },
      ],
    });
    expect(result.success).toBe(false);
  });

  it("rejects a non-positive rate or burst", () => {
    const result = clientsConfigSchema.safeParse({
      ...validConfig,
      tiers: { free: { rate: 0, burst: 5 } },
    });
    expect(result.success).toBe(false);
  });
});
