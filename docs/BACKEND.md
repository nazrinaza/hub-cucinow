# CuciNow CRM — Backend Documentation

> Status: Design (pre-build) · See also [README.md](README.md), [FRONTEND.md](FRONTEND.md)

## 1. Architecture

```
                ┌──────────────────────── Next.js app (web + API) ───────────────────────┐
 Browser/PWA ──►│  App Router pages   │  /api/* route handlers  │  Auth.js (sessions)     │
   ▲  socket.io │                     │  zod validation         │  RBAC middleware        │
   │            └───────────┬─────────────────────┬─────────────────────────────────────┘
   │                        │ Prisma              │ enqueue jobs
   │                 ┌──────▼──────┐        ┌─────▼─────┐
   │                 │ PostgreSQL  │        │   Redis   │◄── BullMQ queues, rate limiters,
   │                 └──────▲──────┘        └─────▲─────┘    cooldowns, socket.io adapter
   │                        │                     │
   │            ┌───────────┴─────────────────────┴──────────────┐
   └────────────┤ worker process (Node)                           │
     realtime   │  inbound.process · outbound.send · automation   │
     events     │  campaign.tick · scheduler(cron) · ai.*         │
                └──┬───────────────┬──────────────┬──────────────┘
                   │ ChannelAdapter│              │
          ┌────────▼───────┐ ┌─────▼──────┐ ┌─────▼──────────────┐
          │ WhatsApp       │ │ Meta Graph │ │ TikTok for Business│
          │ (Baileys or    │ │ IG + Threads│ │ API               │
          │  WA-AKG gateway)│ └────────────┘ └───────────────────┘
          └────────────────┘
```

**Processes:**
1. `web`: Next.js. Serves the UI and REST API, and receives webhooks.
2. `worker`: runs the BullMQ consumers and the cron scheduler.
3. `wa-gateway`: holds the long-lived WhatsApp socket connections. It must be **one stateful instance per device** and must never be scaled horizontally.

Webhook handlers **only store and enqueue** the event and return 200 quickly. All the real work happens in the worker.

## 2. Tech stack

| Concern | Choice | Why |
|---|---|---|
| Language | TypeScript (Node 22 LTS) | Same language front and back; Baileys is TS |
| Web/API | Next.js 16 App Router + route handlers | One deployable; same as WA-AKG, so its patterns are easy to copy |
| DB | PostgreSQL 16 + Prisma (with **migrations**, not `db push`) | Relational CRM data, JSONB for raw payloads |
| Queue | BullMQ on Redis 7 | Retries, delays, per-device rate limiting. WA-AKG lacks this. |
| Realtime | socket.io + `@socket.io/redis-adapter` | Board and inbox update live for all staff |
| WhatsApp | `@whiskeysockets/baileys` (version pinned) | Unofficial multi-device protocol |
| Auth | Auth.js v5 (credentials + optional Google) | Staff logins |
| Files | S3-compatible storage (Cloudflare R2) | Media is not stored on local disk, unlike WA-AKG |
| AI (Phase 3) | Claude API (`claude-haiku-5-5` for classification, `claude-sonnet-5-5` for drafts) | Lead temperature, follow-up drafts |
| Validation | zod | Shared schemas with the frontend |
| Logging | pino → Better Stack / Loki | Structured logs |
| Errors | Sentry | — |

## 3. WhatsApp strategy (unofficial)

### Option A: WA-AKG as a gateway (Phase 1, fastest)
- Run WA-AKG from its Docker image as `wa-gateway`, using its own MySQL. That database holds gateway state only.
- The CRM calls it with an `X-API-Key`:
  - `POST /api/sessions` to create a session
  - `GET /api/sessions/{id}/qr` to get the QR code
  - `POST /api/messages/{sessionId}/{jid}/send` to send
  - `/api/labels/{sessionId}`
- WA-AKG pushes `message.received`, `message.sent` and `connection.update` to our `POST /api/webhooks/wa-akg`. We verify the HMAC signature with the shared secret.
- Lock it down:
  - Change the default Swagger password.
  - Bind the gateway to the private network only.
  - Turn off registration (`enableRegistration=false`).

