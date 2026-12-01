import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/server/db";
import { HttpError, json, route } from "@/server/http";
import { getSession } from "@/server/session";

const Body = z.object({ email: z.email(), password: z.string().min(1) });

export const POST = route(async (req) => {
  const { email, password } = Body.parse(await req.json());
  const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
  // Same error + always run bcrypt, so attackers can't tell which emails exist.
  const ok = await bcrypt.compare(password, user?.passwordHash ?? "$2b$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvali");
  if (!user || !ok || !user.isActive) throw new HttpError(401, "BAD_LOGIN", "Wrong email or password");

  const session = await getSession();
  session.userId = user.id;
  await session.save();
  return json({ ok: true });
});
