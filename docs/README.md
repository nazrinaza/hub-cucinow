# CuciNow CRM — Project Overview

> Status: **Design docs (pre-build)** · Last updated: 2026-12-01
> Read next: [BACKEND.md](BACKEND.md) · [FRONTEND.md](FRONTEND.md)

## 1. What we are building

An in-house **social inbox and CRM, built around a kanban board**, for **CuciNow.co** (Thursina Cleaning & Services). The business does commercial cleaning in the Klang Valley.

Every enquiry, from any channel, becomes a **card on a kanban board**. The card moves through CuciNow's real sales flow:

```
Enquiry ──► Site visit booked ──► Site visited ──► Quotation sent ──► Won / Lost ──► Job done ──► Repeat / Contract
```

Channels:

| Channel | Connection method | What we can do |
|---|---|---|
| WhatsApp (main line +60 11-1242 8593) | **Unofficial**: QR-linked device via Baileys | Full 2-way chat, media, labels, campaigns (throttled) |
| WhatsApp (optional, later) | Official WhatsApp Cloud API | Ban-safe templates and blasts |
| Instagram | Official Instagram Messaging API (Graph) | DMs, comment replies, story replies |
| Threads | Official Threads API | Read and reply to post replies and mentions, publish posts. **No DM API.** |
| TikTok | TikTok API for Business | Comment management. DMs only if Business Messaging access is approved. |
| Website form ("Book my free site visit") | Our own webhook | Creates a lead card on the board automatically |

## 2. Why CuciNow's needs differ from Murpati's

Murpati (studied 2026-11-30) is built for **high-volume B2C blasting**: device warmers, readiness scores, about 25–50 new contacts a day. CuciNow is **B2B with high deal values and quote-based pricing**. Its customers are corporate offices, hotels, event organisers and universities. So the priorities are:

1. **Never lose an enquiry.** All channels go into one inbox, and every new contact gets a card automatically.
2. **Track the site-visit → quotation pipeline**, with deal value in RM and the visit date and time.
3. **Follow up on quotations that went quiet** (similar to Murpati's "Lead Recovery").
4. **Team handling**: assign leads to staff and track first-reply time.
5. Blasting is **secondary**. It is used for re-engaging past clients, such as offering a monthly office cleaning contract.

### Features we borrow from Murpati

| Murpati feature | Our version | Phase |
|---|---|---|
| Pipeline board, cards with deal value | Kanban with RM totals per column | 1 |
| Unified inbox | WA + IG + Threads + TikTok + web form | 1–3 |
| Auto-reply (keyword / out-of-hours / first message) | Same 3 trigger types, 8-hour cooldown **persisted in Redis** (Murpati's resets on restart) | 1 |
| WA label moves card | WA Business label ↔ stage mapping | 2 |
| Morning report on WhatsApp | Daily 8:30am MYT summary sent to the owner | 2 |
| Lead temperature (AI) | Cold/warm/hot from the chat, using Claude | 3 |
| Lead recovery (AI drafts follow-ups, approval first) | "Quiet quotations" queue with AI drafts | 3 |
| Lead rotation and first-reply stats | Round-robin assignment, SLA timers | 2 |
| Custom-mode blast pacing | Daily cap, random 60–180s gap, pause every 25, sending hours | 2 |
| Device readiness score | Simple health score per WA device | 3 |
| Device warmer / global pool | **Not built.** Out of scope; ethically and operationally risky. | — |

## 3. Reference: WA-AKG (github.com/mrifqidaffaaditya/WA-AKG)

An MIT-licensed, self-hosted WhatsApp gateway: Next.js 16, Baileys 7.0.0-rc, Prisma with MySQL, socket.io and node-cron.

**What's useful:** multi-session QR pairing, Baileys auth state stored in the DB (`AuthState`), a REST API for sending messages, labels and groups, HMAC-signed webhooks with delivery logs, an auto-reply model, and a broadcast log with per-recipient status.

**Concerns:**
- Baileys is a release candidate.
- No job queue (node-cron runs in-process).
- `prisma db push` instead of migrations.
- Many status columns are plain strings rather than enums.
- Debug files are committed at the repo root, and a refactor is in progress.
- API keys are stored in plain text.
- Media lives on local disk.

**Decision:** we **do not fork it as our CRM**. We use it in one of two ways. See BACKEND.md §3.
- **Option A (fast start):** run WA-AKG unchanged as a separate *WhatsApp gateway* container. Our CRM talks to it through its REST API and webhooks.
- **Option B (target):** write our own small Baileys worker that copies WA-AKG's session and auth-state patterns.

Both sit behind the same `ChannelAdapter` interface, so switching from A to B, or to the official Cloud API, does not touch the CRM code.

## 4. Risks you must accept before building

| Risk | Impact | Mitigation |
|---|---|---|
| **Unofficial WhatsApp breaks WhatsApp's Terms of Service** | Main business number +60 11-1242 8593 could be **restricted or banned** | Use the main line mainly for *replying to inbound* chats (low risk). Run any blasts from a **second number** or the official API. Pace sends strictly. |
| Baileys breaks when WhatsApp changes its protocol | Inbox goes down until the library is updated | Pin the version, run a health check, alert on disconnect. Keep the adapter swappable to the official API. |
| Instagram / Threads / TikTok need Meta and TikTok app review | Delay of weeks | Start app review in Phase 1 even though the integration lands in Phase 2–3 |
| TikTok DM API access is limited | TikTok DMs may not be possible | Treat TikTok as comments-first. Verify Business Messaging eligibility for Malaysia. |
| PDPA 2010 (Malaysia, amended 2024) | Fines for unsolicited marketing or poor data handling | Opt-out keyword ("STOP"), consent flag on contacts, encryption at rest, audit log |

## 5. Phased roadmap

| Phase | Scope | Exit criteria |
|---|---|---|
| **1 — Core** (about 3–4 weeks) | Auth and team, WA unofficial inbox, kanban pipeline, contacts, web form intake, auto-reply, realtime | Staff handle all WA enquiries in the app. Every lead is on the board. |
| **2 — Omnichannel** | Instagram DMs and comments, Threads replies, lead rotation, SLA, WA labels ↔ stages, morning report, paced campaigns | IG and Threads conversations appear in the same inbox and board |
| **3 — Intelligence** | TikTok, AI lead temperature, quiet-quotation recovery, quotation PDF, reports, device health | Owner gets a daily AI follow-up list |

## 6. Document map

- [BACKEND.md](BACKEND.md): architecture, stack, data model, channel adapters, queues, API, webhooks, security, deployment
- [FRONTEND.md](FRONTEND.md): routes, screens, kanban design, inbox, state management, realtime, components
- [DEPLOY-GCP.md](DEPLOY-GCP.md): step-by-step guide to deploying on a Google Cloud VM, with DNS in cPanel, HTTPS and backups
