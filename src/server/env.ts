// Read env vars lazily so `next build` works without a full .env.
function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env var ${name} (see .env.example)`);
  return v;
}

export const env = {
  get databaseUrl() { return required("DATABASE_URL"); },
  get redisUrl() { return process.env.REDIS_URL ?? "redis://localhost:6379"; },
  get sessionPassword() {
    const v = required("SESSION_PASSWORD");
    if (v.length < 32) throw new Error("SESSION_PASSWORD must be at least 32 characters");
    return v;
  },
  get appUrl() { return (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, ""); },
  get waAkgUrl() { return required("WA_AKG_URL").replace(/\/$/, ""); },
  get waAkgApiKey() { return required("WA_AKG_API_KEY"); },
  get waAkgWebhookSecret() { return required("WA_AKG_WEBHOOK_SECRET"); },
  get webFormSecret() { return required("WEB_FORM_SECRET"); },
  isProd: process.env.NODE_ENV === "production",
};
