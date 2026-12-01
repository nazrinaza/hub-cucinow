import { getIronSession, type SessionOptions } from "iron-session";
import { cookies } from "next/headers";
import { prisma } from "./db";
import { env } from "./env";
import { SESSION_COOKIE } from "./constants";

export type SessionData = { userId?: string };

export function sessionOptions(): SessionOptions {
  return {
    password: env.sessionPassword,
    cookieName: SESSION_COOKIE,
    cookieOptions: {
      httpOnly: true,
      secure: env.isProd,
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 14, // 14 days
    },
  };
}

export async function getSession() {
  return getIronSession<SessionData>(await cookies(), sessionOptions());
}

export type CurrentUser = { id: string; name: string; email: string; role: "OWNER" | "ADMIN" | "AGENT" };

export async function getCurrentUser(): Promise<CurrentUser | null> {
  const session = await getSession();
  if (!session.userId) return null;
  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { id: true, name: true, email: true, role: true, isActive: true },
  });
  if (!user?.isActive) return null;
  return { id: user.id, name: user.name, email: user.email, role: user.role };
}
