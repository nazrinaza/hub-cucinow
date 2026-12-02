import { z } from "zod";

export const QuickReplyBody = z.object({
  shortcut: z
    .string()
    .trim()
    .toLowerCase()
    .transform((s) => s.replace(/^\//, ""))
    .pipe(z.string().regex(/^[a-z0-9-]{1,30}$/, "Shortcut: letters, numbers and dashes only (max 30)")),
  title: z.string().trim().min(1).max(80),
  body: z.string().trim().min(1).max(4096),
});

export const quickReplySelect = { id: true, shortcut: true, title: true, body: true } as const;
