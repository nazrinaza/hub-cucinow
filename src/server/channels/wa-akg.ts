// Adapter for WA-AKG (github.com/mrifqidaffaaditya/WA-AKG), our unofficial WhatsApp gateway.
// Shapes verified against WA-AKG source (src/lib/webhook.ts, api/sessions/*, api/messages/*/send).
import crypto from "node:crypto";
import { env } from "../env";
import { HttpError } from "../errors";
import {
  RateLimitedError, SessionInvalidError,
  type InboundKind, type NormalizedMessage, type NormalizedStatus,
} from "./types";

type Json = Record<string, unknown>;

async function call(path: string, init: RequestInit = {}): Promise<{ status: number; body: Json }> {
  if (!process.env.WA_AKG_API_KEY) {
    throw new HttpError(503, "GATEWAY_NOT_CONFIGURED", "WA_AKG_API_KEY is empty in .env. Create a key in the WA-AKG dashboard, then run: docker compose up -d");
  }
  let res: Response;
  try {
    res = await fetch(`${env.waAkgUrl}/api${path}`, {
      ...init,
      headers: { "content-type": "application/json", "x-api-key": env.waAkgApiKey, ...init.headers },
      signal: AbortSignal.timeout(20_000),
    });
  } catch (err) {
    throw new HttpError(502, "GATEWAY_UNREACHABLE", `WhatsApp gateway unreachable at ${env.waAkgUrl} (${(err as Error).message}). Check: docker compose ps`);
  }
  const body = (await res.json().catch(() => ({}))) as Json;
  if (res.status === 429) throw new RateLimitedError(Number(res.headers.get("retry-after") ?? 30));
  if (res.status === 401 || res.status === 403) {
    throw new HttpError(502, "GATEWAY_AUTH", `WhatsApp gateway rejected the API key (${errMsg(body)}). Check WA_AKG_API_KEY in .env, then: docker compose up -d`);
  }
  return { status: res.status, body };
}

function errMsg(body: Json) {
  return String(body.message ?? body.error ?? "unknown error");
}

export const waAkg = {
  async createSession(sessionId: string, name: string) {
    const r = await call("/sessions", { method: "POST", body: JSON.stringify({ name, sessionId }) });
    if (r.status >= 400) throw new HttpError(502, "GATEWAY_ERROR", `WA-AKG createSession: ${errMsg(r.body)}`);
  },

  async sessionAction(sessionId: string, action: "start" | "stop" | "restart" | "logout") {
    const r = await call(`/sessions/${encodeURIComponent(sessionId)}/${action}`, { method: "POST", body: "{}" });
    if (r.status >= 400) throw new Error(`WA-AKG ${action}: ${errMsg(r.body)}`);
  },

  /** "CONNECTED" | "DISCONNECTED" | "LOGGED_OUT" | "STOPPED" | ... or null if unknown */
  async sessionStatus(sessionId: string): Promise<string | null> {
    const r = await call(`/sessions/${encodeURIComponent(sessionId)}`);
    if (r.status >= 400) return null;
    const data = (r.body.data ?? r.body) as Json;
    return typeof data.status === "string" ? data.status : null;
  },

  /** QR as a data-URL image, or {connected:true}, or null while it is still starting. */
  async qr(sessionId: string): Promise<{ image: string } | { connected: true } | null> {
    const r = await call(`/sessions/${encodeURIComponent(sessionId)}/qr`);
    if (r.status === 200 && typeof r.body.base64 === "string") return { image: r.body.base64 };
    if (r.body.connected === true) return { connected: true };
    return null;
  },

  async registerWebhook(sessionId: string, url: string, secret: string) {
    const r = await call(`/webhooks/${encodeURIComponent(sessionId)}`, {
      method: "POST",
      body: JSON.stringify({
        name: "CuciNow CRM",
        url,
        secret,
        events: ["message.received", "message.sent", "message.status"],
      }),
    });
    if (r.status >= 400) throw new HttpError(502, "GATEWAY_ERROR", `WA-AKG webhook: ${errMsg(r.body)}`);
  },

  /** Returns the WhatsApp message id. */
  async sendText(sessionId: string, jid: string, text: string): Promise<string | null> {
    const r = await call(
      `/messages/${encodeURIComponent(sessionId)}/${encodeURIComponent(jid)}/send`,
      { method: "POST", body: JSON.stringify({ message: { text } }) },
    );
    if (r.status >= 400) {
      const msg = errMsg(r.body);
      if (/disconnected|not found|logged out/i.test(msg)) throw new SessionInvalidError(msg);
      throw new Error(`WA-AKG send: ${msg}`);
    }
    const data = (r.body.data ?? {}) as Json;
    const key = (data.key ?? data) as Json;
    return typeof key.id === "string" ? key.id : null;
  },
};

