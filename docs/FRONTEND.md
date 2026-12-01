# CuciNow CRM — Frontend Documentation

> Status: Design (pre-build) · See also [README.md](README.md), [BACKEND.md](BACKEND.md)

## 1. Goals

- **The kanban board is the home screen.** Staff should see "who needs action" at a glance.
- **Mobile-first PWA.** Sales staff are usually on site visits and use the app on a phone.
- **Live updates.** A new WhatsApp message appears on the board and in the inbox without a refresh.
- Bilingual **English / Bahasa Melayu** UI.

## 2. Stack

| Concern | Choice |
|---|---|
| Framework | Next.js 16 App Router, React 19, TypeScript |
| UI | Tailwind CSS 4 + shadcn/ui (Radix) + lucide-react icons |
| Server state | TanStack Query v5. Socket events update or invalidate the cache. |
| Client/UI state | Zustand: open drawers, selected conversation, board filters |
| Drag & drop | **dnd-kit** (`@dnd-kit/core` + `@dnd-kit/sortable`). Supports touch and keyboard, and is accessible. |
| Long lists | `react-virtuoso`, for chat threads and inbox lists (same as WA-AKG) |
| Forms | react-hook-form + zod (schemas from `packages/shared`) |
| Realtime | socket.io-client |
| i18n | next-intl (`en`, `ms`) |
| Dates | date-fns + `date-fns-tz` (Asia/Kuala_Lumpur) |
| Charts | recharts |
| PWA | `@serwist/next`, with web push for new-lead notifications |

## 3. Routes

```
/login
/(app)/board                  Kanban pipeline (default landing)
/(app)/board?deal=:id         Deal drawer opened over the board
/(app)/inbox                  Unified inbox (list + thread, 3-pane on desktop)
/(app)/inbox/:conversationId
/(app)/contacts               Table with search, tags, import/export
/(app)/contacts/:id           Profile: identities, deals, timeline
/(app)/tasks                  My tasks / site visits calendar
/(app)/campaigns              List, /new wizard, /:id stats          (Phase 2)
/(app)/reports                Funnel, sources, agent first-reply   (Phase 2)
/(app)/settings/channels      Connect WA (QR), Instagram, Threads, TikTok
/(app)/settings/pipeline      Stages: rename, reorder, colour, SLA, WA label
/(app)/settings/auto-replies
/(app)/settings/quick-replies
/(app)/settings/team          Users, roles, round-robin on/off
```

`middleware.ts` redirects to `/login` when there is no session. Settings pages also check the user's role on the server (OWNER/ADMIN).

## 4. Layout

```
Desktop ≥1024px
┌──────┬─────────────────────────────────────────────────────────────┐
│ Nav  │ Top bar: search ⌘K · channel status dots · notifications · me │
│ rail ├─────────────────────────────────────────────────────────────┤
│ Board│                                                             │
│ Inbox│                    page content                             │
│ ...  │                                                             │
└──────┴─────────────────────────────────────────────────────────────┘
Mobile <768px: bottom tab bar (Board · Inbox · Tasks · More), full-screen pages, drawers become sheets.
```

**Channel status dots:** WA is green when `CONNECTED`, amber while reconnecting, and red when `LOGGED_OUT` (clicking a red dot opens the re-scan QR dialog). Shown on every page, because a disconnected WhatsApp means lost leads.

## 5. Kanban board (`/board`)

```
┌ Filters: [Owner ▾] [Channel ▾] [Temperature ▾] [Search…]          [+ New lead] ┐
├──────────────┬──────────────┬──────────────┬──────────────┬────────────────┤
│ Enquiry   12 │ Visit booked │ Visited    3 │ Quoted     7 │ Won         4  │
│ RM —         │ 5 · RM 0     │ RM 0         │ RM 48,200    │ RM 31,500      │
│┌────────────┐│              │              │┌────────────┐│                │
││🟢 WA  2h ⚠ ││              │              ││📷 IG  4d 🔥││                │
││Hotel Seri  ││              │              ││UiTM Hall   ││                │
││Ballroom·Deep│              │              ││RM 12,000   ││                │
││👤 Aina     ││              │              ││👤 Hafiz    ││                │
│└────────────┘│              │              │└────────────┘│                │
```

