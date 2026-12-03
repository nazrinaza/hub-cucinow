// API response shapes shared by server routes and client components (no server imports here).

export type StageKind = "OPEN" | "WON" | "LOST" | "DONE";
export type ChannelType = "WHATSAPP_UNOFFICIAL" | "WHATSAPP_CLOUD" | "INSTAGRAM" | "THREADS" | "TIKTOK" | "WEB_FORM";

export type BoardDeal = {
  id: string;
  stageId: string;
  rank: string;
  title: string;
  valueRm: number | null;
  quoteAmountRm: number | null;
  source: string;
  spaceType: string | null;
  cleanTypes: string[];
  siteVisitAt: string | null;
  stageEnteredAt: string;
  owner: { id: string; name: string } | null;
  contact: { id: string; name: string | null; phone: string | null; company: string | null };
  conversationId: string | null;
  waitingSince: string | null; // last inbound with no reply after it
};

export type BoardStage = {
  id: string;
  name: string;
  color: string;
  kind: StageKind;
  slaHours: number | null;
  totalRm: number;
  deals: BoardDeal[];
};

export type Board = { pipelineId: string; stages: BoardStage[] };

export type ConversationRow = {
  id: string;
  channel: { id: string; type: ChannelType; name: string };
  contact: { id: string; name: string | null; phone: string | null };
  assignee: { id: string; name: string } | null;
  status: "OPEN" | "SNOOZED" | "CLOSED";
  unreadCount: number;
  lastMessageText: string | null;
  lastMessageAt: string | null;
  waiting: boolean;
  /** Customer's last message time while it still has no reply after it. */
  waitingSince: string | null;
};

export type ChatMessage = {
  id: string;
  direction: "IN" | "OUT";
  kind: string;
  text: string | null;
  mediaUrl: string | null;
  status: "QUEUED" | "SENT" | "DELIVERED" | "READ" | "FAILED";
  error: string | null;
  createdAt: string;
  sentBy: { name: string } | null;
  /** Sent by the hub itself (e.g. website-form confirmation), not typed by staff. */
  isAutomated: boolean;
};

export type ConversationDetail = ConversationRow & {
  messages: ChatMessage[];
  dealId: string | null;
};

export type ChannelRow = {
  id: string;
  type: ChannelType;
  name: string;
  status: "PENDING" | "CONNECTED" | "DISCONNECTED" | "LOGGED_OUT" | "ERROR";
  displayId: string | null;
};

export type QuickReply = { id: string; shortcut: string; title: string; body: string };

export type Role = "OWNER" | "ADMIN" | "AGENT";
export type TeamMember = { id: string; name: string; email: string; role: Role; isActive: boolean; createdAt: string };
