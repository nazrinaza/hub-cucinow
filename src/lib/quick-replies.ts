// Client-safe helpers for quick replies (no server imports).

/** First word of the contact's WhatsApp name: "Aisyah binti Rahman" → "Aisyah". */
export function firstName(name: string | null | undefined) {
  return name?.trim().split(/\s+/)[0] ?? "";
}

/**
 * Fill {name} and {agent}. When a value is unknown, drop the placeholder together with
 * the space before it, so "Hai {name}!" becomes "Hai!" rather than "Hai !".
 */
export function fillTemplate(body: string, vars: { name?: string; agent?: string }) {
  return body.replace(/(\s?)\{(name|agent)\}/g, (_m, space: string, key: "name" | "agent") => {
    const v = vars[key]?.trim();
    return v ? space + v : "";
  });
}
