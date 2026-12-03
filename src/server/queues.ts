import { Queue } from "bullmq";
import { env } from "./env";

export const QUEUE = {
  inbound: "inbound-process",
  outbound: "outbound-send",
  maintenance: "maintenance",
} as const;

export type InboundJob = { inboundEventId: string };
export type OutboundJob = { messageId: string };

export const connection = () => ({ url: env.redisUrl, maxRetriesPerRequest: null });

const g = globalThis as unknown as { queues?: Record<string, Queue> };
g.queues ??= {};

function queue<T>(name: string): Queue<T> {
  g.queues![name] ??= new Queue(name, { connection: connection() });
  return g.queues![name] as Queue<T>;
}

export const inboundQueue = () => queue<InboundJob>(QUEUE.inbound);
export const outboundQueue = () => queue<OutboundJob>(QUEUE.outbound);

/** Queue one stored QUEUED message for the paced sender (worker: 1 per 5s, retried 3×). */
export function enqueueSend(messageId: string) {
  return outboundQueue().add("send", { messageId }, {
    jobId: messageId,
    attempts: 3,
    backoff: { type: "exponential", delay: 10_000 },
    removeOnComplete: 1000,
    removeOnFail: 5000,
  });
}
