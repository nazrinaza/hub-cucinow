// "WhatsApp us" popup on cucinow.co (public/widget.js) → lead card + chat in the Inbox,
// then an automatic WhatsApp from our number (/webchat quick reply) so the talk continues there.
// Public: no login and no secret (it runs in visitors' browsers), so it is guarded by an Origin
// allow-list, a honeypot field and rate limits instead.
import { z } from "zod";
import { prisma } from "@/server/db";
import { emit } from "@/server/realtime";
import { ensureLeadDeal } from "@/server/services/deals";
import { connectedWhatsApp, isValidPhone, openWhatsAppChat } from "@/server/services/whatsapp-chat";
import { sendAutoReply, WEBCHAT_REPLY_SHORTCUT } from "@/server/services/form-confirmation";
import { clientIp, underLimit } from "@/server/rate-limit";
import { normalizeMyPhone } from "@/lib/phone";
import { WEBSITE_MESSAGE_PREFIX } from "@/lib/sources";

const SOURCE = "WEBSITE_WHATSAPP";

function allowedOrigins() {
  return (process.env.PUBLIC_WIDGET_ORIGINS ?? "https://cucinow.co,https://www.cucinow.co")
    .split(",").map((s) => s.trim().replace(/\/$/, "")).filter(Boolean);
}

function cors(origin: string | null): Record<string, string> {
  if (!origin || !allowedOrigins().includes(origin)) return {};
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-methods": "POST, OPTIONS",
    "access-control-allow-headers": "content-type",
    "access-control-max-age": "86400",
    vary: "Origin",
  };
}

const reply = (origin: string | null, body: unknown, status = 200) =>
  Response.json(body, { status, headers: cors(origin) });

export function OPTIONS(req: Request) {
  return new Response(null, { status: 204, headers: cors(req.headers.get("origin")) });
}

const Body = z.object({
  name: z.string().trim().min(1).max(80),
  phone: z.string().trim().min(6).max(30),
  message: z.string().trim().min(1).max(1000),
  page: z.string().max(300).optional(), // page the visitor was on
  website: z.string().optional(), // honeypot: hidden in the form, only bots fill it
});

export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  if (!cors(origin)["access-control-allow-origin"]) return reply(origin, { error: "forbidden" }, 403);

  // 5 per visitor per hour, 60 per hour in total: protects the WhatsApp number from floods.
  const ip = clientIp(req);
  if (!(await underLimit(`wa-enquiry:ip:${ip}`, 5, 3600)) || !(await underLimit("wa-enquiry:all", 60, 3600))) {
    return reply(origin, { error: "rate_limited", message: "Too many messages — please try again later." }, 429);
  }

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return reply(origin, { error: "invalid", message: "Please fill in your name, phone and message." }, 400);
  const f = parsed.data;
  if (f.website) return reply(origin, { ok: true }); // bot: pretend it worked, store nothing

  const phone = normalizeMyPhone(f.phone);
  if (!isValidPhone(phone)) return reply(origin, { error: "invalid_phone", message: "Please enter a valid phone number." }, 400);

  const channel = await connectedWhatsApp();
  const now = new Date();
  const text = WEBSITE_MESSAGE_PREFIX + f.message;

  const saved = await prisma.$transaction(async (tx) => {
    const contact = await tx.contact.upsert({ where: { phone }, create: { phone, name: f.name }, update: {} });
    const deal = await ensureLeadDeal(tx, { contactId: contact.id, title: f.name, source: SOURCE });
    await tx.dealEvent.create({
      data: { dealId: deal.dealId, type: "NOTE", data: { text: `WhatsApp popup on website${f.page ? ` (${f.page})` : ""}: ${f.message}` } },
    });

    // Put the question in the customer's WhatsApp chat, as if they had sent it there,
    // so staff see it in the Inbox and get the usual alert.
    let conversationId: string | null = null;
    let assigneeId: string | null = null;
    if (channel) {
      const conv = await openWhatsAppChat(tx, channel, contact.id, phone);
      await tx.message.create({ data: { conversationId: conv.id, direction: "IN", kind: "TEXT", text, status: "DELIVERED", createdAt: now } });
      const updated = await tx.conversation.update({
        where: { id: conv.id },
        data: { lastMessageText: text.slice(0, 200), lastMessageAt: now, lastInboundAt: now, unreadCount: { increment: 1 }, status: "OPEN" },
      });
      conversationId = conv.id;
      assigneeId = updated.assigneeId;
    }
    return { contactId: contact.id, dealId: deal.dealId, conversationId, assigneeId };
  });

  emit({ type: "deal.changed", dealId: saved.dealId });
  if (saved.conversationId) {
    emit({
      type: "message.created",
      conversationId: saved.conversationId,
      inbound: { from: f.name, preview: text.slice(0, 120), assigneeId: saved.assigneeId },
    });
    emit({ type: "conversation.updated", conversationId: saved.conversationId });
  }

  // The lead is saved either way; a WhatsApp problem must never show the visitor an error.
  let whatsapp = "later";
  try {
    const r = await sendAutoReply({ contactId: saved.contactId, phone, name: f.name, shortcut: WEBCHAT_REPLY_SHORTCUT, message: f.message });
    if (r.sent) whatsapp = "queued";
  } catch (err) {
    console.error("[whatsapp-enquiry] auto-reply failed", err);
  }
  return reply(origin, { ok: true, whatsapp });
}
