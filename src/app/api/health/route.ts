import Redis from "ioredis";
import { prisma } from "@/server/db";
import { env } from "@/server/env";

export async function GET() {
  const checks: Record<string, boolean> = {};
  checks.db = await prisma.$queryRaw`SELECT 1`.then(() => true, () => false);
  const redis = new Redis(env.redisUrl, { lazyConnect: true, maxRetriesPerRequest: 1 });
  checks.redis = await redis.connect().then(() => redis.ping()).then(() => true, () => false);
  redis.disconnect();
  const ok = Object.values(checks).every(Boolean);
  return Response.json({ ok, ...checks }, { status: ok ? 200 : 503 });
}
