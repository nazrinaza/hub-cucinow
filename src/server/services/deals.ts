import type { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { HttpError } from "../http";
import { rankBetween } from "../rank";
import { pickAssignee } from "./assign";

type Tx = Prisma.TransactionClient;

export async function defaultPipeline(tx: Tx = prisma) {
  const p = await tx.pipeline.findFirst({
    where: { isDefault: true },
    include: { stages: { orderBy: { position: "asc" } } },
  });
  if (!p) throw new HttpError(500, "NO_PIPELINE", "Run `npm run db:seed` to create the default pipeline");
  return p;
}

async function lastRankIn(tx: Tx, stageId: string) {
  const last = await tx.deal.findFirst({ where: { stageId }, orderBy: { rank: "desc" }, select: { rank: true } });
  return last?.rank ?? null;
}

/**
 * New lead card in the first OPEN stage, unless this contact already has a live deal
 * (an OPEN stage, or WON but not yet done). Returns the deal id either way.
 */
export async function ensureLeadDeal(
  tx: Tx,
  input: { contactId: string; title: string; source: string; preferredOwnerId?: string | null; extra?: Partial<Prisma.DealUncheckedCreateInput> },
): Promise<{ dealId: string; created: boolean; ownerId: string | null }> {
  const live = await tx.deal.findFirst({
    where: { contactId: input.contactId, stage: { kind: { in: ["OPEN", "WON"] } } },
    select: { id: true, ownerId: true },
    orderBy: { createdAt: "desc" },
  });
  if (live) return { dealId: live.id, created: false, ownerId: live.ownerId };

  const pipeline = await defaultPipeline(tx);
  const first = pipeline.stages.find((s) => s.kind === "OPEN");
  if (!first) throw new Error("Pipeline has no OPEN stage");

  const ownerId = input.preferredOwnerId ?? (await pickAssignee(tx));
  if (ownerId) await tx.user.update({ where: { id: ownerId }, data: { lastAssignedAt: new Date() } });

  const deal = await tx.deal.create({
    data: {
      pipelineId: pipeline.id,
      stageId: first.id,
      contactId: input.contactId,
      ownerId,
      title: input.title,
      source: input.source,
      rank: rankBetween(await lastRankIn(tx, first.id), null, null),
      ...input.extra,
      events: { create: { type: "CREATED", toStageId: first.id, data: { source: input.source } } },
    },
  });
  return { dealId: deal.id, created: true, ownerId };
}

/** Drag-and-drop move. `prevId`/`nextId` are the cards directly above/below the drop spot. */
export async function moveDeal(input: {
  dealId: string; toStageId: string; prevId?: string | null; nextId?: string | null;
  lostReason?: string | null; actorUserId: string;
}) {
  return prisma.$transaction(async (tx) => {
    const deal = await tx.deal.findUnique({ where: { id: input.dealId } });
    if (!deal) throw new HttpError(404, "NOT_FOUND", "Deal not found");
    const stage = await tx.stage.findUnique({ where: { id: input.toStageId } });
    if (!stage || stage.pipelineId !== deal.pipelineId) throw new HttpError(400, "BAD_STAGE", "Stage not in this pipeline");
    if (stage.kind === "LOST" && !input.lostReason && !deal.lostReason) {
      throw new HttpError(400, "LOST_REASON_REQUIRED", "Please give a reason for losing this deal");
    }

    const neighbour = async (id?: string | null) =>
      id ? (await tx.deal.findFirst({ where: { id, stageId: stage.id }, select: { rank: true } }))?.rank ?? null : null;
    const rank = rankBetween(await neighbour(input.prevId), await neighbour(input.nextId), await lastRankIn(tx, stage.id));

    const stageChanged = deal.stageId !== stage.id;
    const closed = stage.kind === "WON" || stage.kind === "LOST";
    const updated = await tx.deal.update({
      where: { id: deal.id },
      data: {
        stageId: stage.id,
        rank,
        manualMovedAt: new Date(),
        ...(stageChanged && {
          stageEnteredAt: new Date(),
          closedAt: closed ? new Date() : stage.kind === "DONE" ? deal.closedAt : null,
          lostReason: stage.kind === "LOST" ? input.lostReason ?? deal.lostReason : null,
        }),
      },
    });
    if (stageChanged) {
      await tx.dealEvent.create({
        data: { dealId: deal.id, type: "STAGE_CHANGED", fromStageId: deal.stageId, toStageId: stage.id, actorUserId: input.actorUserId },
      });
    }
    return updated;
  });
}