### Deal card (`<DealCard>`)
- Channel icon: WA, IG, Threads, TikTok or Web form.
- Time since the last inbound message. A ⚠ appears when the customer is waiting and the last message was inbound with no reply.
- Title: company or contact name.
- Space type · clean type chips.
- Value in RM: the quote amount, or the estimate.
- Owner avatar.
- Temperature badge (Phase 3).
- A red border when the card is past the stage's SLA.
- Site-visit date pill (📅 Wed 10:00).
- **Click** opens the Deal drawer. **Long-press on mobile** starts a drag. A **"Move to…" menu** is the fallback on small screens.

### Column header
- Stage name, card count and **RM total**.
- WON/LOST columns are collapsed by default. They show only the last 30 days unless filtered.

### Drag-and-drop behaviour
1. `onDragEnd` reads the target column and the neighbouring cards.
2. **Optimistic update**: move the card in the TanStack Query cache right away.
3. `POST /deals/:id/move { toStageId, beforeDealId, afterDealId }`. The server computes the `rank` (LexoRank).
4. On error, roll back the cache and show a toast.
5. Moving to **LOST** opens a modal that requires a lost reason. Moving to **Quoted** asks for the quote amount if it is empty.
6. Other users' moves arrive as the `deal.moved` socket event and are applied to the cache with a 300ms highlight animation.
   - If the user is mid-drag, remote updates are queued until the drop.

### Performance
- The board query returns at most 50 cards per column, with "Load more" in each column.
- Columns are virtualised once they hold more than 100 cards.

## 6. Deal drawer (`<DealDrawer>`)

Right-side sheet on desktop, full-screen on mobile. Tabs:

1. **Overview**: editable fields (title, value, space type, clean types, site address with a Google Maps link, site visit date/time, quote amount and date, owner, stage), and a contact card with every channel identity.
2. **Chat**: the linked conversation(s), embedded. You can reply from here with the same `<Composer>` as the inbox.
3. **Timeline**: DealEvents (stage moves, notes, assignments) mixed with key messages.
4. **Tasks**: site visit and follow-up tasks, with checkboxes and due dates.

Quick actions:
- 📅 Book site visit: creates a Task and moves the card to "Visit booked".
- 💬 Send quick reply.
- 📄 Mark quoted.
- ✅ Won / ❌ Lost.

## 7. Unified inbox (`/inbox`)

Three panes on desktop: **conversation list | thread | contact & deal side panel**.

- **List filters:** Mine, Unassigned, All, Waiting for reply, and filters by channel. Each row shows the channel icon, name, last message preview, time, unread badge and assignee.
- **Thread** (`<ChatThread>`):
  - virtualised, newest at the bottom, infinite scroll upward
  - day separators
  - bubble status ticks (queued ⏱, sent ✓, delivered ✓✓, read in blue ✓✓, failed ⚠ with Retry)
  - images, video, documents and voice notes rendered inline
- **Threads and TikTok comments** are `PUBLIC_THREAD` conversations. They show the original post card at the top and a "Public reply" warning banner on the composer.
- **Composer** (`<Composer>`):
  - text area; `/` opens the quick reply picker
  - attach (presigned upload to R2), emoji
  - **Enter sends, Shift+Enter adds a new line**
  - the composer is disabled with a reason when `canSendNow` is false, e.g. "Instagram 24h window closed" or "Outside sending hours: queued until 9:00"
- **Assign / close / snooze** in the thread header. "Create deal" appears if no deal exists.

## 8. Channels settings (`/settings/channels`)

