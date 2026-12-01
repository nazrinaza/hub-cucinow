# CuciNow CRM

A WhatsApp inbox and kanban sales pipeline for CuciNow.co. Design docs: [docs/](docs/README.md).

**Phase 1 (this code):** staff login, a WhatsApp connection by QR code (through WA-AKG), a live inbox with paced replies, a kanban board (drag cards between stages, RM totals, overdue flags, "customer waiting" badge), deal details, and website-form leads.

## How it fits together

```
browser ──HTTPS──► Caddy ─► web (Next.js 16 + socket.io, server.ts)
                               │  writes jobs            ▲ live events (Redis)
                               ▼                         │
                         Redis (BullMQ) ◄──────────► worker (worker/index.ts)
                               │                         │ send / status
                         Postgres (Prisma)          wa-gateway (WA-AKG) ⇄ WhatsApp
                                                         │
                         POST /api/webhooks/wa-akg ◄─────┘ (HMAC-signed)
```

## Run on a server (production)

Full click-by-click guide for Google Cloud: [docs/DEPLOY-GCP.md](docs/DEPLOY-GCP.md). Short version:

```bash
cp .env.example .env    # fill everything in (see notes below)
docker compose up -d --build
docker compose exec web npm run db:seed     # default pipeline + owner login
```

Add these extra `.env` keys, which docker compose reads:

```
DOMAIN=crm.cucinow.co
POSTGRES_PASSWORD=...
WA_DB_PASSWORD=...
WA_AUTH_SECRET=...        # openssl rand -base64 32
WA_ADMIN_EMAIL=...
WA_ADMIN_PASSWORD=...
```

Then:
1. Open the WA-AKG dashboard through an SSH tunnel: `ssh -L 3001:localhost:3001 <server>`, then go to http://localhost:3001. Create an **API key** there and put it in `WA_AKG_API_KEY`. Run `docker compose up -d` again.
2. Log in to the CRM at `https://$DOMAIN`. Go to **Channels › + Add WhatsApp › Link device** and scan the QR code with the business phone.

> WA-AKG only sends webhooks to **public HTTPS** URLs, so incoming messages only arrive once the CRM is deployed under a domain (`APP_URL=https://…`).

## Run locally (development)

You need Postgres 16 and Redis 7, for example from Docker Desktop: `docker compose up -d postgres redis`.

```bash
npm install
cp .env.example .env          # DATABASE_URL, REDIS_URL, SESSION_PASSWORD, SEED_OWNER_*
npm run db:migrate            # create tables
npm run db:seed
npm run dev                   # web on http://localhost:3000
npm run worker                # second terminal
```

## Website form → lead card

The cucinow.co form handler should send:

```http
POST https://crm.cucinow.co/api/webhooks/web-form
x-form-secret: <WEB_FORM_SECRET>
content-type: application/json

{"name":"Aina","phone":"012-345 6789","company":"Hotel Seri","spaceType":"Hotel / ballroom","cleanType":"Deep clean","preferredAt":"2026-12-10T10:00:00+08:00"}
```

## Scripts

| Script | What it does |
|---|---|
| `npm run dev` / `start` | Web + socket.io (custom `server.ts`) |
| `npm run worker` | Queues: inbound webhooks, outbound sends (1 per 5s), channel health |
| `npm run db:migrate` / `db:deploy` / `db:seed` / `db:studio` | Prisma |
| `npm run typecheck` / `lint` / `build` | Checks |
