import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { getCurrentUser, type CurrentUser } from "./session";

export class HttpError extends Error {
  constructor(public status: number, public code: string, message?: string) {
    super(message ?? code);
  }
}

export function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status });
}

/** Wrap a route handler: consistent `{ error: { code, message } }` responses. */
export function route<C>(fn: (req: Request, ctx: C) => Promise<Response>) {
  return async (req: Request, ctx: C): Promise<Response> => {
    try {
      return await fn(req, ctx);
    } catch (err) {
      if (err instanceof HttpError) {
        return json({ error: { code: err.code, message: err.message } }, err.status);
      }
      if (err instanceof ZodError) {
        return json({ error: { code: "VALIDATION", message: "Invalid input", details: err.issues } }, 400);
      }
      console.error("[api]", req.method, req.url, err);
      return json({ error: { code: "INTERNAL", message: "Something went wrong" } }, 500);
    }
  };
}

export async function requireUser(...roles: CurrentUser["role"][]): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw new HttpError(401, "UNAUTHORIZED", "Please log in");
  if (roles.length && !roles.includes(user.role)) throw new HttpError(403, "FORBIDDEN", "Not allowed");
  return user;
}

/** AGENTs only see their own + unassigned work; OWNER/ADMIN see everything. */
export function visibleTo(user: CurrentUser, field: "assigneeId" | "ownerId") {
  if (user.role !== "AGENT") return {};
  return { OR: [{ [field]: user.id }, { [field]: null }] };
}
