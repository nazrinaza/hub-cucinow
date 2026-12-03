"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { format } from "date-fns";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { contactLabel, formatPhone } from "@/lib/phone";
import { sourceInfo } from "@/lib/sources";

type DealDetail = {
  id: string;
  title: string;
  valueRm: string | null;
  quoteAmountRm: string | null;
  spaceType: string | null;
  cleanTypes: string[];
  siteAddress: string | null;
  siteVisitAt: string | null;
  ownerId: string | null;
  source: string;
  stage: { name: string };
  contact: { id: string; name: string | null; phone: string | null; email: string | null; company: string | null };
  events: { id: string; type: string; createdAt: string; data: { text?: string } | null; actor: { name: string } | null }[];
};

const SPACE_TYPES = ["Office", "Grand hall", "Hotel / ballroom", "Event place", "Factory / warehouse", "University", "Other"];

// <input type="datetime-local"> wants local "YYYY-MM-DDTHH:mm".
const toLocalInput = (iso: string | null) => (iso ? format(new Date(iso), "yyyy-MM-dd'T'HH:mm") : "");

export function DealDrawer({ dealId, conversationId, onClose }: { dealId: string; conversationId: string | null; onClose: () => void }) {
  const qc = useQueryClient();
  const router = useRouter();
  const { data: deal } = useQuery({ queryKey: ["deal", dealId], queryFn: () => api<DealDetail>(`/api/deals/${dealId}`) });
  const { data: users } = useQuery({ queryKey: ["users"], queryFn: () => api<{ id: string; name: string }[]>("/api/users") });
  const { data: me } = useQuery({ queryKey: ["me"], queryFn: () => api<{ role: string }>("/api/me") });
  const canDelete = me?.role === "OWNER" || me?.role === "ADMIN";
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [withChat, setWithChat] = useState(false);
  const remove = useMutation({
    mutationFn: () => api(`/api/deals/${dealId}${withChat ? "?withChat=1" : ""}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["board"] });
      qc.invalidateQueries({ queryKey: ["conversations"] });
      onClose();
    },
  });

  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) => api(`/api/deals/${dealId}`, { method: "PATCH", json: body }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["deal", dealId] });
      qc.invalidateQueries({ queryKey: ["board"] });
    },
  });

  // No chat yet (e.g. a website lead): open one on our WhatsApp line, then jump to it.
  const startChat = useMutation({
    mutationFn: (contactId: string) => api<{ conversationId: string }>(`/api/contacts/${contactId}/chat`, { method: "POST" }),
    onSuccess: ({ conversationId: id }) => {
      qc.invalidateQueries({ queryKey: ["board"] });
      router.push(`/inbox?c=${id}`);
    },
  });

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const num = (k: string) => (f.get(k) ? Number(f.get(k)) : null);
    const visit = String(f.get("siteVisitAt") ?? "");
    save.mutate({
      title: f.get("title"),
      valueRm: num("valueRm"),
      quoteAmountRm: num("quoteAmountRm"),
      spaceType: f.get("spaceType") || null,
      siteAddress: f.get("siteAddress") || null,
      siteVisitAt: visit ? new Date(visit).toISOString() : null,
      ownerId: f.get("ownerId") || null,
      note: String(f.get("note") ?? "").trim() || undefined,
    });
    (e.currentTarget.elements.namedItem("note") as HTMLTextAreaElement).value = "";
  }

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/30" onClick={onClose}>
      <aside
        className="flex h-full w-full max-w-md flex-col overflow-y-auto bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
        aria-label="Deal details"
      >
        <header className="sticky top-0 flex items-center gap-2 border-b border-cocoa/10 bg-white px-4 py-3">
          <div className="min-w-0">
            <div className="truncate font-semibold">{deal?.title ?? "Loading…"}</div>
            {deal && <div className="text-xs text-cocoa-soft">{deal.stage.name} · from {sourceInfo(deal.source).name}</div>}
          </div>
          <button onClick={onClose} className="btn ml-auto" aria-label="Close">✕</button>
        </header>

        {deal && (
          <div className="space-y-5 p-4">
            <section className="rounded-xl bg-cream p-3 text-sm">
              <div className="font-medium">{contactLabel(deal.contact)}</div>
              {deal.contact.company && <div className="text-cocoa-soft">{deal.contact.company}</div>}
              {deal.contact.phone && (
                <a className="text-cocoa underline" href={`tel:+${deal.contact.phone}`}>{formatPhone(deal.contact.phone)}</a>
              )}
              {conversationId ? (
                <Link href={`/inbox?c=${conversationId}`} className="btn-primary mt-2 w-full">💬 Open chat</Link>
              ) : (
                deal.contact.phone && (
                  <button
                    type="button"
                    className="btn-primary mt-2 w-full"
                    disabled={startChat.isPending}
                    onClick={() => startChat.mutate(deal.contact.id)}
                  >
                    {startChat.isPending ? "Opening…" : "💬 Start WhatsApp chat"}
                  </button>
                )
              )}
              {startChat.error && <p className="mt-1 text-xs text-red-600">{(startChat.error as Error).message}</p>}
              {!conversationId && !deal.contact.phone && (
                <p className="mt-1 text-xs text-cocoa-soft">No phone number — add one to start a WhatsApp chat.</p>
              )}
            </section>

            <form key={deal.id + deal.title} onSubmit={onSubmit} className="space-y-3 text-sm">
              <label className="block">Title<input name="title" defaultValue={deal.title} className="input mt-1" required /></label>
              <div className="grid grid-cols-2 gap-2">
                <label className="block">Estimate (RM)<input name="valueRm" defaultValue={deal.valueRm ?? ""} className="input mt-1" inputMode="decimal" /></label>
                <label className="block">Quotation (RM)<input name="quoteAmountRm" defaultValue={deal.quoteAmountRm ?? ""} className="input mt-1" inputMode="decimal" /></label>
              </div>
              <label className="block">
                Space type
                <select name="spaceType" defaultValue={deal.spaceType ?? ""} className="input mt-1">
                  <option value="">—</option>
                  {SPACE_TYPES.map((t) => <option key={t}>{t}</option>)}
                </select>
              </label>
              <label className="block">Site address<input name="siteAddress" defaultValue={deal.siteAddress ?? ""} className="input mt-1" /></label>
              <label className="block">Site visit<input type="datetime-local" name="siteVisitAt" defaultValue={toLocalInput(deal.siteVisitAt)} className="input mt-1" /></label>
              <label className="block">
                Owner
                <select name="ownerId" defaultValue={deal.ownerId ?? ""} className="input mt-1">
                  <option value="">Unassigned</option>
                  {users?.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                </select>
              </label>
              <label className="block">Add note<textarea name="note" rows={2} className="input mt-1" placeholder="e.g. Client wants weekend cleaning" /></label>
              {save.error && <p className="text-red-600">{(save.error as Error).message}</p>}
              <button className="btn-primary w-full" disabled={save.isPending}>{save.isPending ? "Saving…" : "Save"}</button>
            </form>

            <section>
              <h3 className="mb-2 text-sm font-semibold">Timeline</h3>
              <ol className="space-y-2 text-xs text-cocoa-soft">
                {deal.events.map((ev) => (
                  <li key={ev.id} className="border-l-2 border-cocoa/10 pl-2">
                    <span className="text-cocoa-soft">{format(new Date(ev.createdAt), "d MMM HH:mm")}</span>{" "}
                    {ev.actor?.name ?? "System"} · {ev.type.replace("_", " ").toLowerCase()}
                    {ev.data?.text && <div className="text-cocoa">{ev.data.text}</div>}
                  </li>
                ))}
              </ol>
            </section>

            {canDelete && (
              <section className="border-t border-cocoa/10 pt-4">
                {!confirmDelete ? (
                  <button type="button" className="text-sm text-red-600 underline" onClick={() => setConfirmDelete(true)}>
                    🗑 Delete card
                  </button>
                ) : (
                  <div className="space-y-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                    <p className="font-medium">Delete “{deal.title}” permanently? This can&apos;t be undone.</p>
                    <label className="flex items-start gap-2">
                      <input type="checkbox" checked={withChat} onChange={(e) => setWithChat(e.target.checked)} className="mt-0.5" />
                      <span>Also delete this customer&apos;s WhatsApp chat and contact details (for spam or tests).</span>
                    </label>
                    {remove.error && <p className="text-red-600">{(remove.error as Error).message}</p>}
                    <div className="flex gap-2">
                      <button
                        type="button"
                        className="inline-flex min-h-9 items-center rounded-lg bg-red-600 px-3 font-semibold text-white disabled:opacity-50"
                        disabled={remove.isPending}
                        onClick={() => remove.mutate()}
                      >
                        {remove.isPending ? "Deleting…" : "Delete permanently"}
                      </button>
                      <button type="button" className="btn" onClick={() => { setConfirmDelete(false); setWithChat(false); }}>Cancel</button>
                    </div>
                  </div>
                )}
              </section>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}
