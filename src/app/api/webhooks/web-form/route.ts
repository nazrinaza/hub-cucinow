import crypto from "node:crypto";
import { z } from "zod";
import { prisma } from "@/server/db";
import { env } from "@/server/env";
import { emit } from "@/server/realtime";
import { ensureLeadDeal } from "@/server/services/deals";
import { isValidPhone } from "@/server/services/whatsapp-chat";
import { sendFormConfirmation, type ConfirmResult } from "@/server/services/form-confirmation";
import { normalizeMyPhone } from "@/lib/phone";

// cucinow.co "Book my free site visit" form → lead card.
// The website's form handler POSTs JSON here with header `x-form-secret: <WEB_FORM_SECRET>`.
const Body = z.object({
  name: z.string().min(1).max(200),
  phone: z.string().min(6).max(30),
  email: z.email().optional().or(z.literal("")),
  company: z.string().max(200).optional(),
  agentCode: z.string().max(50).optional(),
  spaceType: z.string().max(100).optional(),
  cleanType: z.string().max(100).optional(),
  preferredAt: z.string().max(100).optional(), // free text or ISO date from the form
  consent: z.boolean().optional(),
});

function secretOk(given: string | null) {
  if (!given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(env.webFormSecret);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function POST(req: Request) {
  if (!secretOk(req.headers.get("x-form-secret"))) return Response.json({ error: "unauthorized" }, { status: 401 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "invalid", details: parsed.error.issues }, { status: 400 });
  const f = parsed.data;
  const phone = normalizeMyPhone(f.phone);
  // Must look like a real number: an empty or junk value would merge unrelated leads into one contact.
  if (!isValidPhone(phone)) {
    return Response.json({ error: "invalid", details: [{ path: ["phone"], message: "Not a valid phone number" }] }, { status: 400 });
  }
  const visit = f.preferredAt && !Number.isNaN(Date.parse(f.preferredAt)) ? new Date(f.preferredAt) : null;

  const { deal, contactId } = await prisma.$transaction(async (tx) => {
    const contact = await tx.contact.upsert({
      where: { phone },
      create: { phone, name: f.name, email: f.email || null, company: f.company, marketingConsent: f.consent ?? false },
      update: { email: f.email || undefined, company: f.company || undefined },
    });
    const deal = await ensureLeadDeal(tx, {
      contactId: contact.id,
      title: f.company || f.name,
      source: "WEB_FORM",
      extra: {
        spaceType: f.spaceType,
        cleanTypes: f.cleanType ? [f.cleanType] : [],
        siteVisitAt: visit,
      },
    });
    return { deal, contactId: contact.id };
  });

  if (!deal.created && f.preferredAt) {
    await prisma.dealEvent.create({
      data: { dealId: deal.dealId, type: "NOTE", data: { text: `Website form again: ${f.spaceType ?? ""} ${f.cleanType ?? ""} ${f.preferredAt}` } },
    });
  }
  emit({ type: "deal.changed", dealId: deal.dealId });

  // The lead is saved either way; a WhatsApp problem must never fail the website's form.
  let whatsapp: ConfirmResult | { sent: false; reason: "error" };
  try {
    whatsapp = await sendFormConfirmation({ contactId, phone, name: f.name });
  } catch (err) {
    console.error("[web-form] WhatsApp confirmation failed", err);
    whatsapp = { sent: false, reason: "error" };
  }
  return Response.json({ ok: true, dealId: deal.dealId, whatsapp: whatsapp.sent ? "queued" : whatsapp.reason });
}