### Option B: our own Baileys worker (Phase 2 target)
- `useMultiFileAuthState` is replaced by a **Postgres-backed auth state**, stored **encrypted with AES-256-GCM** in a `WaAuthKey` table. This copies WA-AKG's `AuthState` model, but encrypted.
- One `WASocket` per `Channel`, kept in a `Map<channelId, socket>`.
- Auto-reconnect uses exponential backoff. On `DisconnectReason.loggedOut`, set the channel to `LOGGED_OUT` and alert the owner.
- Emits the same normalised events as Option A, so nothing downstream changes.

### Sending policy (anti-restriction)

This is enforced in `outbound.send`, **per WhatsApp channel**:

| Rule | Default | Notes |
|---|---|---|
| Replies inside an existing conversation | No cap, 1–4s "typing" delay | Low risk; this is the main use |
| New contacts per day (cold outreach) | **25** (configurable, hard max 50) | Murpati's data: ≤25/day → about 6% restricted; 51–100/day → about 35% |
| Gap between campaign messages | random 60–180s | BullMQ delayed jobs |
| Pause | 15 min after every 25 sends | — |
| Sending hours | 09:00–18:00 Asia/Kuala_Lumpur, Mon–Sat | Outside these hours, jobs are re-delayed until the next window opens |
| Spin text | `{Hi\|Hello\|Salam}` expanded per recipient | — |
| Opt-out | "STOP" / "BERHENTI" sets `contact.marketingOptOut = true` | PDPA |
| Circuit breaker | ≥3 send failures in 10 min, or a "blocked/reported" signal → pause campaigns on that channel and alert | — |

> Recommendation: keep **campaigns off the main line**. Link a second number for campaigns, or use the official Cloud API.

#### Extra safe-sending rules (adapted from the WasenderAPI guides, 2026-03)

The CRM keeps **two separate limits**:
- **Fast lane:** replies in an existing chat. This is low risk.
- **Strict lane:** first contact with someone new, and campaigns. This is what gets numbers banned.

The vendor's own numbers (3–8s gaps, 50–100/day in week 1) are about how fast its API accepts sends, not how many strangers are safe to message. So for the strict lane we keep Murpati's stricter limits from the table above.

