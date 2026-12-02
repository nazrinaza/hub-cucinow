import { prisma } from "@/server/db";
import { HttpError, json, requireUser, route } from "@/server/http";
import { isUniqueViolation } from "@/server/services/inbound";
import { QuickReplyBody, quickReplySelect } from "@/server/services/quick-replies";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = route(async (req, { params }: Ctx) => {
  await requireUser();
  const { id } = await params;
  const b = QuickReplyBody.parse(await req.json());
  if (!(await prisma.quickReply.findUnique({ where: { id }, select: { id: true } }))) {
    throw new HttpError(404, "NOT_FOUND", "Quick reply not found");
  }
  try {
    return json(await prisma.quickReply.update({ where: { id }, data: b, select: quickReplySelect }));
  } catch (err) {
    if (isUniqueViolation(err)) throw new HttpError(409, "DUPLICATE", `/${b.shortcut} already exists`);
    throw err;
  }
});

export const DELETE = route(async (_req, { params }: Ctx) => {
  await requireUser("OWNER", "ADMIN");
  const { id } = await params;
  await prisma.quickReply.deleteMany({ where: { id } });
  return json({ ok: true });
});
