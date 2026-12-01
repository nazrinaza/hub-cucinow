import { prisma } from "@/server/db";
import { HttpError, json, requireUser, route } from "@/server/http";
import { emit } from "@/server/realtime";
import { waAkg } from "@/server/channels/wa-akg";

export const POST = route(async (_req, { params }: { params: Promise<{ id: string }> }) => {
  await requireUser("OWNER", "ADMIN");
  const { id } = await params;
  const channel = await prisma.channel.findUnique({ where: { id } });
  if (!channel?.externalAccountId) throw new HttpError(404, "NOT_FOUND", "Channel not found");
  await waAkg.sessionAction(channel.externalAccountId, "logout");
  await prisma.channel.update({ where: { id }, data: { status: "LOGGED_OUT" } });
  emit({ type: "channel.status", channelId: id, status: "LOGGED_OUT" });
  return json({ ok: true });
});
