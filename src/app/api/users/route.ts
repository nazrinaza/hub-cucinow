import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/server/db";
import { json, requireUser, route } from "@/server/http";

export const GET = route(async () => {
  await requireUser();
  const users = await prisma.user.findMany({
    where: { isActive: true },
    select: { id: true, name: true, email: true, role: true },
    orderBy: { name: "asc" },
  });
  return json(users);
});

const Body = z.object({
  name: z.string().min(1),
  email: z.email(),
  password: z.string().min(10),
  role: z.enum(["ADMIN", "AGENT"]).default("AGENT"),
});

export const POST = route(async (req) => {
  await requireUser("OWNER", "ADMIN");
  const b = Body.parse(await req.json());
  const user = await prisma.user.create({
    data: { name: b.name, email: b.email.toLowerCase(), role: b.role, passwordHash: await bcrypt.hash(b.password, 12) },
    select: { id: true, name: true, email: true, role: true },
  });
  return json(user, 201);
});
