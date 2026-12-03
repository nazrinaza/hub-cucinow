import { z } from "zod";
import { prisma } from "@/server/db";
import { HttpError, json, requireUser, route, visibleTo } from "@/server/http";
import { emit } from "@/server/realtime";
import { conversationRowInclude, toConversationRow } from "@/server/services/conversations";
import type { ConversationDetail } from "@/lib/types";

type Ctx = { params: Promise<{ id: string }> };

// Opening a conversation also marks it read.
export const GET = route(async (_req, { params }: Ctx) => {
  const user = await requireUser();
  const { id } = await params;
  const conv = await prisma.conversation.findFirst({
    where: { id, ...visibleTo(user, "assigneeId") },
    include: {
      ...conversationRowInclude,
      messages: {
        orderBy: { createdAt: "desc" },
        take: 100,
        include: { sentBy: { select: { name: true } } },
      },
    },
  });
  if (!conv) throw new HttpError(404, "NOT_FOUND", "Conversation not found");

  if (conv.unreadCount > 0) {
    await prisma.conversation.update({ where: { id }, data: { unreadCount: 0 } });
    emit({ type: "conversation.updated", conversationId: id });
  }
  const deal = await prisma.deal.findFirst({
    where: { contactId: conv.contactId },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });

  const detail: ConversationDetail = {
    ...toConversationRow(conv),
    unreadCount: 0,
    dealId: deal?.id ?? null,
    messages: conv.messages.reverse().map((m) => ({
      id: m.id, direction: m.direction, kind: m.kind, text: m.text, mediaUrl: m.mediaUrl,
      status: m.status, error: m.error, createdAt: m.createdAt.toISOString(), sentBy: m.sentBy,
      isAutomated: m.isAutomated,
    })),
  };
  return json(detail);
});

const Patch = z.object({
  assigneeId: z.string().nullable().optional(),
  status: z.enum(["OPEN", "SNOOZED", "CLOSED"]).optional(),
});

export const PATCH = route(async (req, { params }: Ctx) => {
  const user = await requireUser();
  const { id } = await params;
  const data = Patch.parse(await req.json());
  const conv = await prisma.conversation.findFirst({ where: { id, ...visibleTo(user, "assigneeId") } });
  if (!conv) throw new HttpError(404, "NOT_FOUND", "Conversation not found");
  await prisma.conversation.update({ where: { id }, data });
  emit({ type: "conversation.updated", conversationId: id });
  return json({ ok: true });
});
