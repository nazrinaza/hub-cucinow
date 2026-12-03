import { prisma } from "@/server/db";
import { HttpError, json, requireUser, route } from "@/server/http";
import { emit } from "@/server/realtime";
import { connectedWhatsApp, isValidPhone, openWhatsAppChat } from "@/server/services/whatsapp-chat";

// "Start WhatsApp chat" on a lead card: open the chat (nothing is sent) and return its id.
export const POST = route(async (_req, { params }: { params: Promise<{ id: string }> }) => {
  await requireUser();
  const { id } = await params;
  const contact = await prisma.contact.findUnique({ where: { id }, select: { id: true, phone: true } });
  if (!contact) throw new HttpError(404, "NOT_FOUND", "Contact not found");
  if (!isValidPhone(contact.phone)) throw new HttpError(400, "NO_PHONE", "This contact has no valid phone number");

  const channel = await connectedWhatsApp();
  if (!channel) throw new HttpError(409, "CHANNEL_OFFLINE", "WhatsApp is not connected — reconnect it in Channels");

  const conversation = await prisma.$transaction((tx) => openWhatsAppChat(tx, channel, contact.id, contact.phone!));
  emit({ type: "conversation.updated", conversationId: conversation.id });
  return json({ conversationId: conversation.id });
});
