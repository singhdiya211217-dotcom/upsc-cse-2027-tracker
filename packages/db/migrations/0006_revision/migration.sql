-- CreateEnum
CREATE TYPE "TrackState" AS ENUM ('ACTIVE', 'PAUSED', 'STOPPED');

-- CreateEnum
CREATE TYPE "RevisionStatus" AS ENUM ('SCHEDULED', 'DONE', 'MISSED', 'SKIPPED');

-- CreateEnum
CREATE TYPE "RetentionMethod" AS ENUM ('RECALL', 'MCQ', 'FLASHCARDS', 'MANUAL');

-- AlterTable
ALTER TABLE "Profile" ADD COLUMN     "poorScoreThreshold" INTEGER NOT NULL DEFAULT 60,
ADD COLUMN     "revisionGraceDays" INTEGER DEFAULT 3,
ADD COLUMN     "weakStreak" INTEGER NOT NULL DEFAULT 2;

-- AlterTable
ALTER TABLE "Subject" ADD COLUMN     "intervalSetId" UUID;

-- AlterTable
ALTER TABLE "StudySession" ADD COLUMN     "revisionId" UUID;

-- CreateTable
CREATE TABLE "IntervalSet" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "steps" INTEGER[],
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "IntervalSet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RevisionTrack" (
    "id" UUID NOT NULL,
    "nodeId" UUID NOT NULL,
    "intervalSetId" UUID,
    "firstStudyDate" DATE NOT NULL,
    "state" "TrackState" NOT NULL DEFAULT 'ACTIVE',
    "notes" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "RevisionTrack_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Revision" (
    "id" UUID NOT NULL,
    "trackId" UUID NOT NULL,
    "seq" INTEGER NOT NULL,
    "stepIndex" INTEGER NOT NULL,
    "scheduledFor" DATE NOT NULL,
    "originalScheduledFor" DATE NOT NULL,
    "status" "RevisionStatus" NOT NULL DEFAULT 'SCHEDULED',
    "proposed" BOOLEAN NOT NULL DEFAULT false,
    "reason" TEXT,
    "completedAt" TIMESTAMPTZ(3),
    "completedOn" DATE,
    "score" DOUBLE PRECISION,
    "notes" TEXT,
    "replacesId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Revision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RetentionCheck" (
    "id" UUID NOT NULL,
    "nodeId" UUID NOT NULL,
    "revisionId" UUID,
    "method" "RetentionMethod" NOT NULL,
    "takenOn" DATE NOT NULL,
    "rating" INTEGER,
    "correct" INTEGER,
    "incorrect" INTEGER,
    "skipped" INTEGER,
    "recalled" INTEGER,
    "reviewed" INTEGER,
    "score" DOUBLE PRECISION,
    "notes" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RetentionCheck_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "IntervalSet_name_key" ON "IntervalSet"("name");

-- CreateIndex
CREATE UNIQUE INDEX "RevisionTrack_nodeId_key" ON "RevisionTrack"("nodeId");

-- CreateIndex
CREATE INDEX "Revision_trackId_idx" ON "Revision"("trackId");

-- CreateIndex
CREATE INDEX "Revision_status_scheduledFor_idx" ON "Revision"("status", "scheduledFor");

-- CreateIndex
CREATE INDEX "RetentionCheck_nodeId_takenOn_idx" ON "RetentionCheck"("nodeId", "takenOn");

-- CreateIndex
CREATE INDEX "RetentionCheck_revisionId_idx" ON "RetentionCheck"("revisionId");

-- CreateIndex
CREATE INDEX "StudySession_revisionId_idx" ON "StudySession"("revisionId");

-- AddForeignKey
ALTER TABLE "Subject" ADD CONSTRAINT "Subject_intervalSetId_fkey" FOREIGN KEY ("intervalSetId") REFERENCES "IntervalSet"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudySession" ADD CONSTRAINT "StudySession_revisionId_fkey" FOREIGN KEY ("revisionId") REFERENCES "Revision"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RevisionTrack" ADD CONSTRAINT "RevisionTrack_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "SyllabusNode"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RevisionTrack" ADD CONSTRAINT "RevisionTrack_intervalSetId_fkey" FOREIGN KEY ("intervalSetId") REFERENCES "IntervalSet"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Revision" ADD CONSTRAINT "Revision_trackId_fkey" FOREIGN KEY ("trackId") REFERENCES "RevisionTrack"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RetentionCheck" ADD CONSTRAINT "RetentionCheck_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "SyllabusNode"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RetentionCheck" ADD CONSTRAINT "RetentionCheck_revisionId_fkey" FOREIGN KEY ("revisionId") REFERENCES "Revision"("id") ON DELETE SET NULL ON UPDATE CASCADE;

