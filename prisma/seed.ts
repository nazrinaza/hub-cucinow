// Seeds the default sales pipeline (from CuciNow's published flow) and the owner account.
// Run: npm run db:seed   (safe to re-run)
import { PrismaClient, StageKind } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

// Proposed default — edit freely in the DB/settings later (docs/BACKEND.md §7).
const STAGES: { name: string; kind: StageKind; color: string; slaHours?: number }[] = [
  { name: "New enquiry", kind: "OPEN", color: "#3b82f6", slaHours: 2 },
  { name: "Site visit booked", kind: "OPEN", color: "#8b5cf6", slaHours: 72 },
  { name: "Site visited", kind: "OPEN", color: "#06b6d4", slaHours: 48 },
  { name: "Quotation sent", kind: "OPEN", color: "#f59e0b", slaHours: 72 },
  { name: "Won", kind: "WON", color: "#22c55e" },
  { name: "Job done", kind: "DONE", color: "#14b8a6" },
  { name: "Lost", kind: "LOST", color: "#ef4444" },
];

async function main() {
  let pipeline = await prisma.pipeline.findFirst({ where: { isDefault: true } });
  if (!pipeline) {
    pipeline = await prisma.pipeline.create({
      data: {
        name: "Sales",
        isDefault: true,
        stages: { create: STAGES.map((s, i) => ({ ...s, position: i })) },
      },
    });
    console.log("Created pipeline 'Sales' with", STAGES.length, "stages");
  }

  const email = process.env.SEED_OWNER_EMAIL;
  const password = process.env.SEED_OWNER_PASSWORD;
  if (email && password) {
    await prisma.user.upsert({
      where: { email },
      update: {},
      create: { email, name: "Owner", role: "OWNER", passwordHash: await bcrypt.hash(password, 12) },
    });
    console.log("Owner account ready:", email);
  } else {
    console.log("Skip owner: set SEED_OWNER_EMAIL and SEED_OWNER_PASSWORD");
  }
}

main().finally(() => prisma.$disconnect());
