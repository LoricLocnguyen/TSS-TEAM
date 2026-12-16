-- Vòng 2: Kanban nội dung + lịch nội dung + log đổi cột.
ALTER TABLE "ContentEntry" ALTER COLUMN "status" SET DEFAULT 'IDEA';
ALTER TABLE "ContentEntry" ADD COLUMN IF NOT EXISTS "scheduledAt" TIMESTAMP(3);
ALTER TABLE "ContentEntry" ADD COLUMN IF NOT EXISTS "pillar" TEXT;
ALTER TABLE "ContentEntry" ADD COLUMN IF NOT EXISTS "ownerAgentId" TEXT;
ALTER TABLE "ContentEntry" ADD COLUMN IF NOT EXISTS "media" JSONB;
ALTER TABLE "ContentEntry" ADD COLUMN IF NOT EXISTS "verification" JSONB;
ALTER TABLE "ContentEntry" ADD COLUMN IF NOT EXISTS "critique" JSONB;
ALTER TABLE "ContentEntry" ADD COLUMN IF NOT EXISTS "approvalStatus" TEXT;
ALTER TABLE "ContentEntry" ADD COLUMN IF NOT EXISTS "dataSource" TEXT DEFAULT 'manual';
ALTER TABLE "ContentEntry" ADD COLUMN IF NOT EXISTS "publishedAt" TIMESTAMP(3);
ALTER TABLE "ContentEntry" ADD COLUMN IF NOT EXISTS "publishedMode" TEXT;
ALTER TABLE "ContentEntry" ADD COLUMN IF NOT EXISTS "publishedBy" TEXT;
ALTER TABLE "ContentEntry" ADD COLUMN IF NOT EXISTS "publishedNote" TEXT;
ALTER TABLE "ContentEntry" ADD COLUMN IF NOT EXISTS "metricsNote" TEXT;
ALTER TABLE "ContentEntry" ADD COLUMN IF NOT EXISTS "stableKey" TEXT;

-- Khóa ổn định cho dữ liệu cũ: chạy lại không nhân đôi thẻ.
UPDATE "ContentEntry" SET "stableKey" = 'legacy:entry:' || "id" WHERE "stableKey" IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "ContentEntry_stableKey_key" ON "ContentEntry"("stableKey");
CREATE INDEX IF NOT EXISTS "ContentEntry_status_scheduledAt_idx" ON "ContentEntry"("status", "scheduledAt");
CREATE INDEX IF NOT EXISTS "ContentEntry_ownerAgentId_idx" ON "ContentEntry"("ownerAgentId");
CREATE INDEX IF NOT EXISTS "ContentEntry_channel_idx" ON "ContentEntry"("channel");
CREATE INDEX IF NOT EXISTS "ContentEntry_pillar_idx" ON "ContentEntry"("pillar");

CREATE TABLE IF NOT EXISTS "ContentColumnLog" (
  "id" TEXT NOT NULL,
  "entryId" TEXT NOT NULL,
  "fromStatus" TEXT,
  "toStatus" TEXT NOT NULL,
  "actorId" TEXT,
  "actorRole" TEXT,
  "note" TEXT,
  "isDemo" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ContentColumnLog_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "ContentColumnLog_entryId_createdAt_idx" ON "ContentColumnLog"("entryId", "createdAt");
DO $$ BEGIN
  ALTER TABLE "ContentColumnLog" ADD CONSTRAINT "ContentColumnLog_entryId_fkey"
    FOREIGN KEY ("entryId") REFERENCES "ContentEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
