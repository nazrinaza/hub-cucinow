"use client";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { format, formatDistanceToNowStrict } from "date-fns";
import { rm } from "@/lib/api";
import type { BoardDeal } from "@/lib/types";

const SOURCE: Record<string, { label: string; cls: string }> = {
  WHATSAPP_UNOFFICIAL: { label: "WA", cls: "bg-green-100 text-green-800" },
  WHATSAPP_CLOUD: { label: "WA", cls: "bg-green-100 text-green-800" },
  INSTAGRAM: { label: "IG", cls: "bg-pink-100 text-pink-800" },
  THREADS: { label: "Threads", cls: "bg-slate-200 text-slate-800" },
  TIKTOK: { label: "TikTok", cls: "bg-slate-900 text-white" },
  WEB_FORM: { label: "Web", cls: "bg-blue-100 text-blue-800" },
  MANUAL: { label: "Manual", cls: "bg-slate-100 text-slate-600" },
};

export function isOverdue(deal: BoardDeal, slaHours: number | null) {
  return slaHours != null && Date.now() - new Date(deal.stageEnteredAt).getTime() > slaHours * 3600_000;
}

export function DealCardView({ deal, slaHours, dragging }: { deal: BoardDeal; slaHours: number | null; dragging?: boolean }) {
  const src = SOURCE[deal.source] ?? SOURCE.MANUAL;
  const overdue = isOverdue(deal, slaHours);
  const value = deal.quoteAmountRm ?? deal.valueRm;

  return (
    <div
      className={`rounded-xl border bg-white p-3 text-sm shadow-sm ${overdue ? "border-red-400" : "border-slate-200"} ${dragging ? "rotate-2 shadow-lg" : ""}`}
    >
      <div className="mb-1 flex items-center gap-1.5 text-xs">
        <span className={`rounded px-1.5 py-0.5 font-medium ${src.cls}`}>{src.label}</span>
        {deal.waitingSince && (
          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-800" title="Customer is waiting for a reply">
            ⏳ {formatDistanceToNowStrict(new Date(deal.waitingSince))}
          </span>
        )}
        {overdue && <span className="ml-auto text-red-600" title={`Over ${slaHours}h in this stage`}>⚠ overdue</span>}
      </div>
      <div className="font-medium leading-snug">{deal.title}</div>
      {deal.contact.company && deal.contact.company !== deal.title && (
        <div className="text-xs text-slate-500">{deal.contact.company}</div>
      )}
      {(deal.spaceType || deal.cleanTypes.length > 0) && (
        <div className="mt-1 flex flex-wrap gap-1">
          {[deal.spaceType, ...deal.cleanTypes].filter(Boolean).map((t) => (
            <span key={t} className="rounded bg-slate-100 px-1.5 text-xs text-slate-600">{t}</span>
          ))}
        </div>
      )}
      <div className="mt-2 flex items-center gap-2 text-xs text-slate-500">
        {value != null && <span className="font-semibold text-slate-800">{rm.format(value)}</span>}
        {deal.siteVisitAt && <span>📅 {format(new Date(deal.siteVisitAt), "EEE d MMM, HH:mm")}</span>}
        {deal.owner && (
          <span className="ml-auto grid size-6 place-items-center rounded-full bg-teal-100 font-medium text-teal-800" title={deal.owner.name}>
            {deal.owner.name.slice(0, 2).toUpperCase()}
          </span>
        )}
      </div>
    </div>
  );
}

export function SortableDealCard({ deal, slaHours, onOpen }: { deal: BoardDeal; slaHours: number | null; onOpen: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: deal.id });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`touch-manipulation ${isDragging ? "opacity-30" : ""}`}
      {...attributes}
      {...listeners}
      onClick={onOpen}
      onKeyDown={(e) => {
        listeners?.onKeyDown?.(e);
        if (e.key === "Enter") onOpen();
      }}
    >
      <DealCardView deal={deal} slaHours={slaHours} />
    </div>
  );
}
