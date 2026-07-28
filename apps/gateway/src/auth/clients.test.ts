import { describe, expect, it } from "vitest";
import type { ClientsConfig } from "@tollbooth/shared";
import { ClientRegistry } from "./clients.js";

const config: ClientsConfig = {
  tiers: { free: { rate: 2, burst: 5 }, pro: { rate: 20, burst: 40 } },
  clients: [{ apiKey: "demo-key-free", id: "demo-free", tier: "free" }],
};

describe("ClientRegistry", () => {
  it("looks up a client by API key", () => {
    const registry = new ClientRegistry(config);
    const record = registry.lookup("demo-key-free");
    expect(record).toEqual({ id: "demo-free", tier: "free", tierConfig: { rate: 2, burst: 5 } });
  });

  it("returns undefined for an unknown key", () => {
    const registry = new ClientRegistry(config);
    expect(registry.lookup("nope")).toBeUndefined();
  });
});