- **WhatsApp (unofficial)**:
  1. "Link device" calls `POST /channels/:id/connect`.
  2. A dialog shows the QR code (`qrcode.react`), which refreshes from the `channel.qr` socket event about every 20s.
  3. A step guide reads: *WhatsApp › Linked devices › Link a device*.
  4. The dialog closes on `channel.status = CONNECTED`.
  - Shows a **⚠ risk notice**: "Unofficial connection — may be restricted by WhatsApp. Don't use for cold blasts."
  - Per-channel settings: sending hours, daily new-contact cap, gap range.
- **Instagram / Threads / TikTok**: a "Connect" button starts the OAuth redirect. The callback returns to this page with a success toast. Each card shows the connected account handle, token expiry, and a Reconnect button.
- **Web form**: shows the webhook URL and secret to paste into the cucinow.co form handler.

## 9. Campaigns wizard (Phase 2)

Four steps:
1. **Audience**: filter by tags, stage or WA label. Shows a live count. Opted-out contacts are excluded automatically.
2. **Message**: spin text editor with a preview of 3 random variants, merge fields `{{name}}` and `{{company}}`, and an optional attachment.
3. **Pacing**: channel, daily cap, gap range and sending window. Shows the calculated ETA ("~4 days at 25/day").
4. **Review & start**.

The stats page shows a progress bar, sent/failed/skipped counts, a recipient table, and Pause and Cancel buttons.

## 10. Data fetching & realtime pattern

```ts
// One socket per tab, joined to org + user rooms after auth.
socket.on("deal.moved", (e) =>
  queryClient.setQueryData(["board", e.pipelineId], (b) => applyMove(b, e)));
socket.on("message.created", (m) => {
  queryClient.setQueryData(["messages", m.conversationId], (p) => appendMessage(p, m));
  queryClient.invalidateQueries({ queryKey: ["conversations"] }); // reorder list
});
socket.on("connect", () => queryClient.invalidateQueries()); // resync after reconnect
```

- Query keys:
  - `["board", pipelineId, filters]`
  - `["conversations", filters]`
  - `["messages", conversationId]`
  - `["deal", id]`
  - `["channels"]`
- Outgoing messages are inserted optimistically with a temporary id and `QUEUED` status. They are reconciled with the server id on the `message.created` / `message.status` events.

## 11. Component inventory

```
components/
├─ layout/       AppShell, NavRail, BottomTabs, TopBar, ChannelStatusDots, CommandPalette
├─ board/        Board, StageColumn, DealCard, DealDrawer, MoveToMenu, LostReasonDialog, BoardFilters
├─ inbox/        ConversationList, ConversationRow, ChatThread, MessageBubble, MediaPreview,
│                Composer, QuickReplyPicker, WindowBanner, AssignMenu
├─ contacts/     ContactTable, ContactProfile, IdentityList, MergeDialog, ImportDialog
├─ channels/     ChannelCard, WaQrDialog, OAuthConnectButton, PacingSettingsForm
├─ campaigns/    CampaignWizard, SpinTextEditor, AudienceBuilder, CampaignStats
├─ settings/     StageEditor (sortable), AutoReplyRuleForm, QuickReplyForm, TeamTable
└─ ui/           shadcn primitives (Button, Sheet, Dialog, Badge, Tabs, Toast, …)
```

## 12. Accessibility & UX rules

- Keyboard drag on the board uses dnd-kit's keyboard sensor: space to pick up, arrows to move, space to drop. Every drag also has the "Move to…" menu as a non-drag equivalent.
- Colour is never the only signal. SLA breach shows both a red border and a ⚠ icon with a tooltip.
- Touch targets are at least 44px. On mobile, drags start after a 250ms long-press so scrolling still works.
- Empty states teach the user. An empty board says "Connect WhatsApp to start receiving leads →".
- Currency is formatted with `Intl.NumberFormat("ms-MY", { style: "currency", currency: "MYR" })`.

## 13. Testing

- Unit tests: Vitest for `applyMove`, rank helpers and spin-text expansion.
- Component tests: Testing Library for DealCard, Composer disabled states and the WaQrDialog flow.
- E2E: Playwright.
  - login → connect a mock channel → inbound webhook → card appears → drag to "Quoted" → reload and the card persists.
  - Socket events are mocked with a test server.
