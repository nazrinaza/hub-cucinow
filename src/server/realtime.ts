// Emit socket.io events from anywhere (API routes, worker) through Redis.
// server.ts runs the socket.io server with the Redis adapter, which relays them to browsers.
import { Emitter } from "@socket.io/redis-emitter";
import Redis from "ioredis";
import { env } from "./env";
import { ROOM_STAFF } from "./constants";

export type RealtimeEvent =
  | {
      type: "message.created";
      conversationId: string;
      /** Only set for customer messages, so browsers can alert without another request. */
      inbound?: { from: string; preview: string; assigneeId: string | null };
    }
  | { type: "message.status"; conversationId: string; messageId: string; status: string }
  | { type: "conversation.updated"; conversationId: string }
  | { type: "deal.changed"; dealId: string }
  | { type: "channel.status"; channelId: string; status: string };

const g = globalThis as unknown as { emitter?: Emitter };

function emitter() {
  g.emitter ??= new Emitter(new Redis(env.redisUrl));
  return g.emitter;
}

/** Fire-and-forget. Only call AFTER the DB write committed. */
export function emit(event: RealtimeEvent) {
  try {
    emitter().to(ROOM_STAFF).emit(event.type, event);
  } catch (err) {
    console.error("[realtime] emit failed", err);
  }
}
