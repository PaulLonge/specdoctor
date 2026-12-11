// Fixed-window rate limiter: a client gets MAX_REQUESTS per WINDOW_MS.
import { hit, reset } from './store.js';

export const MAX_REQUESTS = 60;
export const WINDOW_MS = 60_000;

export function allow(client, now = Date.now()) {
  let b = hit(client, now);
  if (now - b.start >= WINDOW_MS) {
    reset(client, now);
    b = hit(client, now);
  }
  return b.count <= MAX_REQUESTS;
}
