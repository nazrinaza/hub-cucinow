-- Automatic WhatsApp reply to website "Book a free site visit" forms.
-- Edit it in Settings › Quick replies (/borang); delete it to switch the auto-reply off.
INSERT INTO "QuickReply" ("id", "shortcut", "title", "body", "updatedAt") VALUES
  ('qr_starter_borang', 'borang', 'Auto-reply to website form', E'Hai {name}! Terima kasih kerana menempah lawatan tapak percuma dengan CuciNow 🧽\nPasukan kami akan menghubungi anda tidak lama lagi untuk mengesahkan tarikh dan masa.\n\nHi {name}! Thanks for booking a free site visit with CuciNow. Our team will contact you shortly to confirm the date and time.', CURRENT_TIMESTAMP)
ON CONFLICT ("shortcut") DO NOTHING;
