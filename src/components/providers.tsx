"use client";

import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { io } from "socket.io-client";
import { usePathname, useRouter } from "next/navigation";
import { api } from "@/lib/api";
import {
  bumpTabTitle, decideAlert, playChime, resetTabTitle, showNotification, soundEnabled, unlockAudio,
  type InboundEvent, type Me,
} from "@/lib/alerts";

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { staleTime: 15_000, refetchOnWindowFocus: true, retry: 1 } } }),
  );
  return (
    <QueryClientProvider client={client}>
      <Realtime />
      {children}
    </QueryClientProvider>
  );
}

/** One socket per tab. Server events just tell React Query which data is stale. */
function Realtime() {
  const qc = useQueryClient();
  const pathname = usePathname();
  const router = useRouter();
  const enabled = pathname !== "/login";
  const { data: me } = useQuery({ queryKey: ["me"], queryFn: () => api<Me>("/api/me"), enabled });
  // The socket handler is created once; read the latest user through a ref instead of reconnecting.
  const meRef = useRef(me);
  useEffect(() => {
    meRef.current = me;
  }, [me]);

  useEffect(() => {
    const unlock = () => unlockAudio();
    const onVisible = () => document.visibilityState === "visible" && resetTabTitle();
    document.addEventListener("pointerdown", unlock);
    document.addEventListener("keydown", unlock);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("pointerdown", unlock);
      document.removeEventListener("keydown", unlock);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const socket = io({ path: "/socket.io", withCredentials: true });
    const conv = (e: { conversationId: string }) => {
      qc.invalidateQueries({ queryKey: ["conversation", e.conversationId] });
      qc.invalidateQueries({ queryKey: ["conversations"] });
      qc.invalidateQueries({ queryKey: ["board"] }); // "waiting" badge on cards
    };
    socket.on("message.created", (e: InboundEvent) => {
      conv(e);
      const tabVisible = document.visibilityState === "visible";
      const viewingId = location.pathname === "/inbox" ? new URLSearchParams(location.search).get("c") : null;
      const { sound, notify } = decideAlert(e, { me: meRef.current, viewingId, tabVisible });
      if (sound && soundEnabled()) playChime();
      if (notify && e.inbound) {
        showNotification(e.inbound.from, e.inbound.preview, () => router.push(`/inbox?c=${e.conversationId}`));
      }
      if (e.inbound && !tabVisible) bumpTabTitle();
    });
    socket.on("message.status", conv);
    socket.on("conversation.updated", conv);
    socket.on("deal.changed", (e: { dealId: string }) => {
      qc.invalidateQueries({ queryKey: ["board"] });
      qc.invalidateQueries({ queryKey: ["deal", e.dealId] });
    });
    socket.on("channel.status", () => qc.invalidateQueries({ queryKey: ["channels"] }));
    socket.on("connect", () => qc.invalidateQueries()); // resync after reconnect
    return () => {
      socket.disconnect();
    };
  }, [qc, enabled, router]);

  return null;
}
