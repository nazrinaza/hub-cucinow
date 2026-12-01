"use client";

import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { io } from "socket.io-client";
import { usePathname } from "next/navigation";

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
  const enabled = pathname !== "/login";

  useEffect(() => {
    if (!enabled) return;
    const socket = io({ path: "/socket.io", withCredentials: true });
    const conv = (e: { conversationId: string }) => {
      qc.invalidateQueries({ queryKey: ["conversation", e.conversationId] });
      qc.invalidateQueries({ queryKey: ["conversations"] });
      qc.invalidateQueries({ queryKey: ["board"] }); // "waiting" badge on cards
    };
    socket.on("message.created", conv);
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
  }, [qc, enabled]);

  return null;
}
