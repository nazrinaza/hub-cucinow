import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/server/constants";

// Optimistic check only (cookie present?). Real auth happens in pages/route handlers.
export function proxy(req: NextRequest) {
  if (!req.cookies.has(SESSION_COOKIE)) {
    return NextResponse.redirect(new URL("/login", req.url));
  }
  return NextResponse.next();
}

export const config = {
  // Pages only — API routes return 401 themselves; webhooks must stay public.
  matcher: ["/((?!login|api|_next|favicon.ico|.*\\..*).*)"],
};
