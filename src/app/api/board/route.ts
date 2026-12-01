import { prisma } from "@/server/db";
import { json, requireUser, route, visibleTo } from "@/server/http";
import { defaultPipeline } from "@/server/services/deals";
import type { Board, BoardStage } from "@/lib/types";

const CLOSED_WINDOW_DAYS = 30; // WON/LOST/DONE columns only show recent cards

export const GET = route(async (req) => {
  const user = await requireUser();
  const q = new URL(req.url).searchParams.get("q")?.trim();
  const pipeline = await defaultPipeline();
  const since = new Date(Date.now() - CLOSED_WINDOW_DAYS * 864e5);

  const deals = await prisma.deal.findMany({
    where: {
      pipelineId: pipeline.id,
      // Each condition is its own AND item so their OR clauses don't overwrite each other.
      AND: [
        visibleTo(user, "ownerId"),
        { OR: [{ stage: { kind: "OPEN" } }, { updatedAt: { gte: since } }] },
        q
          ? {
              OR: [
                { title: { contains: q, mode: "insensitive" } },
                { contact: { name: { contains: q, mode: "insensitive" } } },
                { contact: { phone: { contains: q } } },
              ],
            }
          : {},
      ],
    },
    orderBy: { rank: "asc" },
    take: 1000,
    include: {
      owner: { select: { id: true, name: true } },
      contact: {
        select: {
          id: true, name: true, phone: true, company: true,
          conversations: {
            orderBy: { lastMessageAt: "desc" }, take: 1,
            select: { id: true, lastInboundAt: true, lastOutboundAt: true },
          },
        },
      },
    },
  });

  const stages: BoardStage[] = pipeline.stages.map((s) => ({
    id: s.id, name: s.name, color: s.color, kind: s.kind, slaHours: s.slaHours, totalRm: 0, deals: [],
  }));
  const byId = new Map(stages.map((s) => [s.id, s]));

  for (const d of deals) {
    const stage = byId.get(d.stageId);
    if (!stage) continue;
    const conv = d.contact.conversations[0];
    const waiting = conv?.lastInboundAt && (!conv.lastOutboundAt || conv.lastOutboundAt < conv.lastInboundAt);
    const value = Number(d.quoteAmountRm ?? d.valueRm ?? 0);
    stage.totalRm += value;
    stage.deals.push({
      id: d.id, stageId: d.stageId, rank: d.rank, title: d.title,
      valueRm: d.valueRm === null ? null : Number(d.valueRm),
      quoteAmountRm: d.quoteAmountRm === null ? null : Number(d.quoteAmountRm),
      source: d.source, spaceType: d.spaceType, cleanTypes: d.cleanTypes,
      siteVisitAt: d.siteVisitAt?.toISOString() ?? null,
      stageEnteredAt: d.stageEnteredAt.toISOString(),
      owner: d.owner,
      contact: { id: d.contact.id, name: d.contact.name, phone: d.contact.phone, company: d.contact.company },
      conversationId: conv?.id ?? null,
      waitingSince: waiting ? conv!.lastInboundAt!.toISOString() : null,
    });
  }

  return json({ pipelineId: pipeline.id, stages } satisfies Board);
});
