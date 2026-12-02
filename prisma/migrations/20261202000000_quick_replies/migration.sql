-- CreateTable
CREATE TABLE "QuickReply" (
    "id" TEXT NOT NULL,
    "shortcut" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "QuickReply_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "QuickReply_shortcut_key" ON "QuickReply"("shortcut");

-- AddForeignKey
ALTER TABLE "QuickReply" ADD CONSTRAINT "QuickReply_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Starter replies (edit or delete them in Settings › Quick replies)
INSERT INTO "QuickReply" ("id", "shortcut", "title", "body", "updatedAt") VALUES
  ('qr_starter_hai', 'hai', 'Salam / greeting (BM)', E'Hai {name}! Terima kasih kerana menghubungi CuciNow 🧽\nSaya {agent}. Boleh kongsikan jenis premis, anggaran saiz (kaki persegi) dan lokasi? Kami akan sediakan sebut harga secepat mungkin.', CURRENT_TIMESTAMP),
  ('qr_starter_hi', 'hi', 'Greeting (EN)', E'Hi {name}! Thanks for contacting CuciNow 🧽\nI''m {agent}. Could you share your premise type, approximate size (sq ft) and location? We''ll prepare a quotation for you as soon as possible.', CURRENT_TIMESTAMP),
  ('qr_starter_visit', 'lawatan', 'Site visit (BM)', E'Untuk sebut harga yang tepat, kami cadangkan lawatan tapak (percuma). Bila masa yang sesuai untuk {name}?', CURRENT_TIMESTAMP),
  ('qr_starter_thanks', 'terima', 'Thank you (BM/EN)', E'Terima kasih {name}! 🙏 Thank you for choosing CuciNow.', CURRENT_TIMESTAMP);
