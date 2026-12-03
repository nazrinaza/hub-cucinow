"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { QuickReply } from "@/lib/types";

type Draft = { id?: string; shortcut: string; title: string; body: string };
// Replies the hub sends by itself (see server/services/form-confirmation.ts).
const AUTO: Record<string, string> = {
  borang: "Sent automatically to website form leads",
  webchat: "Sent automatically to website WhatsApp popup leads · {message} = their question",
};

const EMPTY: Draft = { shortcut: "", title: "", body: "" };

export function QuickRepliesView() {
  const qc = useQueryClient();
  const { data: rows } = useQuery({ queryKey: ["quick-replies"], queryFn: () => api<QuickReply[]>("/api/quick-replies") });
  const { data: me } = useQuery({ queryKey: ["me"], queryFn: () => api<{ role: string }>("/api/me") });
  const [draft, setDraft] = useState<Draft | null>(null);

  const save = useMutation({
    mutationFn: ({ id, ...b }: Draft) =>
      api(id ? `/api/quick-replies/${id}` : "/api/quick-replies", { method: id ? "PATCH" : "POST", json: b }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["quick-replies"] });
      setDraft(null);
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/api/quick-replies/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["quick-replies"] }),
  });
  const canDelete = me?.role === "OWNER" || me?.role === "ADMIN";

  return (
    <div className="h-full overflow-y-auto p-4 md:p-6">
      <div className="mb-4 flex flex-wrap items-end gap-2">
        <div>
          <h1 className="mb-1 text-lg font-semibold">Quick replies</h1>
          <p className="text-sm text-cocoa-soft">
            In a chat, type <kbd className="rounded bg-cream-dark px-1">/</kbd> and the shortcut to insert a saved answer.
            Use <code className="rounded bg-cream-dark px-1">{"{name}"}</code> for the customer&apos;s full name and{" "}
            <code className="rounded bg-cream-dark px-1">{"{agent}"}</code> for yours and{" "}
            <code className="rounded bg-cream-dark px-1">{"{message}"}</code> for the customer&apos;s latest question.
          </p>
        </div>
        {!draft && <button className="btn-primary ml-auto" onClick={() => setDraft(EMPTY)}>+ New reply</button>}
      </div>

      {draft && (
        <form
          className="mb-6 space-y-3 rounded-xl border border-cocoa/10 bg-white p-4"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate(draft);
          }}
        >
          <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
            <label className="text-sm">
              Shortcut
              <div className="mt-1 flex items-center gap-1">
                <span className="text-cocoa-soft">/</span>
                <input
                  className="input"
                  value={draft.shortcut}
                  onChange={(e) => setDraft({ ...draft, shortcut: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") })}
                  placeholder="harga"
                  maxLength={30}
                  required
                  autoFocus
                />
              </div>
            </label>
            <label className="text-sm">
              Title
              <input
                className="input mt-1"
                value={draft.title}
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                placeholder="Pricing explanation (BM)"
                maxLength={80}
                required
              />
            </label>
          </div>
          <label className="block text-sm">
            Message
            <textarea
              className="input mt-1 min-h-32"
              value={draft.body}
              onChange={(e) => setDraft({ ...draft, body: e.target.value })}
              placeholder="Hai {name}! Harga pembersihan pejabat bermula dari…"
              maxLength={4096}
              required
            />
          </label>
          {save.error && <p className="text-sm text-red-600">{(save.error as Error).message}</p>}
          <div className="flex gap-2">
            <button className="btn-primary" disabled={save.isPending}>{draft.id ? "Save changes" : "Add reply"}</button>
            <button type="button" className="btn" onClick={() => { setDraft(null); save.reset(); }}>Cancel</button>
          </div>
        </form>
      )}

      <ul className="space-y-2">
        {rows?.length === 0 && <li className="text-sm text-cocoa-soft">No quick replies yet.</li>}
        {rows?.map((r) => (
          <li key={r.id} className="rounded-xl border border-cocoa/10 bg-white p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-sun px-1.5 py-0.5 font-mono text-xs font-semibold">/{r.shortcut}</span>
              <span className="font-medium">{r.title}</span>
              {AUTO[r.shortcut] && (
                <span className="rounded bg-green-100 px-1.5 py-0.5 text-xs text-green-800" title="Delete it to turn the auto-reply off">
                  🤖 {AUTO[r.shortcut]}
                </span>
              )}
              <span className="ml-auto flex gap-2">
                <button className="btn" onClick={() => setDraft(r)}>Edit</button>
                {canDelete && (
                  <button className="btn" onClick={() => confirm(`Delete /${r.shortcut}?`) && remove.mutate(r.id)}>Delete</button>
                )}
              </span>
            </div>
            <p className="mt-2 whitespace-pre-wrap text-sm text-cocoa-soft">{r.body}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
