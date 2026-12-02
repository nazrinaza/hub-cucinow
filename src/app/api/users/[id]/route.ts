import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/server/db";
import { HttpError, json, requireUser, route } from "@/server/http";
import { assertCanGrant, assertCanManage, Password, userSelect } from "@/server/services/users";

const Body = z
  .object({
    name: z.string().trim().min(1).max(80),
    role: z.enum(["ADMIN", "AGENT"]),
    isActive: z.boolean(),
    password: Password, // reset to a new temporary password
  })
  .partial();

export const PATCH = route(async (req, { params }: { params: Promise<{ id: string }> }) => {
  const actor = await requireUser("OWNER", "ADMIN");
  const { id } = await params;
  const b = Body.parse(await req.json());

  const target = await prisma.user.findUnique({ where: { id }, select: { id: true, role: true } });
  if (!target) throw new HttpError(404, "NOT_FOUND", "User not found");
  assertCanManage(actor, target);
  if (b.role) assertCanGrant(actor, b.role);

  const user = await prisma.$transaction(async (tx) => {
    const u = await tx.user.update({
      where: { id },
      data: {
        name: b.name,
        role: b.role,
        isActive: b.isActive,
        ...(b.password && { passwordHash: await bcrypt.hash(b.password, 12) }),
      },
      select: userSelect,
    });
    // Someone who leaves shouldn't sit on open chats: hand them back to the unassigned pool.
    if (b.isActive === false) {
      await tx.conversation.updateMany({ where: { assigneeId: id, status: { not: "CLOSED" } }, data: { assigneeId: null } });
    }
    return u;
  });

  return json(user);
});
