"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { ChannelRow } from "@/lib/types";

const LINKS = [
  { href: "/board", label: "Board", icon: "▦" },
  { href: "/inbox", label: "Inbox", icon: "✉" },
  { href: "/settings/quick-replies", label: "Replies", icon: "⚡" },
  { href: "/settings/channels", label: "Channels", icon: "⚙" },
  { href: "/settings/team", label: "Team", icon: "👥" },
];

const DOT: Record<ChannelRow["status"], string> = {
  CONNECTED: "bg-green-500",
  PENDING: "bg-slate-400",
  DISCONNECTED: "bg-amber-500",
  LOGGED_OUT: "bg-red-500",
  ERROR: "bg-red-500",
};

export function AppNav({ user }: { user: { name: string; role: string } }) {
  const pathname = usePathname();
  const router = useRouter();
  const qc = useQueryClient();
  const { data: channels } = useQuery({ queryKey: ["channels"], queryFn: () => api<ChannelRow[]>("/api/channels") });
  const broken = channels?.filter((c) => c.status !== "CONNECTED") ?? [];

  async function logout() {
    await api("/api/auth/logout", { method: "POST" });
    qc.clear(); // don't leave the previous user's data in memory
    router.replace("/login");
  }

  return (
    <>
      {/* Desktop rail */}
      <nav className="hidden w-52 shrink-0 flex-col border-r border-cocoa/10 bg-white p-3 md:flex">
        <Link href="/board" className="mb-5 block px-1 pt-1">
          <Image src="/logo.png" alt="CuciNow by Thursina" width={700} height={287} priority className="h-auto w-40" />
          <span className="mt-1 block px-1 text-[11px] font-semibold tracking-wide text-cocoa-soft uppercase">Sales CRM</span>
        </Link>
        {LINKS.map((l) => (
          <Link
            key={l.href}
            href={l.href}
            className={`mb-1 rounded-lg px-3 py-2 text-sm ${pathname.startsWith(l.href) ? "bg-sun font-semibold text-cocoa" : "text-cocoa-soft hover:bg-cream"}`}
          >
            <span aria-hidden className="mr-2">{l.icon}</span>
            {l.label}
          </Link>
        ))}

        <div className="mt-6 px-2 text-xs font-medium uppercase text-cocoa-soft">Channels</div>
        {channels?.map((c) => (
          <Link key={c.id} href="/settings/channels" className="flex items-center gap-2 px-2 py-1 text-sm text-cocoa-soft" title={c.status}>
            <span className={`size-2 rounded-full ${DOT[c.status]}`} />
            <span className="truncate">{c.name}</span>
            {c.status !== "CONNECTED" && <span className="ml-auto text-xs text-red-600">{c.status.toLowerCase()}</span>}
          </Link>
        ))}

        <div className="mt-auto border-t border-cocoa/10 px-2 pt-3 text-sm">
          <div className="font-medium">{user.name}</div>
          <div className="text-xs text-cocoa-soft">{user.role.toLowerCase()}</div>
          <button onClick={logout} className="mt-2 text-xs text-cocoa-soft underline">Log out</button>
        </div>
      </nav>

      {/* Mobile: alert strip + bottom tabs */}
      {broken.length > 0 && (
        <Link href="/settings/channels" className="bg-red-600 px-3 py-1 text-center text-xs text-white md:hidden">
          ⚠ {broken.map((c) => c.name).join(", ")} not connected — tap to fix
        </Link>
      )}
      <nav className="fixed inset-x-0 bottom-0 z-30 flex border-t border-cocoa/10 bg-white md:hidden">
        {LINKS.map((l) => (
          <Link
            key={l.href}
            href={l.href}
            className={`flex min-h-14 flex-1 flex-col items-center justify-center border-t-2 text-xs ${pathname.startsWith(l.href) ? "border-flame font-semibold text-cocoa" : "border-transparent text-cocoa-soft"}`}
          >
            <span aria-hidden className="text-lg">{l.icon}</span>
            {l.label}
          </Link>
        ))}
      </nav>
    </>
  );
}
