import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/server/db";
import { HttpError, json, requireUser, route } from "@/server/http";
import { isUniqueViolation } from "@/server/services/inbound";
import { assertCanGrant, Password, userSelect } from "@/server/services/users";

// Default: active staff for the "Assign to" pickers.
// ?all=1 (owner/admin): everyone incl. deactivated, for the Team page.
export const GET = route(async (req) => {
  const user = await requireUser();
  const all = new URL(req.url).searchParams.get("all") === "1";
  if (all && user.role === "AGENT") throw new HttpError(403, "FORBIDDEN", "Not allowed");
  const users = await prisma.user.findMany({
    where: all ? {} : { isActive: true },
    select: all ? userSelect : { id: true, name: true, email: true, role: true },
    orderBy: all ? [{ isActive: "desc" }, { name: "asc" }] : { name: "asc" },
  });
  return json(users);
});

const Body = z.object({
  name: z.string().trim().min(1).max(80),
  email: z.email(),
  password: Password,
  role: z.enum(["ADMIN", "AGENT"]).default("AGENT"),
});

export const POST = route(async (req) => {
  const actor = await requireUser("OWNER", "ADMIN");
  const b = Body.parse(await req.json());
  assertCanGrant(actor, b.role);
  try {
    const user = await prisma.user.create({
      data: { name: b.name, email: b.email.toLowerCase(), role: b.role, passwordHash: await bcrypt.hash(b.password, 12) },
      select: userSelect,
    });
    return json(user, 201);
  } catch (err) {
    if (isUniqueViolation(err)) throw new HttpError(409, "DUPLICATE", `${b.email} already has an account`);
    throw err;
  }
});
