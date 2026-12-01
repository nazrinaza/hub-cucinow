// Every channel provider (WA-AKG, own Baileys, WA Cloud API, Instagram, ...) maps its
// payloads into these shapes, so the CRM core never knows which provider it talks to.

export type InboundKind =
  | "TEXT" | "IMAGE" | "VIDEO" | "AUDIO" | "DOCUMENT" | "STICKER" | "LOCATION" | "CONTACT" | "OTHER";

export interface NormalizedMessage {
  externalMessageId: string;
  externalThreadId: string; // WA jid, IG thread id ...
  fromMe: boolean;          // true = sent by us (CRM or the phone itself)
  sender: { externalId: string; displayName?: string; phone?: string };
  kind: InboundKind;
  text?: string;
  mediaUrl?: string;
  sentAt: Date;
}

export interface NormalizedStatus {
  externalMessageId: string;
  externalThreadId?: string;
  status: "SENT" | "DELIVERED" | "READ";
}

/** Provider said "slow down": retry after N seconds, not a failure. */
export class RateLimitedError extends Error {
  constructor(public retryAfterSec: number) {
    super(`rate_limited:${retryAfterSec}s`);
  }
}

/** Logged out / session gone: channel needs a QR re-scan. */
export class SessionInvalidError extends Error {}
