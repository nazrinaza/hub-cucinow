import type { Prisma } from "@prisma/client";
import type { ConversationRow } from "@/lib/types";

export const conversationRowInclude = {
  channel: { select: { id: true, type: true, name: true } },
  contact: { select: { id: true, name: true, phone: true } },
  assignee: { select: { id: true, name: true } },
} satisfies Prisma.ConversationInclude;

type Row = Prisma.ConversationGetPayload<{ include: typeof conversationRowInclude }>;

export function toConversationRow(c: Row): ConversationRow {
  const waiting = !!c.lastInboundAt && (!c.lastOutboundAt || c.lastOutboundAt < c.lastInboundAt);
  return {
    id: c.id,
    channel: c.channel,
    contact: c.contact,
    assignee: c.assignee,
    status: c.status,
    unreadCount: c.unreadCount,
    lastMessageText: c.lastMessageText,
    lastMessageAt: c.lastMessageAt?.toISOString() ?? null,
    waiting,
    waitingSince: waiting ? c.lastInboundAt!.toISOString() : null,
  };
}
