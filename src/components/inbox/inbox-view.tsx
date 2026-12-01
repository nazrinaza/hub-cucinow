"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, formatDistanceToNowStrict, isToday } from "date-fns";
import { api } from "@/lib/api";
import { formatPhone } from "@/lib/phone";
import type { ChatMessage, ConversationDetail, ConversationRow } from "@/lib/types";

const FILTERS = [
  { id: "all", label: "All" },
  { id: "mine", label: "Mine" },
  { id: "unassigned", label: "Unassigned" },
  { id: "waiting", label: "Waiting" },
] as const;

export function InboxView() {
  const router = useRouter();
  const selected = useSearchParams().get("c");
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("all");
  const { data: rows, isLoading } = useQuery({
    queryKey: ["conversations", filter],
    queryFn: () => api<ConversationRow[]>(`/api/conversations?filter=${filter}`),
  });

  const open = (id: string | null) => router.replace(id ? `/inbox?c=${id}` : "/inbox", { scroll: false });

  return (
    <div className="flex h-full">
      {/* List — hidden on mobile while a chat is open */}
      <section className={`flex w-full flex-col border-r border-cocoa/10 bg-white md:w-80 ${selected ? "hidden md:flex" : "flex"}`}>
        <div className="flex gap-1 border-b border-cocoa/10 p-2">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              onClick={() => setFilter(f.id)}
              className={`rounded-full px-3 py-1 text-xs ${filter === f.id ? "bg-cocoa text-cream" : "bg-cream-dark text-cocoa-soft"}`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <ul className="flex-1 overflow-y-auto">
          {isLoading && <li className="p-4 text-sm text-cocoa-soft">Loading…</li>}
          {rows?.length === 0 && <li className="p-4 text-sm text-cocoa-soft">No conversations yet. Connect WhatsApp in Channels.</li>}
          {rows?.map((r) => (
            <li key={r.id}>
              <button
                onClick={() => open(r.id)}
                className={`flex w-full gap-3 border-b border-cocoa/10 px-3 py-3 text-left hover:bg-cream ${selected === r.id ? "bg-sun/25" : ""}`}
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-green-100 text-xs font-semibold text-green-800">WA</span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium">{r.contact.name ?? formatPhone(r.contact.phone)}</span>
                    <span className="ml-auto shrink-0 text-xs text-cocoa-soft">
                      {r.lastMessageAt && formatDistanceToNowStrict(new Date(r.lastMessageAt))}
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="truncate text-xs text-cocoa-soft">{r.lastMessageText}</span>
                    {r.unreadCount > 0 && (
                      <span className="ml-auto rounded-full bg-flame px-1.5 text-xs font-semibold text-cocoa">{r.unreadCount}</span>
                    )}
                  </span>
                  {r.assignee && <span className="text-xs text-cocoa-soft">→ {r.assignee.name}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      {selected ? <Thread id={selected} onBack={() => open(null)} /> : (
        <div className="hidden flex-1 place-items-center text-sm text-cocoa-soft md:grid">Select a conversation</div>
      )}
    </div>
  );
}

function Thread({ id, onBack }: { id: string; onBack: () => void }) {
  const qc = useQueryClient();
  const { data: conv, error } = useQuery({
    queryKey: ["conversation", id],
    queryFn: () => api<ConversationDetail>(`/api/conversations/${id}`),
  });
  const { data: users } = useQuery({ queryKey: ["users"], queryFn: () => api<{ id: string; name: string }[]>("/api/users") });
  const bottom = useRef<HTMLDivElement>(null);
  const [text, setText] = useState("");

  // Block body on purpose: an effect must return nothing or a cleanup function. Newer browsers make
  // scrollIntoView() return a Promise, and React would later call that Promise as a cleanup and crash.
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [conv?.messages.length]);

  const send = useMutation({
    mutationFn: (t: string) => api(`/api/conversations/${id}/messages`, { method: "POST", json: { text: t } }),
    onSuccess: () => {
      setText("");
      qc.invalidateQueries({ queryKey: ["conversation", id] });
    },
  });
  const patch = useMutation({
    mutationFn: (body: Record<string, unknown>) => api(`/api/conversations/${id}`, { method: "PATCH", json: body }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["conversation", id] });
      qc.invalidateQueries({ queryKey: ["conversations"] });
    },
  });

  if (error) return <p className="flex-1 p-6 text-red-600">{(error as Error).message}</p>;
  if (!conv) return <p className="flex-1 p-6 text-cocoa-soft">Loading…</p>;

  return (
    <section className="flex min-w-0 flex-1 flex-col bg-[#efeae2]">
      <header className="flex flex-wrap items-center gap-2 border-b border-cocoa/10 bg-white px-3 py-2">
        <button onClick={onBack} className="btn md:hidden" aria-label="Back">←</button>
        <div className="min-w-0">
          <div className="truncate font-medium">{conv.contact.name ?? formatPhone(conv.contact.phone)}</div>
          <div className="text-xs text-cocoa-soft">{formatPhone(conv.contact.phone)} · {conv.channel.name}</div>
        </div>
        <select
          className="input ml-auto w-auto"
          value={conv.assignee?.id ?? ""}
          onChange={(e) => patch.mutate({ assigneeId: e.target.value || null })}
          aria-label="Assign to"
        >
          <option value="">Unassigned</option>
          {users?.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
        <button className="btn" onClick={() => patch.mutate({ status: "CLOSED" })}>Close</button>
      </header>

      <div className="flex-1 space-y-1.5 overflow-y-auto p-4">
        {conv.messages.map((m, i) => (
          <Bubble key={m.id} m={m} showDay={i === 0 || !sameDay(m.createdAt, conv.messages[i - 1].createdAt)} />
        ))}
        <div ref={bottom} />
      </div>

      <form
        className="flex items-end gap-2 border-t border-cocoa/10 bg-white p-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) send.mutate(text.trim());
        }}
      >
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              if (text.trim()) send.mutate(text.trim());
            }
          }}
          rows={1}
          placeholder="Type a reply… (Enter to send, Shift+Enter for new line)"
          className="input max-h-40 min-h-10 resize-y"
        />
        <button className="btn-primary" disabled={send.isPending || !text.trim()}>Send</button>
      </form>
      {send.error && <p className="bg-white px-3 pb-2 text-xs text-red-600">{(send.error as Error).message}</p>}
    </section>
  );
}

