import type { Client, ClientsConfig, Tier } from "@tollbooth/shared";

export interface ClientRecord {
  id: string;
  tier: string;
  tierConfig: Tier;
}

export class ClientRegistry {
  private readonly byApiKey = new Map<string, ClientRecord>();

  constructor(config: ClientsConfig) {
    for (const client of config.clients) {
      this.byApiKey.set(client.apiKey, toRecord(client, config));
    }
  }

  lookup(apiKey: string): ClientRecord | undefined {
    return this.byApiKey.get(apiKey);
  }
}

function toRecord(client: Client, config: ClientsConfig): ClientRecord {
  const tierConfig = config.tiers[client.tier];
  if (!tierConfig) {
    // clientsConfigSchema already validates this can't happen for a well-formed config.
    throw new Error(`client "${client.id}" references unknown tier "${client.tier}"`);
  }
  return { id: client.id, tier: client.tier, tierConfig };
}
