-- CreateEnum
CREATE TYPE "Role" AS ENUM ('ADMIN', 'OPERATOR');

-- CreateEnum
CREATE TYPE "LetterCategory" AS ENUM ('GURU', 'MURID', 'UMUM');

-- CreateEnum
CREATE TYPE "SignerType" AS ENUM ('KEPSEK', 'PEMOHON', 'WALI');

-- CreateEnum
CREATE TYPE "PersonMode" AS ENUM ('NONE', 'SINGLE', 'MULTIPLE');

-- CreateEnum
CREATE TYPE "LetterStatus" AS ENUM ('RENDERING', 'GENERATED', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "RecipientKind" AS ENUM ('EMPLOYEE', 'STUDENT');

-- CreateEnum
CREATE TYPE "ArchiveFormat" AS ENUM ('DOCX', 'PDF');

-- CreateEnum
CREATE TYPE "TemplateVersionStatus" AS ENUM ('ACTIVE', 'ARCHIVED');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "username" VARCHAR(80) NOT NULL,
    "passwordHash" VARCHAR(255) NOT NULL,
    "role" "Role" NOT NULL DEFAULT 'OPERATOR',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "mustChangePassword" BOOLEAN NOT NULL DEFAULT false,
    "tokenVersion" INTEGER NOT NULL DEFAULT 0,
    "lastLoginAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Employee" (
    "id" TEXT NOT NULL,
    "nip" VARCHAR(32) NOT NULL,
    "nama" VARCHAR(200) NOT NULL,
    "jabatan" VARCHAR(200) NOT NULL,
    "golongan" VARCHAR(40),
    "ttl" VARCHAR(200),
    "statusPegawai" VARCHAR(60),
    "tmtGolongan" VARCHAR(60),
    "kedudukan" VARCHAR(120),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Employee_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Student" (
    "id" TEXT NOT NULL,
    "nis" VARCHAR(32) NOT NULL,
    "nisn" VARCHAR(32) NOT NULL,
    "nama" VARCHAR(200) NOT NULL,
    "kelas" VARCHAR(40) NOT NULL,
    "jenisKelamin" VARCHAR(20),
    "agama" VARCHAR(40),
    "mapelPilihan" VARCHAR(80),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Student_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ArchiveCode" (
    "kode" VARCHAR(40) NOT NULL,
    "keterangan" VARCHAR(300) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ArchiveCode_pkey" PRIMARY KEY ("kode")
);

-- CreateTable
CREATE TABLE "LetterTemplate" (
    "id" TEXT NOT NULL,
    "key" VARCHAR(50) NOT NULL,
    "label" VARCHAR(120) NOT NULL,
    "description" VARCHAR(300) NOT NULL,
    "category" "LetterCategory" NOT NULL,
    "signer" "SignerType" NOT NULL,
    "personMode" "PersonMode" NOT NULL DEFAULT 'SINGLE',
    "maxPeople" INTEGER,
    "icon" VARCHAR(40),
    "badge" VARCHAR(40),
    "defaultCode" VARCHAR(40) NOT NULL,
    "contextDefaults" JSONB,
    "isBuiltin" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "currentVersionId" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LetterTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LetterTemplateVersion" (
    "id" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "originalFilename" VARCHAR(255) NOT NULL,
    "originalMimeType" VARCHAR(120) NOT NULL,
    "originalSize" INTEGER NOT NULL,
    "originalSha256" VARCHAR(64) NOT NULL,
    "originalStorageKey" VARCHAR(500) NOT NULL,
    "compiledFilename" VARCHAR(255) NOT NULL,
    "compiledStorageKey" VARCHAR(500) NOT NULL,
    "compiledSha256" VARCHAR(64) NOT NULL,
    "fields" JSONB NOT NULL,
    "status" "TemplateVersionStatus" NOT NULL DEFAULT 'ACTIVE',
    "notes" VARCHAR(500),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LetterTemplateVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Letter" (
    "id" TEXT NOT NULL,
    "legacyRef" VARCHAR(80),
    "requestId" VARCHAR(64),
    "numberKey" VARCHAR(120),
    "letterNumber" VARCHAR(120),
    "status" "LetterStatus" NOT NULL DEFAULT 'RENDERING',
    "letterTypeKey" VARCHAR(50) NOT NULL,
    "letterTypeLabel" VARCHAR(120) NOT NULL,
    "category" "LetterCategory" NOT NULL,
    "templateId" TEXT,
    "templateVersionId" TEXT,
    "templateVersion" INTEGER,
    "templateSha256" VARCHAR(64),
    "archiveCode" VARCHAR(40) NOT NULL,
    "letterDate" DATE NOT NULL,
    "applicantName" VARCHAR(300) NOT NULL,
    "applicantIdentifier" VARCHAR(300),
    "purpose" VARCHAR(500),
    "payload" JSONB NOT NULL,
    "payloadSnapshot" JSONB NOT NULL,
    "templateSnapshot" JSONB,
    "payloadHash" VARCHAR(80) NOT NULL,
    "createdById" TEXT,
    "actorName" VARCHAR(80) NOT NULL,
    "actorRole" VARCHAR(20) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "generatedAt" TIMESTAMP(3),
    "failedAt" TIMESTAMP(3),
    "error" VARCHAR(1000),
    "cancelledAt" TIMESTAMP(3),
    "cancelledById" TEXT,
    "cancelledBy" VARCHAR(80),
    "cancelReason" VARCHAR(300),
    "primaryEmployeeId" TEXT,
    "primaryStudentId" TEXT,

    CONSTRAINT "Letter_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LetterRecipient" (
    "id" TEXT NOT NULL,
    "letterId" TEXT NOT NULL,
    "kind" "RecipientKind" NOT NULL,
    "employeeId" TEXT,
    "studentId" TEXT,
    "name" VARCHAR(200) NOT NULL,
    "identifier" VARCHAR(40) NOT NULL,
    "position" INTEGER NOT NULL,
    "snapshot" JSONB NOT NULL,

    CONSTRAINT "LetterRecipient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ArchiveFile" (
    "id" TEXT NOT NULL,
    "letterId" TEXT NOT NULL,
    "format" "ArchiveFormat" NOT NULL,
    "filename" VARCHAR(255) NOT NULL,
    "mimeType" VARCHAR(120) NOT NULL,
    "size" INTEGER NOT NULL,
    "sha256" VARCHAR(64) NOT NULL,
    "storageKey" VARCHAR(500) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ArchiveFile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NumberCounter" (
    "code" VARCHAR(40) NOT NULL,
    "year" INTEGER NOT NULL,
    "lastSeq" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NumberCounter_pkey" PRIMARY KEY ("code","year")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "actorId" TEXT,
    "actorName" VARCHAR(80) NOT NULL,
    "actorRole" VARCHAR(20) NOT NULL,
    "action" VARCHAR(80) NOT NULL,
    "entityType" VARCHAR(60) NOT NULL,
    "entityId" VARCHAR(80),
    "metadata" JSONB,
    "ipAddress" VARCHAR(64),
    "userAgent" VARCHAR(300),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");

-- CreateIndex
CREATE INDEX "User_role_active_idx" ON "User"("role", "active");

-- CreateIndex
CREATE UNIQUE INDEX "Employee_nip_key" ON "Employee"("nip");

-- CreateIndex
CREATE INDEX "Employee_nama_idx" ON "Employee"("nama");

-- CreateIndex
CREATE INDEX "Employee_jabatan_idx" ON "Employee"("jabatan");

-- CreateIndex
CREATE INDEX "Employee_active_idx" ON "Employee"("active");

-- CreateIndex
CREATE UNIQUE INDEX "Student_nis_key" ON "Student"("nis");

-- CreateIndex
CREATE UNIQUE INDEX "Student_nisn_key" ON "Student"("nisn");

-- CreateIndex
CREATE INDEX "Student_nama_idx" ON "Student"("nama");

-- CreateIndex
CREATE INDEX "Student_kelas_idx" ON "Student"("kelas");

-- CreateIndex
CREATE INDEX "Student_active_idx" ON "Student"("active");

-- CreateIndex
CREATE INDEX "ArchiveCode_keterangan_idx" ON "ArchiveCode"("keterangan");

-- CreateIndex
CREATE UNIQUE INDEX "LetterTemplate_key_key" ON "LetterTemplate"("key");

-- CreateIndex
CREATE UNIQUE INDEX "LetterTemplate_currentVersionId_key" ON "LetterTemplate"("currentVersionId");

-- CreateIndex
CREATE INDEX "LetterTemplate_category_active_idx" ON "LetterTemplate"("category", "active");

-- CreateIndex
CREATE INDEX "LetterTemplate_defaultCode_idx" ON "LetterTemplate"("defaultCode");

-- CreateIndex
CREATE INDEX "LetterTemplateVersion_status_idx" ON "LetterTemplateVersion"("status");

-- CreateIndex
CREATE UNIQUE INDEX "LetterTemplateVersion_templateId_version_key" ON "LetterTemplateVersion"("templateId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "Letter_legacyRef_key" ON "Letter"("legacyRef");

-- CreateIndex
CREATE UNIQUE INDEX "Letter_requestId_key" ON "Letter"("requestId");

-- CreateIndex
CREATE UNIQUE INDEX "Letter_numberKey_key" ON "Letter"("numberKey");

-- CreateIndex
CREATE INDEX "Letter_createdAt_idx" ON "Letter"("createdAt");

-- CreateIndex
CREATE INDEX "Letter_status_updatedAt_idx" ON "Letter"("status", "updatedAt");

-- CreateIndex
CREATE INDEX "Letter_letterTypeKey_idx" ON "Letter"("letterTypeKey");

-- CreateIndex
CREATE INDEX "Letter_actorName_idx" ON "Letter"("actorName");

-- CreateIndex
CREATE INDEX "Letter_letterDate_idx" ON "Letter"("letterDate");

-- CreateIndex
CREATE INDEX "Letter_category_idx" ON "Letter"("category");

-- CreateIndex
CREATE INDEX "Letter_primaryEmployeeId_idx" ON "Letter"("primaryEmployeeId");

-- CreateIndex
CREATE INDEX "Letter_primaryStudentId_idx" ON "Letter"("primaryStudentId");

-- CreateIndex
CREATE INDEX "LetterRecipient_employeeId_idx" ON "LetterRecipient"("employeeId");

-- CreateIndex
CREATE INDEX "LetterRecipient_studentId_idx" ON "LetterRecipient"("studentId");

-- CreateIndex
CREATE UNIQUE INDEX "LetterRecipient_letterId_position_key" ON "LetterRecipient"("letterId", "position");

-- CreateIndex
CREATE INDEX "ArchiveFile_createdAt_idx" ON "ArchiveFile"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ArchiveFile_letterId_format_key" ON "ArchiveFile"("letterId", "format");

-- CreateIndex
CREATE INDEX "NumberCounter_year_idx" ON "NumberCounter"("year");

-- CreateIndex
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_action_createdAt_idx" ON "AuditLog"("action", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_entityType_entityId_idx" ON "AuditLog"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "AuditLog_actorName_idx" ON "AuditLog"("actorName");

-- AddForeignKey
ALTER TABLE "LetterTemplate" ADD CONSTRAINT "LetterTemplate_defaultCode_fkey" FOREIGN KEY ("defaultCode") REFERENCES "ArchiveCode"("kode") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LetterTemplate" ADD CONSTRAINT "LetterTemplate_currentVersionId_fkey" FOREIGN KEY ("currentVersionId") REFERENCES "LetterTemplateVersion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LetterTemplateVersion" ADD CONSTRAINT "LetterTemplateVersion_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "LetterTemplate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LetterTemplateVersion" ADD CONSTRAINT "LetterTemplateVersion_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Letter" ADD CONSTRAINT "Letter_archiveCode_fkey" FOREIGN KEY ("archiveCode") REFERENCES "ArchiveCode"("kode") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Letter" ADD CONSTRAINT "Letter_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "LetterTemplate"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Letter" ADD CONSTRAINT "Letter_templateVersionId_fkey" FOREIGN KEY ("templateVersionId") REFERENCES "LetterTemplateVersion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Letter" ADD CONSTRAINT "Letter_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Letter" ADD CONSTRAINT "Letter_cancelledById_fkey" FOREIGN KEY ("cancelledById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Letter" ADD CONSTRAINT "Letter_primaryEmployeeId_fkey" FOREIGN KEY ("primaryEmployeeId") REFERENCES "Employee"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Letter" ADD CONSTRAINT "Letter_primaryStudentId_fkey" FOREIGN KEY ("primaryStudentId") REFERENCES "Student"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LetterRecipient" ADD CONSTRAINT "LetterRecipient_letterId_fkey" FOREIGN KEY ("letterId") REFERENCES "Letter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LetterRecipient" ADD CONSTRAINT "LetterRecipient_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LetterRecipient" ADD CONSTRAINT "LetterRecipient_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ArchiveFile" ADD CONSTRAINT "ArchiveFile_letterId_fkey" FOREIGN KEY ("letterId") REFERENCES "Letter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
