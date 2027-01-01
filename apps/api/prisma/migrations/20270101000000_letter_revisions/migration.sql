ALTER TABLE "Letter" ADD COLUMN "revisionOfId" TEXT;
CREATE INDEX "Letter_revisionOfId_idx" ON "Letter"("revisionOfId");
ALTER TABLE "Letter" ADD CONSTRAINT "Letter_revisionOfId_fkey"
  FOREIGN KEY ("revisionOfId") REFERENCES "Letter"("id") ON DELETE SET NULL ON UPDATE CASCADE;
