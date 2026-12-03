"use client";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { format, formatDistanceToNowStrict } from "date-fns";
import { rm } from "@/lib/api";
import type { BoardDeal } from "@/lib/types";
import { sourceInfo } from "@/lib/sources";

export function isOverdue(deal: BoardDeal, slaHours: number | null) {
  return slaHours != null && Date.now() - new Date(deal.stageEnteredAt).getTime() > slaHours * 3600_000;
}

export function DealCardView({ deal, slaHours, dragging }: { deal: BoardDeal; slaHours: number | null; dragging?: boolean }) {
  const src = sourceInfo(deal.source);
  const overdue = isOverdue(deal, slaHours);
  const value = deal.quoteAmountRm ?? deal.valueRm;

  return (
    <div
      className={`rounded-xl border bg-white p-3 text-sm shadow-sm ${overdue ? "border-red-400" : "border-cocoa/10"} ${dragging ? "rotate-2 shadow-lg" : ""}`}
    >
      <div className="mb-1 flex items-center gap-1.5 text-xs">
        <span className={`rounded px-1.5 py-0.5 font-medium ${src.cls}`}>{src.badge}</span>
        {deal.waitingSince && (
          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-800" title="Customer is waiting for a reply">
            ⏳ {formatDistanceToNowStrict(new Date(deal.waitingSince))}
          </span>
        )}
        {overdue && <span className="ml-auto text-red-600" title={`Over ${slaHours}h in this stage`}>⚠ overdue</span>}
      </div>
      <div className="font-medium leading-snug">{deal.title}</div>
      {deal.contact.company && deal.contact.company !== deal.title && (
        <div className="text-xs text-cocoa-soft">{deal.contact.company}</div>
      )}
      {(deal.spaceType || deal.cleanTypes.length > 0) && (
        <div className="mt-1 flex flex-wrap gap-1">
          {[deal.spaceType, ...deal.cleanTypes].filter(Boolean).map((t) => (
            <span key={t} className="rounded bg-cream-dark px-1.5 text-xs text-cocoa-soft">{t}</span>
          ))}
        </div>
      )}
      <div className="mt-2 flex items-center gap-2 text-xs text-cocoa-soft">
        {value != null && <span className="font-semibold text-cocoa">{rm.format(value)}</span>}
        {deal.siteVisitAt && <span>📅 {format(new Date(deal.siteVisitAt), "EEE d MMM, HH:mm")}</span>}
        {deal.owner && (
          <span className="ml-auto grid size-6 place-items-center rounded-full bg-sun font-semibold text-cocoa" title={deal.owner.name}>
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
