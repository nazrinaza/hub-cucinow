// Fixed-window counters in Redis, for public endpoints anyone on the internet can call.
import Redis from "ioredis";
import { env } from "./env";

const g = globalThis as unknown as { rlRedis?: Redis };
const redis = () => (g.rlRedis ??= new Redis(env.redisUrl));

/** true while `key` has been hit at most `max` times in the current `windowSec` window. */
export async function underLimit(key: string, max: number, windowSec: number) {
  const k = `rl:${key}`;
  const n = await redis().incr(k);
  if (n === 1) await redis().expire(k, windowSec);
  return n <= max;
}

/** Client IP. Caddy replaces any X-Forwarded-For sent by the client, so the first entry is real. */
export function clientIp(req: Request) {
  return req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
}
