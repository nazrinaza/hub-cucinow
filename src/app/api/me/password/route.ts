import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/server/db";
import { HttpError, json, requireUser, route } from "@/server/http";
import { Password } from "@/server/services/users";

const Body = z.object({ current: z.string().min(1), next: Password });

export const POST = route(async (req) => {
  const me = await requireUser();
  const { current, next } = Body.parse(await req.json());
  const user = await prisma.user.findUniqueOrThrow({ where: { id: me.id }, select: { passwordHash: true } });
  if (!(await bcrypt.compare(current, user.passwordHash))) {
    throw new HttpError(400, "BAD_PASSWORD", "Current password is wrong");
  }
  await prisma.user.update({ where: { id: me.id }, data: { passwordHash: await bcrypt.hash(next, 12) } });
  return json({ ok: true });
});
