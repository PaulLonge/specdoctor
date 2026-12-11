// In-memory request counters, one bucket per client.
const buckets = new Map();

export function hit(client, now) {
  const b = buckets.get(client) || { start: now, count: 0 };
  b.count += 1;
  buckets.set(client, b);
  return b;
}

export function reset(client, now) {
  buckets.set(client, { start: now, count: 0 });
}

export function forget(client) {
  buckets.delete(client);
}
