import { z } from "zod";
import { prisma } from "@/server/db";
import { json, requireUser, route } from "@/server/http";
import { emit } from "@/server/realtime";
import { ensureLeadDeal } from "@/server/services/deals";
import { normalizeMyPhone } from "@/lib/phone";

// Manual "+ New lead" (walk-in, phone call, referral).
const Body = z.object({
  title: z.string().min(1).max(200),
  contactName: z.string().max(200).optional(),
  phone: z.string().max(30).optional(),
  company: z.string().max(200).optional(),
  valueRm: z.number().nonnegative().optional(),
});

export const POST = route(async (req) => {
  const user = await requireUser();
  const b = Body.parse(await req.json());
  const phone = b.phone ? normalizeMyPhone(b.phone) : undefined;

  const dealId = await prisma.$transaction(async (tx) => {
    const contact =
      (phone && (await tx.contact.findUnique({ where: { phone } }))) ||
      (await tx.contact.create({ data: { name: b.contactName, phone, company: b.company } }));
    const deal = await ensureLeadDeal(tx, {
      contactId: contact.id,
      title: b.title,
      source: "MANUAL",
      preferredOwnerId: user.role === "AGENT" ? user.id : undefined,
      extra: { valueRm: b.valueRm },
    });
    return deal.dealId;
  });

  emit({ type: "deal.changed", dealId });
  return json({ id: dealId }, 201);
});
