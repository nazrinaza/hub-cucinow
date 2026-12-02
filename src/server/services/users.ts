import { z } from "zod";
import { HttpError } from "../errors";
import type { CurrentUser } from "../session";

type Role = CurrentUser["role"];

export const PASSWORD_MIN = 10;
export const Password = z.string().min(PASSWORD_MIN, `Password must be at least ${PASSWORD_MIN} characters`).max(200);

export const userSelect = { id: true, name: true, email: true, role: true, isActive: true, createdAt: true } as const;

/**
 * Who may manage whom:
 *   OWNER → anyone except themselves (their own role and access can't be changed, so the hub never loses its owner)
 *   ADMIN → AGENTs only
 *   AGENT → nobody
 */
export function assertCanManage(actor: CurrentUser, target: { id: string; role: Role }) {
  if (actor.id === target.id) throw new HttpError(403, "SELF", "Use “My account” to change your own details");
  if (actor.role === "OWNER") return;
  if (actor.role === "ADMIN" && target.role === "AGENT") return;
  throw new HttpError(403, "FORBIDDEN", "You can't change this person's account");
}

/** OWNER can hand out ADMIN or AGENT; ADMIN only AGENT. Nobody can create another OWNER. */
export function assertCanGrant(actor: CurrentUser, role: Role) {
  if (role === "OWNER") throw new HttpError(403, "FORBIDDEN", "There is only one owner");
  if (role === "ADMIN" && actor.role !== "OWNER") throw new HttpError(403, "FORBIDDEN", "Only the owner can add admins");
}
