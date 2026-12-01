import { z } from "zod";
import { prisma } from "@/server/db";
import { HttpError, json, requireUser, route, visibleTo } from "@/server/http";
import { outboundQueue } from "@/server/queues";
import { emit } from "@/server/realtime";

const Body = z.object({ text: z.string().trim().min(1).max(4096) });

// Staff reply: stored as QUEUED, sent by the worker (paced), status pushed via socket.
export const POST = route(async (req, { params }: { params: Promise<{ id: string }> }) => {
  const user = await requireUser();
  const { id } = await params;
  const { text } = Body.parse(await req.json());

  const conv = await prisma.conversation.findFirst({
    where: { id, ...visibleTo(user, "assigneeId") },
    include: { channel: true, contact: true },
  });
  if (!conv) throw new HttpError(404, "NOT_FOUND", "Conversation not found");
  if (conv.channel.status !== "CONNECTED") {
    throw new HttpError(409, "CHANNEL_OFFLINE", `${conv.channel.name} is not connected — reconnect it in Settings › Channels`);
  }

  const msg = await prisma.message.create({
    data: { conversationId: id, direction: "OUT", kind: "TEXT", text, status: "QUEUED", sentByUserId: user.id },
  });
  // Replying claims an unassigned chat.
  if (!conv.assigneeId) await prisma.conversation.update({ where: { id }, data: { assigneeId: user.id } });

  await outboundQueue().add("send", { messageId: msg.id }, {
    jobId: msg.id,
    attempts: 3,
    backoff: { type: "exponential", delay: 10_000 },
    removeOnComplete: 1000,
    removeOnFail: 5000,
  });

  emit({ type: "message.created", conversationId: id });
  return json({ id: msg.id, status: msg.status }, 202);
});
