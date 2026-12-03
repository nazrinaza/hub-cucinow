import { Prisma, type ChannelType } from "@prisma/client";
import { prisma } from "../db";
import { emit } from "../realtime";
import type { NormalizedMessage, NormalizedStatus } from "../channels/types";
import { ensureLeadDeal } from "./deals";
import { HIDDEN_NUMBER_LABEL } from "../../lib/phone";
import { sourceFromFirstMessage } from "../../lib/sources";

/**
 * Store one message (either direction) and keep contact / conversation / deal in sync.
 * Idempotent: the same externalMessageId is stored once.
 */
export async function processMessage(channelId: string, channelType: ChannelType, m: NormalizedMessage) {
  const result = await prisma.$transaction(async (tx) => {
    // 1. Contact (one person can have many channel identities)
    const identity = await tx.contactIdentity.findUnique({
      where: { channelType_externalId: { channelType, externalId: m.sender.externalId } },
    });
    let contactId = identity?.contactId;
    if (!contactId) {
      const byPhone = m.sender.phone ? await tx.contact.findUnique({ where: { phone: m.sender.phone } }) : null;
      const contact = byPhone ?? (await tx.contact.create({ data: { phone: m.sender.phone, name: m.sender.displayName } }));
      contactId = contact.id;
      await tx.contactIdentity.create({ data: { contactId, channelType, externalId: m.sender.externalId } });
    } else if (m.sender.displayName) {
      await tx.contact.updateMany({ where: { id: contactId, name: null }, data: { name: m.sender.displayName } });
    }

    // 2. Conversation
    const conversation = await tx.conversation.upsert({
      where: { channelId_externalThreadId: { channelId, externalThreadId: m.externalThreadId } },
      create: { channelId, contactId, externalThreadId: m.externalThreadId },
      update: {},
    });

    // 3. Message (dedupe). Our own CRM sends echo back as "message.sent" — attach the id instead of duplicating.
    const exists = await tx.message.findFirst({
      where: { conversationId: conversation.id, externalMessageId: m.externalMessageId },
      select: { id: true },
    });
    if (exists) return null;

    if (m.fromMe) {
      const pending = await tx.message.findFirst({
        where: {
          conversationId: conversation.id, direction: "OUT", externalMessageId: null, text: m.text ?? null,
          createdAt: { gte: new Date(Date.now() - 5 * 60_000) },
        },
        orderBy: { createdAt: "desc" },
      });
      if (pending) {
        await tx.message.update({ where: { id: pending.id }, data: { externalMessageId: m.externalMessageId, status: "SENT" } });
        return null;
      }
    }

    await tx.message.create({
      data: {
        conversationId: conversation.id,
        direction: m.fromMe ? "OUT" : "IN",
        kind: m.kind,
        text: m.text,
        mediaUrl: m.mediaUrl,
        externalMessageId: m.externalMessageId,
        status: m.fromMe ? "SENT" : "DELIVERED",
        createdAt: m.sentAt,
      },
    });

    const preview = m.text?.slice(0, 200) ?? `[${m.kind.toLowerCase()}]`;
    await tx.conversation.update({
      where: { id: conversation.id },
      data: m.fromMe
        ? { lastMessageText: preview, lastMessageAt: m.sentAt, lastOutboundAt: m.sentAt }
        : { lastMessageText: preview, lastMessageAt: m.sentAt, lastInboundAt: m.sentAt, unreadCount: { increment: 1 }, status: "OPEN" },
    });

    // 4. Every new inbound contact becomes a card on the board.
    let dealId: string | null = null;
    if (!m.fromMe) {
      const deal = await ensureLeadDeal(tx, {
        contactId,
        title: m.sender.displayName ?? m.sender.phone ?? HIDDEN_NUMBER_LABEL,
        source: sourceFromFirstMessage(m.text, channelType), // only used if this creates a new card
        preferredOwnerId: conversation.assigneeId,
      });
      if (deal.created) dealId = deal.dealId;
      if (!conversation.assigneeId && deal.ownerId) {
        await tx.conversation.update({ where: { id: conversation.id }, data: { assigneeId: deal.ownerId } });
      }
    }
    const inbound = m.fromMe
      ? undefined
      : {
          from: m.sender.displayName ?? m.sender.phone ?? "Customer",
          preview: preview.slice(0, 120),
          assigneeId: (await tx.conversation.findUnique({ where: { id: conversation.id }, select: { assigneeId: true } }))
            ?.assigneeId ?? null,
        };
    return { conversationId: conversation.id, dealId, inbound };
  });

  if (result) {
    emit({ type: "message.created", conversationId: result.conversationId, inbound: result.inbound });
    emit({ type: "conversation.updated", conversationId: result.conversationId });
    if (result.dealId) emit({ type: "deal.changed", dealId: result.dealId });
  }
}

const ORDER = { QUEUED: 0, SENT: 1, DELIVERED: 2, READ: 3, FAILED: -1 } as const;

export async function processStatus(channelId: string, s: NormalizedStatus) {
  const msg = await prisma.message.findFirst({
    where: { externalMessageId: s.externalMessageId, conversation: { channelId } },
    select: { id: true, status: true, conversationId: true },
  });
  if (!msg || ORDER[msg.status] >= ORDER[s.status]) return; // never go backwards (READ → DELIVERED)
  await prisma.message.update({ where: { id: msg.id }, data: { status: s.status } });
  emit({ type: "message.status", conversationId: msg.conversationId, messageId: msg.id, status: s.status });
}

export function isUniqueViolation(err: unknown) {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
}
