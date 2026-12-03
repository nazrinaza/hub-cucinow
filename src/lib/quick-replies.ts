// Client-safe helpers for quick replies (no server imports).

/**
 * Fill {name} (the customer's full name, as typed or as on WhatsApp), {agent} and {message}
 * (the question a visitor typed on the website, only in the website auto-reply). When a value is unknown, drop the placeholder together with
 * the space before it, so "Hai {name}!" becomes "Hai!" rather than "Hai !".
 */
export function fillTemplate(body: string, vars: { name?: string; agent?: string; message?: string }) {
  return body.replace(/(\s?)\{(name|agent|message)\}/g, (_m, space: string, key: "name" | "agent" | "message") => {
    const v = vars[key]?.trim();
    return v ? space + v : "";
  });
}
