// Open (find or create) the WhatsApp chat with a phone number on our connected line,
// without sending anything. Used by the website-form confirmation and "Start chat".
import type { Channel, Prisma } from "@prisma/client";
import { prisma } from "../db";

export const isValidPhone = (phone: string | null | undefined): phone is string => !!phone && /^\d{9,15}$/.test(phone);
export const waJid = (phone: string) => `${phone}@s.whatsapp.net`;

/** The WhatsApp line we start chats from: the oldest connected one. */
export function connectedWhatsApp() {
  return prisma.channel.findFirst({
    where: { type: "WHATSAPP_UNOFFICIAL", status: "CONNECTED", externalAccountId: { not: null } },
    orderBy: { createdAt: "asc" },
  });
}

/**
 * Same chat id and contact identity an inbound message would create, so the customer's
 * reply lands in this conversation instead of a new one.
 */
export async function openWhatsAppChat(tx: Prisma.TransactionClient, channel: Channel, contactId: string, phone: string) {
  const jid = waJid(phone);
  await tx.contactIdentity.upsert({
    where: { channelType_externalId: { channelType: channel.type, externalId: jid } },
    create: { contactId, channelType: channel.type, externalId: jid },
    update: {},
  });
  return tx.conversation.upsert({
    where: { channelId_externalThreadId: { channelId: channel.id, externalThreadId: jid } },
    create: { channelId: channel.id, contactId, externalThreadId: jid },
    update: { status: "OPEN" },
  });
}
