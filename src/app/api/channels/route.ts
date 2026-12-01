import crypto from "node:crypto";
import { z } from "zod";
import { prisma } from "@/server/db";
import { env } from "@/server/env";
import { json, requireUser, route } from "@/server/http";
import { waAkg } from "@/server/channels/wa-akg";
import type { ChannelRow } from "@/lib/types";

export const GET = route(async () => {
  await requireUser();
  const channels = await prisma.channel.findMany({
    orderBy: { createdAt: "asc" },
    select: { id: true, type: true, name: true, status: true, displayId: true },
  });
  return json(channels satisfies ChannelRow[]);
});

const Body = z.object({ name: z.string().min(1).max(60) });

/** Add a WhatsApp number: create a WA-AKG session + register our webhook. Then the UI polls /qr. */
export const POST = route(async (req) => {
  await requireUser("OWNER", "ADMIN");
  const { name } = Body.parse(await req.json());
  const sessionId = `cucinow-${crypto.randomBytes(4).toString("hex")}`;

  await waAkg.createSession(sessionId, name);

  // WA-AKG only calls public HTTPS URLs (anti-SSRF), so this works once deployed with a domain.
  const webhookUrl = `${env.appUrl}/api/webhooks/wa-akg`;
  let warning: string | undefined;
  if (webhookUrl.startsWith("https://")) {
    await waAkg.registerWebhook(sessionId, webhookUrl, env.waAkgWebhookSecret);
  } else {
    warning = `Webhook not registered: APP_URL must be https (got ${env.appUrl}). Incoming messages won't arrive until deployed.`;
  }

  const channel = await prisma.channel.create({
    data: { type: "WHATSAPP_UNOFFICIAL", name, externalAccountId: sessionId, settings: { warmupStartedAt: new Date().toISOString() } },
    select: { id: true, type: true, name: true, status: true, displayId: true },
  });
  return json({ channel, warning }, 201);
});
