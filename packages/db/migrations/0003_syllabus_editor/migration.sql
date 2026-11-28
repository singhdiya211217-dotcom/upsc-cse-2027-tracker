-- CreateEnum
CREATE TYPE "ChecklistScope" AS ENUM ('ALL', 'PRELIMS', 'MAINS');

-- CreateEnum
CREATE TYPE "ManualStatus" AS ENUM ('NEEDS_REVISION', 'WEAK', 'ON_HOLD');

-- DropForeignKey
ALTER TABLE "TopicChecklistItem" DROP CONSTRAINT "TopicChecklistItem_stageLinkId_fkey";

-- AlterTable
ALTER TABLE "Subject" ADD COLUMN     "weight" DECIMAL(12,4);

-- AlterTable
ALTER TABLE "SyllabusNode" ADD COLUMN     "weight" DECIMAL(12,4);

-- AlterTable
ALTER TABLE "TopicStageLink" ADD COLUMN     "excluded" BOOLEAN NOT NULL DEFAULT false,
ALTER COLUMN "weight" SET DATA TYPE DECIMAL(12,4);

-- AlterTable
ALTER TABLE "ChecklistTemplateItem" ADD COLUMN     "appliesTo" "ChecklistScope" NOT NULL DEFAULT 'ALL',
ADD COLUMN     "retiredAt" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "TopicChecklistItem" DROP COLUMN "stageLinkId",
ADD COLUMN     "appliesTo" "ChecklistScope" NOT NULL DEFAULT 'ALL',
ADD COLUMN     "hidden" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "templateItemId" UUID;

-- AlterTable
ALTER TABLE "TopicProgress" DROP COLUMN "status",
ADD COLUMN     "manualStatus" "ManualStatus";

-- DropEnum
DROP TYPE "TopicStatus";

-- CreateTable
CREATE TABLE "SubjectPaperLink" (
    "id" UUID NOT NULL,
    "subjectId" UUID NOT NULL,
    "paperId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SubjectPaperLink_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SubjectPaperLink_subjectId_paperId_key" ON "SubjectPaperLink"("subjectId", "paperId");

-- CreateIndex
CREATE UNIQUE INDEX "TopicChecklistItem_nodeId_templateItemId_key" ON "TopicChecklistItem"("nodeId", "templateItemId");

-- AddForeignKey
ALTER TABLE "SubjectPaperLink" ADD CONSTRAINT "SubjectPaperLink_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubjectPaperLink" ADD CONSTRAINT "SubjectPaperLink_paperId_fkey" FOREIGN KEY ("paperId") REFERENCES "Paper"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TopicChecklistItem" ADD CONSTRAINT "TopicChecklistItem_templateItemId_fkey" FOREIGN KEY ("templateItemId") REFERENCES "ChecklistTemplateItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

