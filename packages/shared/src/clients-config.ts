import { z } from "zod";

/**
 * A rate tier: token-bucket parameters shared by every client assigned to it.
 * `rate` is tokens refilled per second; `burst` is the bucket's max capacity
 * (and therefore the max number of requests a client can make instantaneously).
 */
export const tierSchema = z.object({
  rate: z.number().positive(),
  burst: z.number().positive(),
});
export type Tier = z.infer<typeof tierSchema>;

export const clientSchema = z.object({
  apiKey: z.string().min(1),
  id: z.string().min(1),
  tier: z.string().min(1),
});
export type Client = z.infer<typeof clientSchema>;

export const clientsConfigSchema = z
  .object({
    tiers: z.record(z.string(), tierSchema),
    clients: z.array(clientSchema),
  })
  .superRefine((config, ctx) => {
    for (const [index, client] of config.clients.entries()) {
      if (!(client.tier in config.tiers)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["clients", index, "tier"],
          message: `client "${client.id}" references unknown tier "${client.tier}"`,
        });
      }
    }

    const seenKeys = new Set<string>();
    for (const [index, client] of config.clients.entries()) {
      if (seenKeys.has(client.apiKey)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["clients", index, "apiKey"],
          message: `duplicate apiKey for client "${client.id}"`,
        });
      }
      seenKeys.add(client.apiKey);
    }
  });
export type ClientsConfig = z.infer<typeof clientsConfigSchema>;
