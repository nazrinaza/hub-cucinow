/**
 * Malaysian phone → digits with country code, no "+": "011-1242 8593" → "601112428593".
 * Same format as the number part of a WhatsApp JID, so contacts match across channels.
 */
export function normalizeMyPhone(input: string): string {
  let d = input.replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("0")) d = "6" + d; // local 01x… → 601x…
  return d;
}

export function formatPhone(digits: string | null | undefined): string {
  if (!digits) return "";
  return digits.startsWith("60") ? `+${digits.slice(0, 2)} ${digits.slice(2, 4)}-${digits.slice(4)}` : `+${digits}`;
}

/** WhatsApp sometimes hides the sender's number behind a private id ("@lid"); we can still reply. */
export const HIDDEN_NUMBER_LABEL = "WhatsApp user (hidden number)";

/** How to show a contact: name, else phone, else the hidden-number label. */
export function contactLabel(c: { name: string | null; phone: string | null }) {
  return c.name?.trim() || formatPhone(c.phone) || HIDDEN_NUMBER_LABEL;
}
