export interface User {
  id: string;
  name: string;
  email: string;
}

export const users: User[] = [
  { id: "u1", name: "Ada Lovelace", email: "ada@example.com" },
  { id: "u2", name: "Grace Hopper", email: "grace@example.com" },
  { id: "u3", name: "Margaret Hamilton", email: "margaret@example.com" },
];

/** Simulates realistic backend latency so traces/metrics have something to show. */
export async function simulateLatency(minMs = 20, maxMs = 120): Promise<void> {
  const delay = minMs + Math.random() * (maxMs - minMs);
  await new Promise((resolve) => setTimeout(resolve, delay));
}
