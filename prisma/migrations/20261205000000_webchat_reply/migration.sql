-- Automatic WhatsApp reply to the "WhatsApp us" popup on the website (public/widget.js).
-- Edit it in Settings › Quick replies (/webchat); delete it to switch the auto-reply off.
INSERT INTO "QuickReply" ("id", "shortcut", "title", "body", "updatedAt") VALUES
  ('qr_starter_webchat', 'webchat', 'Auto-reply to website WhatsApp popup', E'Hai {name}! Terima kasih kerana menghubungi CuciNow melalui laman web kami 🧽\nKami telah menerima mesej anda:\n"{message}"\n\nPasukan kami akan membalas di sini sebentar lagi.\n\nHi {name}! Thanks for contacting CuciNow through our website. We''ve received your message and our team will reply here shortly.', CURRENT_TIMESTAMP)
ON CONFLICT ("shortcut") DO NOTHING;
