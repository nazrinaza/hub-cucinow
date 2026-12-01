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
