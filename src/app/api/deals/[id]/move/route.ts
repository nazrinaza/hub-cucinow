import { z } from "zod";
import { json, requireUser, route } from "@/server/http";
import { emit } from "@/server/realtime";
import { moveDeal } from "@/server/services/deals";

const Body = z.object({
  toStageId: z.string(),
  prevId: z.string().nullable().optional(), // card directly above the drop position
  nextId: z.string().nullable().optional(), // card directly below
  lostReason: z.string().max(500).nullable().optional(),
});

export const POST = route(async (req, { params }: { params: Promise<{ id: string }> }) => {
  const user = await requireUser();
  const { id } = await params;
  const b = Body.parse(await req.json());
  const deal = await moveDeal({ dealId: id, ...b, actorUserId: user.id });
  emit({ type: "deal.changed", dealId: id });
  return json({ id: deal.id, stageId: deal.stageId, rank: deal.rank });
});
