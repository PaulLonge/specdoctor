// The one HTTP-ish entry point: turns a request into a status and a body.
import { allow } from './limiter.js';

export function handle(req) {
  if (!allow(req.client)) return { status: 429, body: 'slow down' };
  return { status: 200, body: `hello ${req.client}` };
}
