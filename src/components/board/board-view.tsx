"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  DndContext, DragOverlay, KeyboardSensor, PointerSensor, TouchSensor, closestCorners,
  useDroppable, useSensor, useSensors, type DragEndEvent, type DragOverEvent, type DragStartEvent,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { api, rm } from "@/lib/api";
import type { Board, BoardDeal, BoardStage } from "@/lib/types";
import { DealCardView, SortableDealCard } from "./deal-card";
import { DealDrawer } from "./deal-drawer";

type Columns = Record<string, BoardDeal[]>;

// Cards whose WhatsApp number is hidden (@lid) have no phone. Hidden by default, per browser.
const HIDE_KEY = "crm.board.hideHiddenNumbers";
const isHiddenNumber = (d: BoardDeal) => !d.contact.phone;

export function BoardView() {
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const { data, isLoading, error } = useQuery({
    queryKey: ["board", q],
    queryFn: () => api<Board>(`/api/board${q ? `?q=${encodeURIComponent(q)}` : ""}`),
  });

  // Local copy of the columns so cards move instantly while dragging (optimistic UI).
  const [cols, setCols] = useState<Columns>({});
  const dragging = useRef(false);
  const dragStart = useRef<{ stageId: string; index: number } | null>(null);
  const [active, setActive] = useState<BoardDeal | null>(null);
  const [openDealId, setOpenDealId] = useState<string | null>(null);
  const [showNew, setShowNew] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const searchTimer = useRef<number | undefined>(undefined);
  const [hideHidden, setHideHidden] = useState(() => typeof window === "undefined" || localStorage.getItem(HIDE_KEY) !== "off");
  const hiddenCount = useMemo(
    () => (data?.stages ?? []).reduce((n, s) => n + s.deals.filter(isHiddenNumber).length, 0),
    [data],
  );

  useEffect(() => {
    // Ignore server refreshes mid-drag; they are applied after the drop.
    if (data && !dragging.current) {
      setCols(Object.fromEntries(data.stages.map((s) => [s.id, hideHidden ? s.deals.filter((d) => !isHiddenNumber(d)) : s.deals])));
    }
  }, [data, hideHidden]);

  function toggleHidden() {
    localStorage.setItem(HIDE_KEY, hideHidden ? "off" : "on");
    setHideHidden(!hideHidden);
  }

  const stages = useMemo(() => data?.stages ?? [], [data]);
  const stageById = useMemo(() => new Map(stages.map((s) => [s.id, s])), [stages]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 6 } }), // long-press on phones
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const move = useMutation({
    mutationFn: (v: { dealId: string; toStageId: string; prevId: string | null; nextId: string | null; lostReason?: string }) =>
      api(`/api/deals/${v.dealId}/move`, { method: "POST", json: v }),
    onError: (err) => setToast((err as Error).message),
    onSettled: () => qc.invalidateQueries({ queryKey: ["board"] }),
  });

  function stageOf(id: string): string | undefined {
    if (id in cols) return id; // dropped on an (empty) column
    return Object.keys(cols).find((sid) => cols[sid].some((d) => d.id === id));
  }

  function onDragStart(e: DragStartEvent) {
    dragging.current = true;
    const sid = stageOf(String(e.active.id))!;
    dragStart.current = { stageId: sid, index: cols[sid].findIndex((d) => d.id === e.active.id) };
    setActive(cols[sid].find((d) => d.id === e.active.id) ?? null);
  }

  // Moving across columns while hovering.
  function onDragOver(e: DragOverEvent) {
    if (!e.over) return;
    const from = stageOf(String(e.active.id));
    const to = stageOf(String(e.over.id));
    if (!from || !to || from === to) return;
    setCols((c) => {
      const card = c[from].find((d) => d.id === e.active.id)!;
      const overIndex = c[to].findIndex((d) => d.id === e.over!.id);
      const target = [...c[to]];
      target.splice(overIndex < 0 ? target.length : overIndex, 0, { ...card, stageId: to });
      return { ...c, [from]: c[from].filter((d) => d.id !== card.id), [to]: target };
    });
  }

  function onDragEnd(e: DragEndEvent) {
    dragging.current = false;
    setActive(null);
    const id = String(e.active.id);
    const to = e.over ? stageOf(String(e.over.id)) : undefined;
    const start = dragStart.current;
    if (!to || !start) {
      qc.invalidateQueries({ queryKey: ["board"] });
      return;
    }

    // Reorder inside the final column.
    let list = cols[to];
    const oldIndex = list.findIndex((d) => d.id === id);
    const overIndex = list.findIndex((d) => d.id === e.over!.id);
    if (overIndex >= 0 && overIndex !== oldIndex) list = arrayMove(list, oldIndex, overIndex);
    setCols((c) => ({ ...c, [to]: list }));

    const index = list.findIndex((d) => d.id === id);
    if (to === start.stageId && index === start.index) return; // dropped where it started

    let lostReason: string | undefined;
    if (stageById.get(to)?.kind === "LOST") {
      lostReason = window.prompt("Why was this deal lost? (e.g. price, timing, chose competitor)")?.trim() || undefined;
      if (!lostReason) {
        qc.invalidateQueries({ queryKey: ["board"] }); // cancelled → snap back
        return;
      }
    }
    move.mutate({ dealId: id, toStageId: to, prevId: list[index - 1]?.id ?? null, nextId: list[index + 1]?.id ?? null, lostReason });
  }

  if (error) return <p className="p-6 text-red-600">{(error as Error).message}</p>;

  return (
    <div className="flex h-full flex-col">
      <header className="flex flex-wrap items-center gap-2 border-b border-cocoa/10 bg-white px-4 py-3">
        <h1 className="mr-2 text-lg font-semibold">Pipeline</h1>
        <input
          placeholder="Search name, company, phone…"
          className="input max-w-xs"
          defaultValue={q}
          onChange={(e) => {
            const v = e.target.value;
            window.clearTimeout(searchTimer.current);
            searchTimer.current = window.setTimeout(() => setQ(v), 300); // debounce
          }}
        />
        {hiddenCount > 0 && (
          <button className="ml-auto rounded-full bg-cream-dark px-3 py-1 text-xs text-cocoa-soft hover:bg-cream" onClick={toggleHidden}
            title="Chats where WhatsApp hides the customer's number">
            {hideHidden ? `🙈 ${hiddenCount} hidden-number card${hiddenCount > 1 ? "s" : ""} hidden · Show` : "Hide hidden-number cards"}
          </button>
        )}
        <button className={`btn-primary ${hiddenCount > 0 ? "" : "ml-auto"}`} onClick={() => setShowNew(true)}>+ New lead</button>
      </header>

      {toast && (
        <div role="alert" className="mx-4 mt-3 flex items-center justify-between rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {toast}
          <button onClick={() => setToast(null)} aria-label="Dismiss">✕</button>
        </div>
      )}

      {isLoading ? (
        <p className="p-6 text-cocoa-soft">Loading board…</p>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCorners}
          onDragStart={onDragStart}
          onDragOver={onDragOver}
          onDragEnd={onDragEnd}
          onDragCancel={() => {
            dragging.current = false;
            setActive(null);
            qc.invalidateQueries({ queryKey: ["board"] });
          }}
        >
          <div className="flex min-h-0 flex-1 gap-3 overflow-x-auto p-4">
            {stages.map((s) => (
              <Column key={s.id} stage={s} deals={cols[s.id] ?? []} onOpen={setOpenDealId} />
            ))}
          </div>
          <DragOverlay>
            {active && <DealCardView deal={active} slaHours={stageById.get(active.stageId)?.slaHours ?? null} dragging />}
          </DragOverlay>
        </DndContext>
      )}

      {openDealId && (
        <DealDrawer
          dealId={openDealId}
          conversationId={Object.values(cols).flat().find((d) => d.id === openDealId)?.conversationId ?? null}
          onClose={() => setOpenDealId(null)}
        />
      )}
      {showNew && <NewLeadDialog onClose={() => setShowNew(false)} />}
    </div>
  );
}

