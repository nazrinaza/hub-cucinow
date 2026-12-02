import { prisma } from "@/server/db";
import { HttpError, json, requireUser, route } from "@/server/http";
import { isUniqueViolation } from "@/server/services/inbound";
import { QuickReplyBody, quickReplySelect } from "@/server/services/quick-replies";

export const GET = route(async () => {
  await requireUser();
  return json(await prisma.quickReply.findMany({ select: quickReplySelect, orderBy: { shortcut: "asc" } }));
});

// Any staff member can add replies: they're shared answers, not settings.
export const POST = route(async (req) => {
  const user = await requireUser();
  const b = QuickReplyBody.parse(await req.json());
  try {
    const row = await prisma.quickReply.create({ data: { ...b, createdById: user.id }, select: quickReplySelect });
    return json(row, 201);
  } catch (err) {
    if (isUniqueViolation(err)) throw new HttpError(409, "DUPLICATE", `/${b.shortcut} already exists`);
    throw err;
  }
});
