// Website form → one automatic WhatsApp confirmation from the official number.
// The text is the quick reply "/borang" (Settings › Quick replies). Delete it to switch this off.
import { prisma } from "../db";
import { emit } from "../realtime";
import { enqueueSend } from "../queues";
import { fillTemplate, firstName } from "@/lib/quick-replies";

export const FORM_REPLY_SHORTCUT = "borang";
const COOLDOWN_MS = 24 * 3600_000;

export type ConfirmResult =
  | { sent: true; conversationId: string }
  | { sent: false; reason: "no-template" | "no-channel" | "bad-phone" | "cooldown" };

/**
 * Queue the confirmation for `phone` (digits with country code, e.g. 601112345678).
 * At most one automatic message per number per 24h, so double-submits or a stranger's
 * number typed into the form can't make our number send repeatedly.
 */
export async function sendFormConfirmation(input: { contactId: string; phone: string; name: string }): Promise<ConfirmResult> {
  if (!/^\d{9,15}$/.test(input.phone)) return { sent: false, reason: "bad-phone" };

  const template = await prisma.quickReply.findUnique({ where: { shortcut: FORM_REPLY_SHORTCUT } });
  if (!template) return { sent: false, reason: "no-template" };

  const channel = await prisma.channel.findFirst({
    where: { type: "WHATSAPP_UNOFFICIAL", status: "CONNECTED", externalAccountId: { not: null } },
    orderBy: { createdAt: "asc" },
  });
  if (!channel) return { sent: false, reason: "no-channel" };

  const jid = `${input.phone}@s.whatsapp.net`;
  const text = fillTemplate(template.body, { name: firstName(input.name), agent: "CuciNow" });

  const result = await prisma.$transaction(async (tx) => {
    // Serialise per phone number: two submits in the same second can't both pass the 24h check.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"form-confirm:" + input.phone}))`;

    const recent = await tx.message.findFirst({
      where: {
        isAutomated: true,
        createdAt: { gte: new Date(Date.now() - COOLDOWN_MS) },
        conversation: { channelId: channel.id, externalThreadId: jid },
      },
      select: { id: true },
    });
    if (recent) return null;

    // Same identity row an inbound reply will look up, so the customer's answer lands in this chat.
    await tx.contactIdentity.upsert({
      where: { channelType_externalId: { channelType: channel.type, externalId: jid } },
      create: { contactId: input.contactId, channelType: channel.type, externalId: jid },
      update: {},
    });
    const conversation = await tx.conversation.upsert({
      where: { channelId_externalThreadId: { channelId: channel.id, externalThreadId: jid } },
      create: { channelId: channel.id, contactId: input.contactId, externalThreadId: jid },
      update: { status: "OPEN" },
    });
    const msg = await tx.message.create({
      data: { conversationId: conversation.id, direction: "OUT", kind: "TEXT", text, status: "QUEUED", isAutomated: true },
    });
    await tx.conversation.update({
      where: { id: conversation.id },
      data: { lastMessageText: text.slice(0, 200), lastMessageAt: msg.createdAt },
    });
    return { conversationId: conversation.id, messageId: msg.id };
  });

  if (!result) return { sent: false, reason: "cooldown" };
  await enqueueSend(result.messageId); // after commit, so the worker always finds the row
  emit({ type: "message.created", conversationId: result.conversationId });
  return { sent: true, conversationId: result.conversationId };
}
