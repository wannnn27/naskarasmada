CREATE TABLE "PendingDownload" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "letterId" TEXT NOT NULL REFERENCES "Letter"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "format" "ArchiveFormat" NOT NULL,
    "filename" VARCHAR(255) NOT NULL,
    "content" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "PendingDownload_letterId_format_key" ON "PendingDownload"("letterId", "format");
CREATE INDEX "PendingDownload_createdAt_idx" ON "PendingDownload"("createdAt");
