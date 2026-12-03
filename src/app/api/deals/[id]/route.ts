import { z } from "zod";
import { prisma } from "@/server/db";
import { HttpError, json, requireUser, route, visibleTo } from "@/server/http";
import { emit } from "@/server/realtime";

type Ctx = { params: Promise<{ id: string }> };

export const GET = route(async (_req, { params }: Ctx) => {
  const user = await requireUser();
  const { id } = await params;
  const deal = await prisma.deal.findFirst({
    where: { id, ...visibleTo(user, "ownerId") },
    include: {
      stage: true,
      owner: { select: { id: true, name: true } },
      contact: { include: { identities: true } },
      events: { orderBy: { createdAt: "desc" }, take: 50, include: { actor: { select: { name: true } } } },
    },
  });
  if (!deal) throw new HttpError(404, "NOT_FOUND", "Deal not found");
  return json(deal);
});

const Patch = z.object({
  title: z.string().min(1).max(200).optional(),
  valueRm: z.number().nonnegative().nullable().optional(),
  quoteAmountRm: z.number().nonnegative().nullable().optional(),
  spaceType: z.string().max(100).nullable().optional(),
  cleanTypes: z.array(z.string().max(50)).max(10).optional(),
  siteAddress: z.string().max(500).nullable().optional(),
  siteVisitAt: z.iso.datetime({ offset: true }).nullable().optional(),
  ownerId: z.string().nullable().optional(),
  note: z.string().max(2000).optional(),
});

export const PATCH = route(async (req, { params }: Ctx) => {
  const user = await requireUser();
  const { id } = await params;
  const { note, siteVisitAt, ...data } = Patch.parse(await req.json());

  const existing = await prisma.deal.findFirst({ where: { id, ...visibleTo(user, "ownerId") } });
  if (!existing) throw new HttpError(404, "NOT_FOUND", "Deal not found");

  await prisma.$transaction(async (tx) => {
    await tx.deal.update({
      where: { id },
      data: {
        ...data,
        ...(siteVisitAt !== undefined && { siteVisitAt: siteVisitAt ? new Date(siteVisitAt) : null }),
        ...(data.quoteAmountRm != null && !existing.quoteSentAt && { quoteSentAt: new Date() }),
      },
    });
    if (data.ownerId !== undefined && data.ownerId !== existing.ownerId) {
      await tx.dealEvent.create({ data: { dealId: id, type: "ASSIGNED", actorUserId: user.id, data: { to: data.ownerId } } });
    }
    if (note) await tx.dealEvent.create({ data: { dealId: id, type: "NOTE", actorUserId: user.id, data: { text: note } } });
  });

  emit({ type: "deal.changed", dealId: id });
  return json({ ok: true });
});

// Owner/Admin only. ?withChat=1 also removes the customer: contact, WhatsApp chats and messages
// (cascade). Without it only the card and its timeline go; the chat stays in the Inbox.
// Permanent. If the customer messages again, a fresh card is created.
export const DELETE = route(async (req, { params }: Ctx) => {
  const user = await requireUser("OWNER", "ADMIN");
  const { id } = await params;
  const withChat = new URL(req.url).searchParams.get("withChat") === "1";

  const deal = await prisma.deal.findUnique({ where: { id }, select: { id: true, contactId: true, title: true } });
  if (!deal) throw new HttpError(404, "NOT_FOUND", "Deal not found");

  if (withChat) await prisma.contact.delete({ where: { id: deal.contactId } });
  else await prisma.deal.delete({ where: { id } });
  console.log(`[deals] ${user.email} deleted "${deal.title}"${withChat ? " with contact and chats" : ""}`);

  emit({ type: "deal.changed", dealId: id });
  return json({ ok: true });
});
