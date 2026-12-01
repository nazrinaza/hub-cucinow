import type { Prisma } from "@prisma/client";
import { prisma } from "@/server/db";
import { json, requireUser, route, visibleTo } from "@/server/http";
import { toConversationRow, conversationRowInclude } from "@/server/services/conversations";

// ?filter=mine|unassigned|waiting|all  &q=search
export const GET = route(async (req) => {
  const user = await requireUser();
  const sp = new URL(req.url).searchParams;
  const filter = sp.get("filter") ?? "all";
  const q = sp.get("q")?.trim();

  const and: Prisma.ConversationWhereInput[] = [visibleTo(user, "assigneeId"), { status: { not: "CLOSED" } }];
  if (filter === "mine") and.push({ assigneeId: user.id });
  if (filter === "unassigned") and.push({ assigneeId: null });
  if (q) {
    and.push({
      OR: [
        { contact: { name: { contains: q, mode: "insensitive" } } },
        { contact: { phone: { contains: q } } },
        { lastMessageText: { contains: q, mode: "insensitive" } },
      ],
    });
  }

  const rows = await prisma.conversation.findMany({
    where: { AND: and },
    orderBy: { lastMessageAt: { sort: "desc", nulls: "last" } },
    take: 200,
    include: conversationRowInclude,
  });

  let result = rows.map(toConversationRow);
  if (filter === "waiting") result = result.filter((r) => r.waiting);
  return json(result);
});
