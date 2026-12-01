import type { Prisma } from "@prisma/client";

type Tx = Prisma.TransactionClient;

/**
 * Decide which staff member owns a brand-new lead (WhatsApp enquiry or web form).
 * Called inside the transaction that creates the Deal; the caller stamps `lastAssignedAt`
 * on whoever is returned.
 *
 * Current policy (2026-12-01): one business number, one team inbox. New leads stay
 * UNASSIGNED; whoever replies first claims the chat (see POST /api/conversations/:id/messages),
 * and the owner can assign from the card or the inbox.
 *
 * When more staff join, switch this to round-robin, e.g. pick the active AGENT with the
 * fewest open deals, then the oldest `lastAssignedAt` (BACKEND.md §7).
 */
export async function pickAssignee(tx: Tx): Promise<string | null> {
  void tx; // kept in the signature for the future round-robin query
  return null;
}
