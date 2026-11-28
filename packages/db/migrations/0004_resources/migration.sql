-- CreateEnum
CREATE TYPE "ResourceType" AS ENUM ('STANDARD_BOOK', 'PDF', 'COACHING_NOTES', 'NEWSPAPER', 'MAGAZINE', 'MCQ_MATERIAL', 'MAINS_MATERIAL', 'REVISION_MATERIAL', 'MOCK_TESTS', 'FLASHCARDS', 'SELF_NOTES', 'VIDEO_LECTURES');

-- CreateEnum
CREATE TYPE "ResourceStatus" AS ENUM ('NOT_STARTED', 'IN_PROGRESS', 'COMPLETED', 'PAUSED', 'DROPPED');

-- CreateEnum
CREATE TYPE "ResourceUnitKind" AS ENUM ('CHAPTER', 'SECTION', 'LECTURE', 'ISSUE');

-- CreateEnum
CREATE TYPE "PrimaryUnit" AS ENUM ('CHAPTER', 'SECTION', 'PAGE', 'LECTURE', 'ISSUE');

-- AlterTable
ALTER TABLE "Profile" ADD COLUMN     "coachingInstitute" TEXT;

-- CreateTable
CREATE TABLE "Resource" (
    "id" UUID NOT NULL,
    "type" "ResourceType" NOT NULL,
    "name" TEXT NOT NULL,
    "author" TEXT,
    "publisher" TEXT,
    "institute" TEXT,
    "edition" TEXT,
    "status" "ResourceStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "primaryUnit" "PrimaryUnit" NOT NULL DEFAULT 'CHAPTER',
    "totalPages" INTEGER,
    "filePath" TEXT,
    "url" TEXT,
    "startedOn" DATE,
    "completedOn" DATE,
    "notes" TEXT,
    "deletedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Resource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResourceSubject" (
    "resourceId" UUID NOT NULL,
    "subjectId" UUID NOT NULL,

    CONSTRAINT "ResourceSubject_pkey" PRIMARY KEY ("resourceId","subjectId")
);

-- CreateTable
CREATE TABLE "ResourceUnit" (
    "id" UUID NOT NULL,
    "resourceId" UUID NOT NULL,
    "parentId" UUID,
    "kind" "ResourceUnitKind" NOT NULL,
    "title" TEXT NOT NULL,
    "pageStart" INTEGER,
    "pageEnd" INTEGER,
    "durationMin" INTEGER,
    "issueDate" DATE,
    "doneAt" TIMESTAMPTZ(3),
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ResourceUnit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResourcePageRange" (
    "id" UUID NOT NULL,
    "resourceId" UUID NOT NULL,
    "fromPage" INTEGER NOT NULL,
    "toPage" INTEGER NOT NULL,
    "readOn" DATE NOT NULL,
    "unitId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ResourcePageRange_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResourceTopicLink" (
    "id" UUID NOT NULL,
    "resourceId" UUID NOT NULL,
    "unitId" UUID,
    "nodeId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ResourceTopicLink_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Resource_type_idx" ON "Resource"("type");

-- CreateIndex
CREATE INDEX "ResourceUnit_resourceId_parentId_sortOrder_idx" ON "ResourceUnit"("resourceId", "parentId", "sortOrder");

-- CreateIndex
CREATE INDEX "ResourcePageRange_resourceId_idx" ON "ResourcePageRange"("resourceId");

-- CreateIndex
CREATE INDEX "ResourceTopicLink_nodeId_idx" ON "ResourceTopicLink"("nodeId");

-- CreateIndex
CREATE UNIQUE INDEX "ResourceTopicLink_resourceId_unitId_nodeId_key" ON "ResourceTopicLink"("resourceId", "unitId", "nodeId");

-- AddForeignKey
ALTER TABLE "ResourceSubject" ADD CONSTRAINT "ResourceSubject_resourceId_fkey" FOREIGN KEY ("resourceId") REFERENCES "Resource"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResourceSubject" ADD CONSTRAINT "ResourceSubject_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResourceUnit" ADD CONSTRAINT "ResourceUnit_resourceId_fkey" FOREIGN KEY ("resourceId") REFERENCES "Resource"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResourceUnit" ADD CONSTRAINT "ResourceUnit_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "ResourceUnit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResourcePageRange" ADD CONSTRAINT "ResourcePageRange_resourceId_fkey" FOREIGN KEY ("resourceId") REFERENCES "Resource"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResourcePageRange" ADD CONSTRAINT "ResourcePageRange_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "ResourceUnit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResourceTopicLink" ADD CONSTRAINT "ResourceTopicLink_resourceId_fkey" FOREIGN KEY ("resourceId") REFERENCES "Resource"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResourceTopicLink" ADD CONSTRAINT "ResourceTopicLink_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "ResourceUnit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResourceTopicLink" ADD CONSTRAINT "ResourceTopicLink_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "SyllabusNode"("id") ON DELETE CASCADE ON UPDATE CASCADE;