// ---------- Webhooks ----------

/** WA-AKG signs with HMAC-SHA256 over the raw body: `X-Webhook-Signature: sha256=<hex>`. */
export function verifyWaAkgSignature(rawBody: string, header: string | null): boolean {
  if (!header) return false;
  const expected = "sha256=" + crypto.createHmac("sha256", env.waAkgWebhookSecret).update(rawBody).digest("hex");
  const a = Buffer.from(header);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export type WaAkgWebhook = { event: string; sessionId: string; timestamp: string; data: Json };

/** Stable id for idempotency (WA-AKG may retry the same event). */
export function waAkgEventId(p: WaAkgWebhook): string {
  const d = p.data ?? {};
  const key = (d.key ?? {}) as Json;
  const id = String(key.id ?? d.keyId ?? p.timestamp);
  return `${p.event}:${id}:${String(d.status ?? "")}`;
}

const KIND: Record<string, InboundKind> = {
  text: "TEXT", conversation: "TEXT", extendedtext: "TEXT",
  image: "IMAGE", video: "VIDEO", audio: "AUDIO", ptt: "AUDIO", voice: "AUDIO",
  document: "DOCUMENT", sticker: "STICKER", location: "LOCATION", contact: "CONTACT",
};

export function phoneFromJid(jid: string): string | undefined {
  // Only real phone JIDs carry a number; "@lid" ids are anonymous.
  if (!jid.endsWith("@s.whatsapp.net")) return undefined;
  return jid.split("@")[0].split(":")[0];
}

/** Returns null for events we ignore (groups, status/stories, newsletters). */
export function parseWaAkgMessage(p: WaAkgWebhook): NormalizedMessage | null {
  if (p.event !== "message.received" && p.event !== "message.sent") return null;
  const d = p.data ?? {};
  const key = (d.key ?? {}) as Json;
  if (d.isGroup === true) return null;
  if (d.chatType && d.chatType !== "PERSONAL") return null;

  const jid = String(key.remoteJid ?? d.from ?? "");
  const id = key.id ? String(key.id) : "";
  if (!jid || !id) return null;

  const fromMe = p.event === "message.sent" || key.fromMe === true;
  const rawType = String(d.type ?? "text").toLowerCase().replace(/message$/, "");
  const text = typeof d.content === "string" ? d.content : typeof d.caption === "string" ? d.caption : undefined;
  const ts = Number(d.messageTimestamp);

  const kind = KIND[rawType] ?? "OTHER";
  const mediaUrl = typeof d.fileUrl === "string" ? d.fileUrl : undefined;
  // Reactions, deletions, disappearing-message settings, history-sync markers… arrive as messages
  // with no text and no file. They aren't something a customer said, so they must not become chats or leads.
  if (!text?.trim() && !mediaUrl && (kind === "TEXT" || kind === "OTHER")) return null;

  return {
    externalMessageId: id,
    externalThreadId: jid,
    fromMe,
    sender: {
      externalId: jid,
      displayName: !fromMe && typeof d.pushName === "string" ? d.pushName : undefined,
      phone: phoneFromJid(jid),
    },
    kind,
    text,
    mediaUrl,
    sentAt: Number.isFinite(ts) && ts > 0 ? new Date(ts * 1000) : new Date(p.timestamp),
  };
}

export function parseWaAkgStatus(p: WaAkgWebhook): NormalizedStatus | null {
  if (p.event !== "message.status") return null;
  const d = p.data ?? {};
  const status = String(d.status ?? "");
  if (status !== "SENT" && status !== "DELIVERED" && status !== "READ") return null;
  return {
    externalMessageId: String(d.keyId ?? ""),
    externalThreadId: typeof d.remoteJid === "string" ? d.remoteJid : undefined,
    status,
  };
}
