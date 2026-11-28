-- CreateEnum
CREATE TYPE "ImportDecision" AS ENUM ('PENDING', 'APPROVED', 'FLAGGED', 'REJECTED');

-- AlterTable
ALTER TABLE "SyllabusNode" ADD COLUMN     "sourceText" TEXT;

-- CreateTable
CREATE TABLE "ImportBatch" (
    "id" UUID NOT NULL,
    "source" "SourceKind" NOT NULL,
    "sourceFile" TEXT NOT NULL,
    "parserVersion" TEXT NOT NULL,
    "fileChecksum" TEXT NOT NULL,
    "stats" JSONB NOT NULL,
    "loadedAt" TIMESTAMPTZ(3) NOT NULL,
    "finalizedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ImportBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ImportItem" (
    "id" UUID NOT NULL,
    "batchId" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "subjectKey" TEXT NOT NULL,
    "parentKey" TEXT,
    "kind" "NodeKind" NOT NULL,
    "proposedTitle" TEXT NOT NULL,
    "originalTitle" TEXT,
    "sourceFile" TEXT NOT NULL,
    "sourcePage" INTEGER,
    "sourceRef" TEXT NOT NULL,
    "rawText" TEXT NOT NULL,
    "sortOrder" DOUBLE PRECISION NOT NULL,
    "flags" JSONB NOT NULL,
    "decision" "ImportDecision" NOT NULL DEFAULT 'PENDING',
    "editedTitle" TEXT,
    "editedParentKey" TEXT,
    "mergedIntoKey" TEXT,
    "isUserCreated" BOOLEAN NOT NULL DEFAULT false,
    "splitFromKey" TEXT,
    "rejectReason" TEXT,
    "note" TEXT,
    "staleSince" TIMESTAMPTZ(3),
    "decidedAt" TIMESTAMPTZ(3),
    "nodeId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ImportItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ImportBatch_source_key" ON "ImportBatch"("source");

-- CreateIndex
CREATE UNIQUE INDEX "ImportItem_nodeId_key" ON "ImportItem"("nodeId");

-- CreateIndex
CREATE INDEX "ImportItem_batchId_parentKey_idx" ON "ImportItem"("batchId", "parentKey");

-- CreateIndex
CREATE INDEX "ImportItem_batchId_decision_idx" ON "ImportItem"("batchId", "decision");

-- CreateIndex
CREATE UNIQUE INDEX "ImportItem_batchId_key_key" ON "ImportItem"("batchId", "key");

-- AddForeignKey
ALTER TABLE "ImportItem" ADD CONSTRAINT "ImportItem_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "ImportBatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImportItem" ADD CONSTRAINT "ImportItem_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "SyllabusNode"("id") ON DELETE SET NULL ON UPDATE CASCADE;

