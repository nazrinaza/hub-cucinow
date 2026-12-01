import { Suspense } from "react";
import { InboxView } from "@/components/inbox/inbox-view";

export const metadata = { title: "Inbox · CuciNow CRM" };

export default function InboxPage() {
  // useSearchParams() in InboxView needs a Suspense boundary.
  return (
    <Suspense fallback={<p className="p-6 text-slate-500">Loading…</p>}>
      <InboxView />
    </Suspense>
  );
}
