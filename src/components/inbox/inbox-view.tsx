"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, formatDistanceToNowStrict, isToday } from "date-fns";
import { api } from "@/lib/api";
import { contactLabel, formatPhone } from "@/lib/phone";
import { fillTemplate, lastCustomerMessage } from "@/lib/quick-replies";
import { WEBSITE_MESSAGE_PREFIX } from "@/lib/sources";
import { notificationsSupported, setSoundEnabled, soundEnabled, unlockAudio, playChime } from "@/lib/alerts";
import type { ChatMessage, ConversationDetail, ConversationRow, QuickReply } from "@/lib/types";

/** A customer waiting longer than this without a reply is flagged red. */
const WAIT_WARN_MIN = 30;

/** Re-render every minute so "waiting 42m" stays current. */
function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

const minutesSince = (iso: string, now: number) => Math.floor((now - new Date(iso).getTime()) / 60_000);
const fmtWait = (min: number) => (min < 60 ? `${min}m` : min < 1440 ? `${Math.floor(min / 60)}h` : `${Math.floor(min / 1440)}d`);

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
  const now = useNow();
  const overdue = rows?.filter((r) => r.waitingSince && minutesSince(r.waitingSince, now) >= WAIT_WARN_MIN).length ?? 0;

  return (
    <div className="flex h-full">
      {/* List — hidden on mobile while a chat is open */}
      <section className={`flex w-full flex-col border-r border-cocoa/10 bg-white md:w-80 ${selected ? "hidden md:flex" : "flex"}`}>
        <div className="flex items-center gap-1 border-b border-cocoa/10 p-2">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              onClick={() => setFilter(f.id)}
              className={`rounded-full px-3 py-1 text-xs ${filter === f.id ? "bg-cocoa text-cream" : "bg-cream-dark text-cocoa-soft"}`}
            >
              {f.label}
            </button>
          ))}
          <AlertsToggle />
        </div>
        {overdue > 0 && filter !== "waiting" && (
          <button onClick={() => setFilter("waiting")} className="bg-red-50 px-3 py-1.5 text-left text-xs font-medium text-red-700">
            ⏰ {overdue} customer{overdue > 1 ? "s" : ""} waiting over {WAIT_WARN_MIN} min — show
          </button>
        )}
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
                    <span className="truncate text-sm font-medium">{contactLabel(r.contact)}</span>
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
                  <span className="flex items-center gap-2 text-xs text-cocoa-soft">
                    {r.assignee && <span>→ {r.assignee.name}</span>}
                    {r.waitingSince && <WaitBadge min={minutesSince(r.waitingSince, now)} />}
                  </span>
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
  const { data: me } = useQuery({ queryKey: ["me"], queryFn: () => api<{ name: string }>("/api/me") });
  const { data: replies } = useQuery({ queryKey: ["quick-replies"], queryFn: () => api<QuickReply[]>("/api/quick-replies") });
  const bottom = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState("");
  const [caret, setCaret] = useState(0);
  const [pick, setPick] = useState(0);
  const [dismissed, setDismissed] = useState(false);

  // "/har" right before the caret (at the start or after a space) opens the picker.
  const slash = useMemo(() => {
    const m = /(?:^|\s)\/([a-z0-9-]*)$/i.exec(text.slice(0, caret));
    return m ? { query: m[1].toLowerCase(), start: caret - m[1].length - 1 } : null;
  }, [text, caret]);
  const matches = useMemo(() => {
    if (!slash || !replies) return [];
    const q = slash.query;
    return replies
      .filter((r) => r.shortcut.startsWith(q) || r.title.toLowerCase().includes(q))
      .sort((a, b) => Number(b.shortcut.startsWith(q)) - Number(a.shortcut.startsWith(q)))
      .slice(0, 6);
  }, [slash, replies]);
  const pickerOpen = !!slash && !dismissed && matches.length > 0;

  // Block body on purpose: an effect must return nothing or a cleanup function. Newer browsers make
  // scrollIntoView() return a Promise, and React would later call that Promise as a cleanup and crash.
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [conv?.messages.length]);

  function edit(next: string, pos: number) {
    setText(next);
    setCaret(pos);
    setPick(0);
    setDismissed(false);
  }

  function insert(r: QuickReply) {
    if (!slash || !conv) return;
    const filled = fillTemplate(r.body, {
      name: conv.contact.name ?? undefined,
      agent: me?.name,
      message: lastCustomerMessage(conv.messages, WEBSITE_MESSAGE_PREFIX),
    });
    const next = text.slice(0, slash.start) + filled + text.slice(caret);
    const pos = slash.start + filled.length;
    edit(next, pos);
    requestAnimationFrame(() => {
      box.current?.focus();
      box.current?.setSelectionRange(pos, pos);
    });
  }

  function openPicker() {
    const el = box.current;
    const at = el?.selectionStart ?? text.length;
    const before = text.slice(0, at);
    const prefix = before && !/\s$/.test(before) ? " /" : "/";
    const next = before + prefix + text.slice(at);
    edit(next, at + prefix.length);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(at + prefix.length, at + prefix.length);
    });
  }

  const send = useMutation({
    mutationFn: (t: string) => api(`/api/conversations/${id}/messages`, { method: "POST", json: { text: t } }),
    onSuccess: () => {
      edit("", 0);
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
          <div className="truncate font-medium">{contactLabel(conv.contact)}</div>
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

      {pickerOpen && (
        <ul role="listbox" aria-label="Quick replies" className="max-h-64 overflow-y-auto border-t border-cocoa/10 bg-white py-1">
          {matches.map((r, i) => (
            <li key={r.id} role="option" aria-selected={i === pick}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()} // keep focus in the textarea
                onClick={() => insert(r)}
                onMouseEnter={() => setPick(i)}
                className={`block w-full px-3 py-1.5 text-left ${i === pick ? "bg-sun/30" : ""}`}
              >
                <span className="mr-2 font-mono text-xs font-semibold">/{r.shortcut}</span>
                <span className="text-sm">{r.title}</span>
                <span className="block truncate text-xs text-cocoa-soft">{r.body}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="flex items-end gap-2 border-t border-cocoa/10 bg-white p-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) send.mutate(text.trim());
        }}
      >
        <button type="button" className="btn px-2" onClick={openPicker} title="Quick replies (type /)" aria-label="Quick replies">⚡</button>
        <textarea
          ref={box}
          value={text}
          onChange={(e) => edit(e.target.value, e.target.selectionStart)}
          onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
          onKeyDown={(e) => {
            if (pickerOpen) {
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                const d = e.key === "ArrowDown" ? 1 : -1;
                setPick((p) => (p + d + matches.length) % matches.length);
                return;
              }
              if (e.key === "Enter" || e.key === "Tab") {
                e.preventDefault();
                insert(matches[Math.min(pick, matches.length - 1)]);
                return;
              }
              if (e.key === "Escape") {
                e.preventDefault();
                setDismissed(true);
                return;
              }
            }
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              if (text.trim()) send.mutate(text.trim());
            }
          }}
          rows={1}
          placeholder="Type a reply… / for quick replies · Enter to send · Shift+Enter new line"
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
            {out && m.isAutomated && <span title="Sent automatically by the hub">🤖 Auto ·</span>}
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

function WaitBadge({ min }: { min: number }) {
  const late = min >= WAIT_WARN_MIN;
  return (
    <span
      className={`ml-auto rounded px-1.5 font-medium ${late ? "bg-red-100 text-red-700" : "bg-cream-dark text-cocoa-soft"}`}
      title="Customer is waiting for a reply"
    >
      {late ? "⏰ " : ""}waiting {fmtWait(min)}
    </span>
  );
}

/** 🔔 menu: chime on/off and desktop notifications, saved per browser. */
function AlertsToggle() {
  const [open, setOpen] = useState(false);
  const [sound, setSound] = useState(true);
  const [perm, setPerm] = useState<NotificationPermission | "unsupported">("default");

  function toggle() {
    // localStorage and Notification only exist in the browser, so read them when the menu opens.
    if (!open) {
      setSound(soundEnabled());
      setPerm(notificationsSupported() ? Notification.permission : "unsupported");
    }
    setOpen(!open);
  }

  return (
    <div className="relative ml-auto">
      <button onClick={toggle} className="rounded-full px-2 py-1 text-xs hover:bg-cream" aria-label="Alert settings" aria-expanded={open}>
        🔔
      </button>
      {open && (
        <div className="absolute right-0 z-20 mt-1 w-64 space-y-2 rounded-xl border border-cocoa/10 bg-white p-3 text-sm shadow-lg">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={sound}
              onChange={(e) => {
                setSound(e.target.checked);
                setSoundEnabled(e.target.checked);
                if (e.target.checked) {
                  unlockAudio();
                  playChime();
                }
              }}
            />
            Sound for new messages
          </label>
          {perm === "granted" && <p className="text-xs text-green-700">✓ Desktop notifications on</p>}
          {perm === "default" && (
            <button className="btn w-full" onClick={async () => setPerm(await Notification.requestPermission())}>
              Turn on desktop notifications
            </button>
          )}
          {perm === "denied" && (
            <p className="text-xs text-cocoa-soft">Notifications are blocked. Allow them in the browser&apos;s site settings (🔒 in the address bar).</p>
          )}
          {perm === "unsupported" && (
            <p className="text-xs text-cocoa-soft">This browser can&apos;t show notifications. On iPhone, add the hub to the Home Screen first.</p>
          )}
          <p className="text-xs text-cocoa-soft">Applies to this browser only. Keep a hub tab open to get alerts.</p>
        </div>
      )}
    </div>
  );
}