const TICK: Record<ChatMessage["status"], string> = { QUEUED: "⏱", SENT: "✓", DELIVERED: "✓✓", READ: "✓✓", FAILED: "⚠" };

function Bubble({ m, showDay }: { m: ChatMessage; showDay: boolean }) {
  const out = m.direction === "OUT";
  const d = new Date(m.createdAt);
  return (
    <>
      {showDay && (
        <div className="my-2 text-center text-xs text-cocoa-soft">
          <span className="rounded-full bg-white/80 px-2 py-0.5">{isToday(d) ? "Today" : format(d, "d MMM yyyy")}</span>
        </div>
      )}
      <div className={`flex ${out ? "justify-end" : "justify-start"}`}>
        <div className={`max-w-[80%] rounded-xl px-3 py-1.5 text-sm shadow-sm ${out ? "bg-[#d9fdd3]" : "bg-white"}`}>
          {m.text ? <p className="whitespace-pre-wrap break-words">{m.text}</p> : <p className="italic text-cocoa-soft">[{m.kind.toLowerCase()}]</p>}
          {m.mediaUrl && !m.text && <a href={m.mediaUrl} target="_blank" rel="noreferrer" className="text-xs text-cocoa underline">Open file</a>}
          <div className="mt-0.5 flex items-center justify-end gap-1 text-[10px] text-cocoa-soft">
            {out && m.sentBy && <span>{m.sentBy.name} ·</span>}
            {format(d, "HH:mm")}
            {out && <span className={m.status === "READ" ? "text-sky-500" : m.status === "FAILED" ? "text-red-600" : ""} title={m.error ?? m.status}>{TICK[m.status]}</span>}
          </div>
        </div>
      </div>
    </>
  );
}

const sameDay = (a: string, b: string) => new Date(a).toDateString() === new Date(b).toDateString();
