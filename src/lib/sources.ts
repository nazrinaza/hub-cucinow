// Where a lead came from: short badge on the card + readable name in the drawer.
// Shared by server and client (no server imports).

export const SOURCES: Record<string, { badge: string; name: string; cls: string }> = {
  WHATSAPP_UNOFFICIAL: { badge: "WA", name: "WhatsApp", cls: "bg-green-100 text-green-800" },
  WHATSAPP_CLOUD: { badge: "WA", name: "WhatsApp", cls: "bg-green-100 text-green-800" },
  WEBSITE_WHATSAPP: { badge: "Web · WA", name: "website WhatsApp button", cls: "bg-teal-100 text-teal-800" },
  INSTAGRAM: { badge: "IG", name: "Instagram", cls: "bg-pink-100 text-pink-800" },
  THREADS: { badge: "Threads", name: "Threads", cls: "bg-cream-dark text-cocoa" },
  TIKTOK: { badge: "TikTok", name: "TikTok", cls: "bg-slate-900 text-white" },
  WEB_FORM: { badge: "Web form", name: "website form", cls: "bg-blue-100 text-blue-800" },
  MANUAL: { badge: "Manual", name: "added manually", cls: "bg-cream-dark text-cocoa-soft" },
};

export const sourceInfo = (source: string) => SOURCES[source] ?? SOURCES.MANUAL;

/**
 * Prefilled first messages from our own links (wa.me/…?text=…). A new WhatsApp chat whose
 * message contains one of these phrases is tagged with that source instead of plain "WhatsApp".
 * To track another link (brochure QR, Instagram bio…), give it its own phrase and add a row here
 * and in SOURCES.
 */
const PREFILL_TAGS: { pattern: RegExp; source: string }[] = [
  { pattern: /\(\s*dari laman web\s*\)|\(\s*from (?:the )?website\s*\)/i, source: "WEBSITE_WHATSAPP" },
];

export function sourceFromFirstMessage(text: string | undefined, fallback: string) {
  if (!text) return fallback;
  return PREFILL_TAGS.find((t) => t.pattern.test(text))?.source ?? fallback;
}

/** A question typed in the website popup is stored in the WhatsApp chat with this prefix. */
export const WEBSITE_MESSAGE_PREFIX = "🌐 Website: ";