| Rule | Value | Where enforced |
|---|---|---|
| Minimum gap between *any* two sends on one number | 5s, plus a random 1–4s "typing" delay | `outbound.send` limiter (comparable to WasenderAPI's "Account Protection" mode, 1 send per 5s) |
| Concurrent send workers per number | **1** (max 5 for reads/lookups) | One BullMQ queue per channel, `concurrency: 1` |
| Long pause | 5 min after every 100 sends (all traffic), 15 min after every 25 campaign sends | `campaign.tick` |
| New number warm-up | Week 1: replies only + ≤10 new contacts/day. Week 2: ≤25/day. Then go by the health score, hard max 50. | `Channel.settings.warmupStartedAt` |
| Opt-out footer on campaign messages | "Reply STOP to unsubscribe / Balas BERHENTI" | Campaign composer, cannot be removed |
| "Is this number on WhatsApp?" checks and group member fetches | Do them one by one, cache them for 30 days, **never bulk-check a whole contact list** | `contacts.import`. The vendor flags these calls as high-risk. |
| Provider rate-limit response (HTTP 429, `retry_after`, `X-RateLimit-Reset`) | Re-delay the job by `retry_after` seconds. Don't count it as a failure. 3 in a row trips the circuit breaker. | Adapter → `RateLimitedError` |
| Session or API key no longer valid (logged out, session deleted) | Mark the channel `LOGGED_OUT`, stop its queue, and alert the owner to re-scan | Adapter → `SessionInvalidError` |
| Inbound webhook | Reply 200 within 1s and process in the queue. Compare secrets with a constant-time check (`timingSafeEqual`). If the provider sends a plain secret (not an HMAC), also restrict which IP addresses can call the webhook. | `/webhooks/*` handlers |

## 4. Other channels (official APIs)

| Channel | API / permissions | Inbound | Outbound limits |
|---|---|---|---|
| Instagram | Instagram API with Instagram Login: `instagram_business_basic`, `instagram_business_manage_messages`, `instagram_business_manage_comments` | Webhooks: `messages`, `comments`, `mentions` | DMs only within the **24h window** after the user last messaged. Outside it, only with the `HUMAN_AGENT` tag (up to 7 days). |
| Threads | Threads API: `threads_basic`, `threads_read_replies`, `threads_manage_replies`, `threads_content_publish`, `threads_manage_mentions` | Webhooks for replies/mentions, or polling every 5 min | **No DMs.** Each reply thread is modelled as a Conversation of type `PUBLIC_THREAD`. |
| TikTok | TikTok API for Business: comment management; Business Messaging if approved | Webhooks or polling | Verify that DM access is available in Malaysia before promising it |

All tokens are stored encrypted in `Channel.credentials`. A `token.refresh` cron runs daily; Meta long-lived tokens last about 60 days.

**Start Meta and TikTok app review in Phase 1.** It needs a privacy policy URL (cucinow.co/privacy already exists) and a screencast.

## 5. Channel adapter contract

Every provider implements one interface, so the CRM core never knows which provider it is talking to:

```ts
// src/server/channels/types.ts
export type ChannelType =
  | "WHATSAPP_UNOFFICIAL" | "WHATSAPP_CLOUD" | "INSTAGRAM" | "THREADS" | "TIKTOK" | "WEB_FORM";

export interface NormalizedInbound {
  channelId: string;
  externalMessageId: string;       // idempotency key
  externalThreadId: string;        // WA jid / IG thread id / Threads post id
  sender: { externalId: string; displayName?: string; phone?: string; handle?: string };
  kind: "TEXT" | "IMAGE" | "VIDEO" | "AUDIO" | "DOCUMENT" | "LOCATION" | "COMMENT" | "REACTION";
  text?: string;
  media?: { url: string; mime: string; size?: number };
  replyToExternalId?: string;
  sentAt: Date;
  raw: unknown;                    // stored in InboundEvent.payload
}

export interface ChannelAdapter {
  type: ChannelType;
  connect(channelId: string): Promise<{ qr?: string; authUrl?: string }>;
  disconnect(channelId: string): Promise<void>;
  send(input: OutboundInput): Promise<{ externalMessageId: string }>;
  markRead?(channelId: string, threadId: string): Promise<void>;
  setLabels?(channelId: string, threadId: string, labels: string[]): Promise<void>;
  canSendNow(conversation: ConversationCtx): { ok: boolean; reason?: "WINDOW_CLOSED" | "RATE_LIMIT" | "OUT_OF_HOURS" };
}

// Adapters translate provider errors into these, so queue logic is provider-agnostic.
export class RateLimitedError extends Error { constructor(public retryAfterSec: number) { super("rate_limited"); } }
export class SessionInvalidError extends Error {}   // logged out / key revoked → re-scan QR
```

## 6. Data model (Prisma, Postgres)

Key entities. Every table has `id String @id @default(cuid())`, `createdAt` and `updatedAt`. Every table except User is scoped by `orgId`, so we can go multi-company later.

| Model | Key fields | Notes |
|---|---|---|
| **Org** | name, timezone=`Asia/Kuala_Lumpur`, businessHours Json | One row for CuciNow for now |
| **User** | email, name, passwordHash, role `OWNER\|ADMIN\|AGENT`, isActive, lastAssignedAt | `lastAssignedAt` drives round-robin |
| **Channel** | type, name, status `PENDING\|CONNECTED\|DISCONNECTED\|LOGGED_OUT\|ERROR`, externalAccountId (phone / IG id), credentials (encrypted), settings Json (caps, hours), healthScore | One row per WA number / IG account / Threads profile |
| **WaAuthKey** | channelId, key, value (encrypted bytes) | Option B only |
| **Contact** | name, company, phone (E.164), email, marketingConsent, marketingOptOut, tags[], notes | One real person or company |
| **ContactIdentity** | contactId, channelType, externalId, handle | `@@unique([channelType, externalId])`. Links WA, IG and TikTok identities to one Contact. |
| **Conversation** | channelId, contactId, externalThreadId, kind `DM\|PUBLIC_THREAD`, assigneeId, status `OPEN\|SNOOZED\|CLOSED`, lastInboundAt, lastOutboundAt, unreadCount, windowExpiresAt | `windowExpiresAt` holds the IG 24h rule |
| **Message** | conversationId, direction `IN\|OUT`, kind, text, mediaKey, mime, externalMessageId, status `QUEUED\|SENT\|DELIVERED\|READ\|FAILED`, error, sentByUserId, isAutomated | `@@unique([conversationId, externalMessageId])` |
| **Pipeline** | name, isDefault | e.g. "Sales", later "Contracts" |
| **Stage** | pipelineId, name, position Int, color, kind `OPEN\|WON\|LOST\|DONE`, slaHours?, waLabelName? | Seeded per §7 |
| **Deal** (card) | pipelineId, stageId, contactId, title, valueRm Decimal(12,2), rank String, ownerId, source (channel type / web form / manual), spaceType, cleanType[], siteAddress, siteVisitAt, quoteAmountRm, quoteSentAt, temperature `COLD\|WARM\|HOT`?, lostReason, closedAt, lastActivityAt | `rank` uses LexoRank for drag ordering |
| **DealEvent** | dealId, type `STAGE_CHANGED\|NOTE\|ASSIGNED\|VALUE_CHANGED\|AI_SUGGESTION`, fromStageId, toStageId, actorUserId?, data Json | Timeline and reports |
| **Task** | dealId?, assigneeId, title, dueAt, doneAt | e.g. "Site visit Wed 10am" |
| **QuickReply** | shortcut `/visit`, body, mediaKeys[] | Staff templates |
| **AutoReplyRule** | channelId, trigger `KEYWORD\|OUT_OF_HOURS\|FIRST_MESSAGE`, keywords[], match `CONTAINS\|EXACT\|REGEX`, steps Json (≤10 messages, ≤5 attachments), cooldownHours=8, isActive, priority | Cooldown key stored in Redis: `ar:{ruleId}:{contactId}` |
| **Campaign** | channelId, name, body (spin text), mediaKey, audience Json (tags / stage / label), dailyCap, minGapSec, maxGapSec, sendWindow, status `DRAFT\|SCHEDULED\|RUNNING\|PAUSED\|DONE\|CANCELLED` | — |
| **CampaignRecipient** | campaignId, contactId, status `PENDING\|SENT\|FAILED\|SKIPPED_OPTOUT`, sentAt, error | Same idea as WA-AKG's BroadcastRecipient |
| **InboundEvent** | provider, externalId, payload Jsonb, processedAt, error | `@@unique([provider, externalId])`, for idempotency and replay |
| **WebhookSubscription** / **WebhookDelivery** | Outgoing webhooks (e.g. n8n) with HMAC; delivery log | Copies WA-AKG's Webhook and WebhookLog models |
| **ApiKey** | name, prefix, **hash** (sha256), scopes[], lastUsedAt | Hashed, unlike WA-AKG |
| **AuditLog** | actorUserId, action, entity, entityId, diff Json | PDPA, accountability |

## 7. Pipeline: stages and automation

Default "Sales" pipeline, taken from CuciNow's published sales flow:

Seeded by `prisma/seed.ts`. Edit the stages there, or later in the DB/settings.

| # | Stage | kind | slaHours |
|---|---|---|---|
| 1 | New enquiry | OPEN | 2 |
| 2 | Site visit booked | OPEN | 72 |
| 3 | Site visited | OPEN | 48 |
| 4 | Quotation sent | OPEN | 72 |
| 5 | Won | WON | — |
| 6 | Job done | DONE | — |
| 7 | Lost | LOST | — |

Open question: should monthly daily-cleaner contracts get their own "Contracts" pipeline? To be decided in Phase 2.

### Automation rules (worker `automation` queue)

| Trigger | Action |
|---|---|
| Inbound message from a contact with **no open Deal** | Create a Deal in the first OPEN stage. `source` = channel. Assign round-robin (the AGENT with the oldest `lastAssignedAt` who is active). |
| Web form "Book my free site visit" submitted | Upsert the Contact by phone. Create the Deal with spaceType, cleanType and siteVisitAt. Create a Task. Send a WA confirmation if consent was given. |
| WA Business label changed on the phone | Move the card to the stage whose `waLabelName` matches. **Skip if the card was moved manually in the last 24h**, because a manual move wins (Murpati's rule). |
| Card moved to a WON / LOST stage | Set `closedAt`. Require `lostReason` for LOST. |
| Card in a stage longer than `slaHours` | Flag it as overdue (shown red on the board) and notify the owner |
| 08:30 MYT daily | Morning report to the owner on WA: new leads yesterday, unanswered chats, site visits today, quotes with no reply for more than 3 days |

## 8. Queues (BullMQ)

| Queue | Producer | Job | Retry |
|---|---|---|---|
| `inbound.process` | webhook handlers / Baileys listener | Normalise, upsert Contact/Conversation/Message, run automation, emit socket events | 5x exponential, then dead-letter |
| `outbound.send` | API (agent reply), automation, campaign | Calls `adapter.send`. Uses a **group limiter per channelId** (BullMQ Pro groups, or one queue per channel on open-source BullMQ). | 3x, no retry on `WINDOW_CLOSED` |
| `campaign.tick` | cron every minute | Releases the next recipients, respecting the daily cap and window | — |
| `automation` | inbound / deal events | Auto-reply, stage rules, SLA checks | 3x |
| `ai.classify` / `ai.draft` (P3) | nightly cron | Lead temperature; quiet-quote follow-up drafts. **Never sends without approval.** | 2x |
| `webhook.deliver` | domain events | Outgoing webhooks with HMAC `X-Signature` | 6x over 1h |

## 9. REST API (`/api/v1`)

Session cookie (UI) or `Authorization: Bearer <apiKey>` (integrations). All bodies are validated with zod. Errors use the format `{ error: { code, message, details? } }`.

**Auth & team**
- `POST /auth/login` · `POST /auth/logout` · `GET /me`
- `GET|POST /users` · `PATCH|DELETE /users/:id` (OWNER/ADMIN)

**Channels**
- `GET /channels` · `POST /channels` `{ type, name }`
- `POST /channels/:id/connect` → `{ qr }` (WA, also pushed over socket as it refreshes) or `{ authUrl }` (Meta/TikTok OAuth)
- `GET /channels/oauth/callback/:provider`
- `POST /channels/:id/disconnect` · `PATCH /channels/:id/settings` (caps, hours)
- `GET /channels/:id/health`

**Inbox**
- `GET /conversations?status=&assignee=&channel=&q=&cursor=` (cursor pagination)
- `GET /conversations/:id` · `PATCH /conversations/:id` `{ assigneeId, status, snoozeUntil }`
- `GET /conversations/:id/messages?before=&limit=50`
- `POST /conversations/:id/messages` `{ text?, mediaKey?, quickReplyId?, replyToId? }` → 202 with `QUEUED`
- `POST /conversations/:id/read`
- `POST /uploads/presign` `{ mime, size }` → `{ key, url }` (R2 direct upload)

**Pipeline**
- `GET /pipelines` · `GET /pipelines/:id/board?owner=&q=` → stages with cards (`rank`-sorted) and RM totals
- `POST /deals` · `GET /deals/:id` (with timeline) · `PATCH /deals/:id`
- `POST /deals/:id/move` `{ toStageId, beforeDealId?, afterDealId? }` → server computes `rank`, writes a DealEvent, emits `deal.moved`
- `POST /deals/:id/notes` · `GET|POST /tasks` · `PATCH /tasks/:id`
- `GET|POST|PATCH /pipelines/:id/stages` (reorder, rename; OWNER/ADMIN)

**Contacts**
- `GET /contacts?q=&tag=` · `POST /contacts` · `GET|PATCH /contacts/:id` · `POST /contacts/merge` `{ keepId, mergeId }`
- `POST /contacts/import` (CSV) · `GET /contacts/export`

**Automation & campaigns**
- `GET|POST /auto-replies` · `PATCH|DELETE /auto-replies/:id`
- `GET|POST /quick-replies` · `PATCH|DELETE /quick-replies/:id`
- `GET|POST /campaigns` · `GET /campaigns/:id` (stats) · `POST /campaigns/:id/{start|pause|cancel}` · `POST /campaigns/:id/preview` (spin-text samples, audience count, ETA from the cap)

**Reports**
- `GET /reports/funnel?from=&to=` (conversion per stage) · `GET /reports/agents` (first-reply time, leads handled) · `GET /reports/sources`

**Inbound webhooks** (no session; signature-verified)
- `POST /webhooks/wa-akg` (HMAC) · `GET|POST /webhooks/meta` (verify token + `X-Hub-Signature-256`) · `POST /webhooks/tiktok` · `POST /webhooks/web-form` (shared secret from the cucinow.co form)

## 10. Realtime events (socket.io)

Rooms: `org:{orgId}`, `user:{userId}` and `conversation:{id}`. The server only emits events **after the DB commit**.

| Event | Payload | Consumer |
|---|---|---|
| `message.created` | Message + conversationId | Inbox list, chat thread |
| `message.status` | `{ id, status }` | Ticks ✓✓ |
| `conversation.updated` | partial Conversation | Inbox list |
| `deal.created` / `deal.updated` / `deal.moved` | Deal + fromStageId | Kanban board |
| `channel.qr` / `channel.status` | `{ channelId, qr? , status }` | Connect dialog, status bar |
| `notification` | `{ title, href }` | Toasts |

## 11. Security & compliance

- Credentials and WA auth keys are encrypted with AES-256-GCM. The key comes from the `ENCRYPTION_KEY` env var (32 bytes, base64).
- RBAC: AGENT sees only conversations and deals assigned to them, plus unassigned ones. OWNER and ADMIN see everything. This is enforced in a Prisma query helper, not only in the UI.
- Rate limit is 120 requests/min per user on the API. Webhook endpoints are exempt but signature-verified.
- PDPA: consent flags, an opt-out keyword, a data export, and a contact delete that anonymises messages. Raw `InboundEvent` payloads are deleted after 90 days.
- The WA gateway is never exposed publicly. It is reachable only over the Docker network.

## 12. Environment variables

```
DATABASE_URL=postgresql://...
REDIS_URL=redis://...
AUTH_SECRET=                 # openssl rand -base64 32
ENCRYPTION_KEY=              # 32 bytes base64
APP_URL=https://crm.cucinow.co
TZ=Asia/Kuala_Lumpur
S3_ENDPOINT= S3_BUCKET= S3_ACCESS_KEY_ID= S3_SECRET_ACCESS_KEY=
WA_PROVIDER=wa-akg|baileys
WA_AKG_URL=http://wa-gateway:3000  WA_AKG_API_KEY=  WA_AKG_WEBHOOK_SECRET=
META_APP_ID= META_APP_SECRET= META_WEBHOOK_VERIFY_TOKEN=
THREADS_APP_ID= THREADS_APP_SECRET=
TIKTOK_CLIENT_KEY= TIKTOK_CLIENT_SECRET=
WEB_FORM_SECRET=
ANTHROPIC_API_KEY=           # phase 3
SENTRY_DSN=
```

## 13. Deployment

- **Docker Compose on one VPS** to start: 4 vCPU / 8 GB, in Singapore or Malaysia for low latency.
- Services: `web`, `worker`, `wa-gateway`, `postgres`, `redis`, `caddy` (TLS). Running the web and the worker on the same host is fine at CuciNow's scale.
- Run `prisma migrate deploy` on release. Back up the DB nightly with `pg_dump` to R2 and keep 14 days.
- Health checks: `/api/health` (DB and Redis), plus per-channel connection status. Uptime Kuma alerts to the owner's WhatsApp or Telegram if a WA device disconnects.

## 14. Suggested repo layout

```
/ (monorepo, pnpm)
├─ apps/web            Next.js (UI + /api)
├─ apps/worker         BullMQ consumers + cron
├─ apps/wa-gateway     (Option B) Baileys connection holder
├─ packages/db         Prisma schema, migrations, seed (stages, admin)
├─ packages/core       domain logic: deals, automation, rank, pacing
├─ packages/channels   adapters: wa-akg, baileys, instagram, threads, tiktok, webform
├─ packages/shared     zod schemas + types shared with the frontend
└─ docs/
```
