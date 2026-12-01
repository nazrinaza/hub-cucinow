import { prisma } from "@/server/db";
import { inboundQueue } from "@/server/queues";
import { verifyWaAkgSignature, waAkgEventId, type WaAkgWebhook } from "@/server/channels/wa-akg";
import { isUniqueViolation } from "@/server/services/inbound";

// Store → enqueue → 200 fast. All real work happens in the worker (BACKEND.md §1).
export async function POST(req: Request) {
  const raw = await req.text();
  if (!verifyWaAkgSignature(raw, req.headers.get("x-webhook-signature"))) {
    return Response.json({ error: "bad signature" }, { status: 401 });
  }

  let payload: WaAkgWebhook;
  try {
    payload = JSON.parse(raw);
  } catch {
    return Response.json({ error: "bad json" }, { status: 400 });
  }
  if (payload.event === "test") return Response.json({ ok: true });

  const relevant = ["message.received", "message.sent", "message.status"];
  if (!relevant.includes(payload.event)) return Response.json({ ok: true, ignored: payload.event });

  try {
    const ev = await prisma.inboundEvent.create({
      data: { provider: "wa-akg", externalId: waAkgEventId(payload), payload: payload as object },
    });
    await inboundQueue().add("wa-akg", { inboundEventId: ev.id }, {
      jobId: ev.id,
      attempts: 5,
      backoff: { type: "exponential", delay: 2000 },
      removeOnComplete: 1000,
      removeOnFail: 5000,
    });
  } catch (err) {
    if (!isUniqueViolation(err)) throw err; // duplicate delivery → already stored, fine
  }
  return Response.json({ ok: true });
}
