// Automatic WhatsApp messages from the official number, for website leads:
//   /borang  → "Book a free site visit" form        /webchat → "WhatsApp us" popup on the website
// The text is that quick reply (Settings › Quick replies). Delete it to switch that auto-reply off.
import { prisma } from "../db";
import { emit } from "../realtime";
import { enqueueSend } from "../queues";
import { fillTemplate } from "@/lib/quick-replies";
import { connectedWhatsApp, isValidPhone, openWhatsAppChat, waJid } from "./whatsapp-chat";

export const FORM_REPLY_SHORTCUT = "borang";
export const WEBCHAT_REPLY_SHORTCUT = "webchat";
const COOLDOWN_MS = 24 * 3600_000;

export type ConfirmResult =
  | { sent: true; conversationId: string }
  | { sent: false; reason: "no-template" | "no-channel" | "bad-phone" | "cooldown" };

/**
 * Queue the confirmation for `phone` (digits with country code, e.g. 601112345678).
 * At most one automatic message per number per 24h, so double-submits or a stranger's
 * number typed into the form can't make our number send repeatedly.
 */
export function sendFormConfirmation(input: { contactId: string; phone: string; name: string }) {
  return sendAutoReply({ ...input, shortcut: FORM_REPLY_SHORTCUT });
}

export async function sendAutoReply(input: {
  contactId: string; phone: string; name: string; shortcut: string; message?: string;
}): Promise<ConfirmResult> {
  if (!isValidPhone(input.phone)) return { sent: false, reason: "bad-phone" };

  const template = await prisma.quickReply.findUnique({ where: { shortcut: input.shortcut } });
  if (!template) return { sent: false, reason: "no-template" };

  const channel = await connectedWhatsApp();
  if (!channel) return { sent: false, reason: "no-channel" };

  const jid = waJid(input.phone);
  const text = fillTemplate(template.body, { name: input.name, agent: "CuciNow", message: input.message });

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

    const conversation = await openWhatsAppChat(tx, channel, input.contactId, input.phone);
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
