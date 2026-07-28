export interface Order {
  id: string;
  item: string;
  quantity: number;
  total: number;
}

export const orders: Order[] = [
  { id: "o1", item: "Mechanical keyboard", quantity: 1, total: 129.99 },
  { id: "o2", item: "USB-C hub", quantity: 2, total: 59.98 },
  { id: "o3", item: "Monitor arm", quantity: 1, total: 89.5 },
];

/** Simulates realistic backend latency so traces/metrics have something to show. */
export async function simulateLatency(minMs = 30, maxMs = 150): Promise<void> {
  const delay = minMs + Math.random() * (maxMs - minMs);
  await new Promise((resolve) => setTimeout(resolve, delay));
}
