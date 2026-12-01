import { prisma } from "@/server/db";
import { HttpError, json, requireUser, route } from "@/server/http";
import { emit } from "@/server/realtime";
import { waAkg } from "@/server/channels/wa-akg";

// Polled by the "Link device" dialog every few seconds until connected.
export const GET = route(async (_req, { params }: { params: Promise<{ id: string }> }) => {
  await requireUser("OWNER", "ADMIN");
  const { id } = await params;
  const channel = await prisma.channel.findUnique({ where: { id } });
  if (!channel?.externalAccountId) throw new HttpError(404, "NOT_FOUND", "Channel not found");

  const qr = await waAkg.qr(channel.externalAccountId);
  if (qr && "connected" in qr) {
    if (channel.status !== "CONNECTED") {
      await prisma.channel.update({ where: { id }, data: { status: "CONNECTED" } });
      emit({ type: "channel.status", channelId: id, status: "CONNECTED" });
    }
    return json({ connected: true });
  }
  if (!qr) {
    // Session may be stopped (e.g. after logout) — nudge it to start and produce a new QR.
    await waAkg.sessionAction(channel.externalAccountId, "start").catch(() => {});
  }
  return json({ connected: false, image: qr?.image ?? null });
});
