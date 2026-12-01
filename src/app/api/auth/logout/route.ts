import { json, route } from "@/server/http";
import { getSession } from "@/server/session";

export const POST = route(async () => {
  (await getSession()).destroy();
  return json({ ok: true });
});
