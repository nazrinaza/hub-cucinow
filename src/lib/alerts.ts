// Browser alerts for new customer messages: a chime, a desktop notification and a "(3)" tab title.
// Everything here is per browser (localStorage), so each staff member chooses for their own device.

export type InboundEvent = {
  conversationId: string;
  inbound?: { from: string; preview: string; assigneeId: string | null };
};
export type Me = { id: string; role: "OWNER" | "ADMIN" | "AGENT" };
export type AlertContext = {
  me: Me | undefined;
  /** Conversation open in this tab (?c=…), if any. */
  viewingId: string | null;
  /** false when the tab is in the background or the window is minimised. */
  tabVisible: boolean;
};

/**
 * Decide how loudly to tell this staff member about a new customer message.
 * sound = play the chime, notify = show a desktop notification.
 */
export function decideAlert(e: InboundEvent, ctx: AlertContext): { sound: boolean; notify: boolean } {
  if (!e.inbound) return { sound: false, notify: false }; // our own outgoing messages
  const { assigneeId } = e.inbound;
  // Unassigned chats alert everyone: anyone could pick them up. Assigned chats alert only their owner.
  // While the profile is still loading (me undefined), alert rather than risk a missed customer.
  const mine = !assigneeId || !ctx.me || assigneeId === ctx.me.id;
  if (!mine) return { sound: false, notify: false };
  // Already reading this exact chat with the tab in front: the message appears on screen anyway.
  if (ctx.tabVisible && ctx.viewingId === e.conversationId) return { sound: false, notify: false };
  return { sound: true, notify: !ctx.tabVisible };
}

const SOUND_KEY = "crm.alerts.sound";

export function soundEnabled() {
  return typeof localStorage === "undefined" || localStorage.getItem(SOUND_KEY) !== "off";
}
export function setSoundEnabled(on: boolean) {
  localStorage.setItem(SOUND_KEY, on ? "on" : "off");
}

let audio: AudioContext | null = null;

/** Browsers only allow sound after the user has clicked the page once; call this from any click. */
export function unlockAudio() {
  audio ??= new AudioContext();
  if (audio.state === "suspended") void audio.resume();
}

/** Two short rising tones, made in code so there's no sound file to load. */
export function playChime() {
  if (!audio || audio.state !== "running") return;
  const now = audio.currentTime;
  [880, 1320].forEach((freq, i) => {
    const osc = audio!.createOscillator();
    const gain = audio!.createGain();
    osc.frequency.value = freq;
    const t = now + i * 0.15;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.2, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    osc.connect(gain).connect(audio!.destination);
    osc.start(t);
    osc.stop(t + 0.32);
  });
}

export function notificationsSupported() {
  return typeof window !== "undefined" && "Notification" in window;
}

export function showNotification(title: string, body: string, onClick: () => void) {
  if (!notificationsSupported() || Notification.permission !== "granted") return;
  // Same tag per sender → a chatty customer replaces their notification instead of stacking 10.
  const n = new Notification(title, { body, tag: `crm-${title}`, icon: "/logo.png" });
  n.onclick = () => {
    window.focus();
    onClick();
    n.close();
  };
}

// "(3) CuciNow CRM" while the tab is in the background.
let unseen = 0;
let baseTitle = "";
export function bumpTabTitle() {
  if (!unseen) baseTitle = document.title.replace(/^\(\d+\) /, "");
  unseen++;
  document.title = `(${unseen}) ${baseTitle}`;
}
export function resetTabTitle() {
  if (!unseen) return;
  unseen = 0;
  document.title = baseTitle;
}