function Column({ stage, deals, onOpen }: { stage: BoardStage; deals: BoardDeal[]; onOpen: (id: string) => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: stage.id });
  const total = deals.reduce((sum, d) => sum + (d.quoteAmountRm ?? d.valueRm ?? 0), 0);
  return (
    <section className="flex w-72 shrink-0 flex-col rounded-2xl bg-cream-dark">
      <header className="flex items-center gap-2 px-3 pt-3 pb-2">
        <span className="size-2.5 rounded-full" style={{ background: stage.color }} />
        <h2 className="text-sm font-semibold">{stage.name}</h2>
        <span className="text-xs text-cocoa-soft">{deals.length}</span>
        <span className="ml-auto text-xs font-medium text-cocoa-soft">{total > 0 ? rm.format(total) : ""}</span>
      </header>
      <SortableContext items={deals.map((d) => d.id)} strategy={verticalListSortingStrategy}>
        <div
          ref={setNodeRef}
          className={`flex min-h-24 flex-1 flex-col gap-2 overflow-y-auto px-2 pb-3 ${isOver ? "rounded-xl bg-sun/20" : ""}`}
        >
          {deals.map((d) => (
            <SortableDealCard key={d.id} deal={d} slaHours={stage.slaHours} onOpen={() => onOpen(d.id)} />
          ))}
          {deals.length === 0 && <p className="px-2 py-6 text-center text-xs text-cocoa-soft">Drop cards here</p>}
        </div>
      </SortableContext>
    </section>
  );
}

function NewLeadDialog({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const create = useMutation({
    mutationFn: (body: Record<string, unknown>) => api("/api/deals", { method: "POST", json: body }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["board"] });
      onClose();
    },
  });
  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-black/30 p-4" onClick={onClose}>
      <form
        className="w-full max-w-md space-y-3 rounded-2xl bg-white p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const value = Number(f.get("valueRm"));
          create.mutate({
            title: f.get("title"),
            contactName: f.get("contactName") || undefined,
            phone: f.get("phone") || undefined,
            company: f.get("company") || undefined,
            valueRm: value > 0 ? value : undefined,
          });
        }}
      >
        <h2 className="font-semibold">New lead</h2>
        <input name="title" required placeholder="Title, e.g. Hotel Seri — ballroom deep clean" className="input" />
        <div className="grid grid-cols-2 gap-2">
          <input name="contactName" placeholder="Contact name" className="input" />
          <input name="phone" placeholder="Phone (01x…)" className="input" inputMode="tel" />
        </div>
        <input name="company" placeholder="Company" className="input" />
        <input name="valueRm" placeholder="Estimated value (RM)" className="input" inputMode="decimal" />
        {create.error && <p className="text-sm text-red-600">{(create.error as Error).message}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={create.isPending}>Create</button>
        </div>
      </form>
    </div>
  );
}
