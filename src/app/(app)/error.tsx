"use client";

import { useEffect } from "react";

// Shown instead of Next's blank "This page couldn't load" when a page crashes.
// Keeps the nav usable and shows the real error so it can be reported.
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("[ui]", error);
  }, [error]);

  return (
    <div className="grid h-full place-items-center p-6">
      <div className="w-full max-w-md rounded-2xl border border-cocoa/10 bg-white p-5 shadow-sm">
        <h1 className="font-semibold">Something broke on this page</h1>
        <p className="mt-1 text-sm text-cocoa-soft">Send this to whoever maintains the CRM:</p>
        <pre className="mt-3 max-h-48 overflow-auto rounded-lg bg-cream p-3 text-xs whitespace-pre-wrap break-words">
          {error.message || "Unknown error"}
          {error.digest ? `\n(digest ${error.digest})` : ""}
        </pre>
        <div className="mt-4 flex gap-2">
          <button className="btn-primary" onClick={reset}>Try again</button>
          <button className="btn" onClick={() => location.reload()}>Reload</button>
        </div>
      </div>
    </div>
  );
}
