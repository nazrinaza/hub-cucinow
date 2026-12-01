"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { ChannelRow } from "@/lib/types";

const STATUS: Record<ChannelRow["status"], { label: string; cls: string }> = {
  CONNECTED: { label: "Connected", cls: "bg-green-100 text-green-800" },
  PENDING: { label: "Waiting for QR scan", cls: "bg-slate-100 text-slate-700" },
  DISCONNECTED: { label: "Disconnected", cls: "bg-amber-100 text-amber-800" },
  LOGGED_OUT: { label: "Logged out — re-scan", cls: "bg-red-100 text-red-700" },
  ERROR: { label: "Gateway unreachable", cls: "bg-red-100 text-red-700" },
};

export function ChannelsView() {
  const qc = useQueryClient();
  const { data: channels } = useQuery({ queryKey: ["channels"], queryFn: () => api<ChannelRow[]>("/api/channels") });
  const [linking, setLinking] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);

  const add = useMutation({
    mutationFn: (name: string) => api<{ channel: ChannelRow; warning?: string }>("/api/channels", { method: "POST", json: { name } }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["channels"] });
      setWarning(r.warning ?? null);
      setLinking(r.channel.id);
    },
  });
  const logout = useMutation({
    mutationFn: (id: string) => api(`/api/channels/${id}/logout`, { method: "POST" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["channels"] }),
  });

  return (
    <div className="h-full overflow-y-auto p-4 md:p-6">
      <h1 className="mb-1 text-lg font-semibold">Channels</h1>
      <p className="mb-4 text-sm text-slate-500">Connect the numbers and accounts your customers message.</p>

      <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
        ⚠ <b>Unofficial WhatsApp connection.</b> WhatsApp may restrict numbers that send bulk or cold messages.
        Use it for replying to customers. The app already spaces messages ≥5 seconds apart.
      </div>
      {warning && <div className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{warning}</div>}

      <ul className="mb-6 space-y-2">
        {channels?.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3">
            <span className="grid size-10 place-items-center rounded-full bg-green-100 text-xs font-semibold text-green-800">WA</span>
            <div>
              <div className="font-medium">{c.name}</div>
              <span className={`rounded px-1.5 py-0.5 text-xs ${STATUS[c.status].cls}`}>{STATUS[c.status].label}</span>
            </div>
            <div className="ml-auto flex gap-2">
              {c.status !== "CONNECTED" && <button className="btn-primary" onClick={() => setLinking(c.id)}>Link device</button>}
              {c.status === "CONNECTED" && (
                <button className="btn" onClick={() => confirm(`Log out ${c.name}? You'll need to scan the QR again.`) && logout.mutate(c.id)}>
                  Log out
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>

      <form
        className="flex max-w-md gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const name = String(new FormData(e.currentTarget).get("name") ?? "").trim();
          if (name) add.mutate(name);
        }}
      >
        <input name="name" placeholder="e.g. Main line 011-1242 8593" className="input" required />
        <button className="btn-primary shrink-0" disabled={add.isPending}>+ Add WhatsApp</button>
      </form>
      {add.error && <p className="mt-2 text-sm text-red-600">{(add.error as Error).message}</p>}
      <p className="mt-6 text-xs text-slate-400">Instagram, Threads and TikTok are coming in Phase 2–3 (see docs).</p>

      {linking && <QrDialog channelId={linking} onClose={() => setLinking(null)} />}
    </div>
  );
}

function QrDialog({ channelId, onClose }: { channelId: string; onClose: () => void }) {
  const qc = useQueryClient();
  const { data } = useQuery({
    queryKey: ["qr", channelId],
    queryFn: () => api<{ connected: boolean; image: string | null }>(`/api/channels/${channelId}/qr`),
    refetchInterval: (q) => (q.state.data?.connected ? false : 4000), // QR rotates ~every 20s
  });
  const connected = !!data?.connected;
  useEffect(() => {
    if (connected) qc.invalidateQueries({ queryKey: ["channels"] });
  }, [connected, qc]);

  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-black/40 p-4" onClick={onClose}>
      <div className="w-full max-w-sm rounded-2xl bg-white p-5 text-center shadow-xl" onClick={(e) => e.stopPropagation()}>
        {data?.connected ? (
          <>
            <div className="text-4xl">✅</div>
            <h2 className="mt-2 font-semibold">WhatsApp connected</h2>
            <button className="btn-primary mt-4 w-full" onClick={onClose}>Done</button>
          </>
        ) : (
          <>
            <h2 className="font-semibold">Scan with WhatsApp</h2>
            <ol className="mt-2 text-left text-sm text-slate-600">
              <li>1. Open WhatsApp on the business phone</li>
              <li>2. Tap ⋮ / Settings › <b>Linked devices</b></li>
              <li>3. Tap <b>Link a device</b> and scan this code</li>
            </ol>
            <div className="mt-4 grid aspect-square place-items-center rounded-xl bg-slate-50">
              {data?.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={data.image} alt="WhatsApp QR code" className="w-full" />
              ) : (
                <span className="text-sm text-slate-400">Generating QR…</span>
              )}
            </div>
            <button className="btn mt-4 w-full" onClick={onClose}>Close</button>
          </>
        )}
      </div>
    </div>
  );
}
