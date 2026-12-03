// Background worker: processes webhooks, sends messages (paced), checks channel health.
//   npm run worker
import { Worker, type Job } from "bullmq";
import { prisma } from "../src/server/db";
import { connection, QUEUE, type InboundJob, type OutboundJob } from "../src/server/queues";
import { emit } from "../src/server/realtime";
import { processMessage, processStatus, isUniqueViolation } from "../src/server/services/inbound";
import { parseWaAkgMessage, parseWaAkgStatus, waAkg, type WaAkgWebhook } from "../src/server/channels/wa-akg";
import { RateLimitedError, SessionInvalidError } from "../src/server/channels/types";
import { Queue } from "bullmq";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const rand = (min: number, max: number) => min + Math.floor(Math.random() * (max - min + 1));

// ---------- inbound: webhook payload → DB ----------
const inbound = new Worker<InboundJob>(
  QUEUE.inbound,
  async (job) => {
    const ev = await prisma.inboundEvent.findUnique({ where: { id: job.data.inboundEventId } });
    if (!ev || ev.processedAt) return;

    if (ev.provider === "wa-akg") {
      const p = ev.payload as unknown as WaAkgWebhook;
      const channel = await prisma.channel.findUnique({ where: { externalAccountId: p.sessionId } });
      if (!channel) throw new Error(`No channel for WA-AKG session ${p.sessionId}`);

      const msg = parseWaAkgMessage(p);
      if (msg) await processMessage(channel.id, channel.type, msg);
      const st = parseWaAkgStatus(p);
      if (st) await processStatus(channel.id, st);
    }

    await prisma.inboundEvent.update({ where: { id: ev.id }, data: { processedAt: new Date(), error: null } });
  },
  { connection: connection(), concurrency: 4 },
);
inbound.on("failed", async (job, err) => {
  console.error("[inbound] failed", job?.id, err.message);
  if (job) await prisma.inboundEvent.update({ where: { id: job.data.inboundEventId }, data: { error: err.message } }).catch(() => {});
});

// ---------- outbound: one message at a time, ≥5s apart (BACKEND.md §3 safe-sending) ----------
const outbound: Worker<OutboundJob> = new Worker<OutboundJob>(
  QUEUE.outbound,
  async (job: Job<OutboundJob>) => {
    const msg = await prisma.message.findUnique({
      where: { id: job.data.messageId },
      include: { conversation: { include: { channel: true } } },
    });
    if (!msg || msg.status !== "QUEUED" || !msg.text) return;
    const { conversation } = msg;
    const channel = conversation.channel;

    await sleep(rand(1000, 4000)); // human-like "typing" pause

    try {
      if (channel.type !== "WHATSAPP_UNOFFICIAL" || !channel.externalAccountId) {
        throw new Error(`Sending on ${channel.type} not implemented yet`);
      }
      const externalId = await waAkg.sendText(channel.externalAccountId, conversation.externalThreadId, msg.text);
      try {
        await prisma.message.update({ where: { id: msg.id }, data: { status: "SENT", externalMessageId: externalId } });
      } catch (e) {
        // The webhook echo may have stored this id first — just mark ours as sent.
        if (!isUniqueViolation(e)) throw e;
        await prisma.message.update({ where: { id: msg.id }, data: { status: "SENT" } });
      }
      await prisma.conversation.update({
        where: { id: conversation.id },
        data: {
          // An automatic message is not a staff reply: keep the chat "waiting" until a person answers.
          ...(!msg.isAutomated && { lastOutboundAt: new Date() }),
          lastMessageAt: new Date(),
          lastMessageText: msg.text.slice(0, 200),
        },
      });
      emit({ type: "message.status", conversationId: conversation.id, messageId: msg.id, status: "SENT" });
      emit({ type: "conversation.updated", conversationId: conversation.id });
    } catch (err) {
      if (err instanceof RateLimitedError) {
        await outbound.rateLimit(err.retryAfterSec * 1000);
        throw Worker.RateLimitError(); // re-queued, not counted as a failed attempt
      }
      if (err instanceof SessionInvalidError) {
        await prisma.channel.update({ where: { id: channel.id }, data: { status: "DISCONNECTED" } });
        emit({ type: "channel.status", channelId: channel.id, status: "DISCONNECTED" });
        await markFailed(msg.id, conversation.id, "WhatsApp is disconnected — re-scan the QR code");
        return;
      }
      throw err; // retried by BullMQ (attempts set when queued)
    }
  },
  { connection: connection(), concurrency: 1, limiter: { max: 1, duration: 5000 } },
);
outbound.on("failed", async (job, err) => {
  if (!job || job.attemptsMade < (job.opts.attempts ?? 1)) return;
  const msg = await prisma.message.findUnique({ where: { id: job.data.messageId }, select: { conversationId: true } });
  if (msg) await markFailed(job.data.messageId, msg.conversationId, err.message);
});

async function markFailed(messageId: string, conversationId: string, error: string) {
  await prisma.message.update({ where: { id: messageId }, data: { status: "FAILED", error } });
  emit({ type: "message.status", conversationId, messageId, status: "FAILED" });
}

// ---------- maintenance: channel health every minute, cleanup ----------
const STATUS_MAP: Record<string, "CONNECTED" | "DISCONNECTED" | "LOGGED_OUT"> = {
  CONNECTED: "CONNECTED",
  LOGGED_OUT: "LOGGED_OUT",
};

const maintenanceQueue = new Queue(QUEUE.maintenance, { connection: connection() });
void maintenanceQueue.upsertJobScheduler("channel-health", { every: 60_000 }, { name: "channel-health" });

const maintenance = new Worker(
  QUEUE.maintenance,
  async () => {
    const channels = await prisma.channel.findMany({ where: { type: "WHATSAPP_UNOFFICIAL", externalAccountId: { not: null } } });
    for (const ch of channels) {
      if (ch.status === "PENDING") continue; // still waiting for first QR scan
      const raw = await waAkg.sessionStatus(ch.externalAccountId!).catch(() => null);
      const status = raw ? STATUS_MAP[raw] ?? "DISCONNECTED" : "ERROR";
      if (status !== ch.status) {
        await prisma.channel.update({ where: { id: ch.id }, data: { status } });
        emit({ type: "channel.status", channelId: ch.id, status });
        console.warn(`[health] channel ${ch.name}: ${ch.status} → ${status}`);
      }
    }
    // PDPA: raw webhook payloads are kept 90 days only.
    await prisma.inboundEvent.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 90 * 864e5) } } });
  },
  { connection: connection(), concurrency: 1 },
);

console.log("> worker running: inbound, outbound (1 per 5s), maintenance");

async function shutdown() {
  await Promise.all([inbound.close(), outbound.close(), maintenance.close(), maintenanceQueue.close()]);
  await prisma.$disconnect();
  process.exit(0);
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
