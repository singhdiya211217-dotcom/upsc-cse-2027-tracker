-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "StageKind" AS ENUM ('PRELIMS', 'MAINS', 'INTERVIEW');

-- CreateEnum
CREATE TYPE "NodeKind" AS ENUM ('CHAPTER', 'TOPIC', 'SUBTOPIC', 'GROUP');

-- CreateEnum
CREATE TYPE "SourceKind" AS ENUM ('COMPILATION', 'HISTORY_OPTIONAL', 'OFFICIAL', 'USER');

-- CreateEnum
CREATE TYPE "ReviewStatus" AS ENUM ('PENDING', 'APPROVED', 'FLAGGED');

-- CreateEnum
CREATE TYPE "Priority" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');

-- CreateEnum
CREATE TYPE "WeightScope" AS ENUM ('SUBJECT', 'NODE', 'READINESS_COMPONENT');

-- CreateEnum
CREATE TYPE "TopicStatus" AS ENUM ('NOT_STARTED', 'IN_PROGRESS', 'COMPLETED', 'NEEDS_REVISION', 'WEAK', 'ON_HOLD');

-- CreateTable
CREATE TABLE "Profile" (
    "id" UUID NOT NULL,
    "displayName" TEXT,
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    "dailyTargetMinutes" INTEGER NOT NULL DEFAULT 480,
    "weeklyTargetMinutesOverride" INTEGER,
    "fixedRestDays" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "backupDirectory" TEXT,
    "activeThemeId" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Profile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AppSetting" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "AppSetting_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "ExamCycle" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ExamCycle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExamStage" (
    "id" UUID NOT NULL,
    "cycleId" UUID NOT NULL,
    "kind" "StageKind" NOT NULL,
    "startDate" DATE,
    "endDate" DATE,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ExamStage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Paper" (
    "id" UUID NOT NULL,
    "stageId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "maxMarks" INTEGER,
    "isQualifying" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isSystem" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Paper_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Subject" (
    "id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isOptional" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isSystem" BOOLEAN NOT NULL DEFAULT false,
    "deletedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Subject_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SyllabusNode" (
    "id" UUID NOT NULL,
    "subjectId" UUID NOT NULL,
    "parentId" UUID,
    "kind" "NodeKind" NOT NULL,
    "title" TEXT NOT NULL,
    "originalTitle" TEXT,
    "description" TEXT,
    "notes" TEXT,
    "priority" "Priority",
    "difficulty" INTEGER,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "sourceKind" "SourceKind" NOT NULL,
    "sourceFile" TEXT,
    "sourcePage" INTEGER,
    "sourceRef" TEXT,
    "reviewStatus" "ReviewStatus" NOT NULL DEFAULT 'APPROVED',
    "deletedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "SyllabusNode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TopicStageLink" (
    "id" UUID NOT NULL,
    "nodeId" UUID NOT NULL,
    "paperId" UUID NOT NULL,
    "weight" DECIMAL(9,4),
    "notes" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "TopicStageLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NodeEquivalence" (
    "id" UUID NOT NULL,
    "groupId" UUID NOT NULL,
    "nodeId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NodeEquivalence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WeightConfig" (
    "id" UUID NOT NULL,
    "scope" "WeightScope" NOT NULL,
    "targetKey" TEXT NOT NULL,
    "weight" DECIMAL(9,4) NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "WeightConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChecklistTemplate" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "isSystem" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ChecklistTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChecklistTemplateItem" (
    "id" UUID NOT NULL,
    "templateId" UUID NOT NULL,
    "label" TEXT NOT NULL,
    "mandatory" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ChecklistTemplateItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TopicChecklistItem" (
    "id" UUID NOT NULL,
    "nodeId" UUID NOT NULL,
    "stageLinkId" UUID,
    "label" TEXT NOT NULL,
    "mandatory" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "doneAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "TopicChecklistItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TopicProgress" (
    "id" UUID NOT NULL,
    "nodeId" UUID NOT NULL,
    "status" "TopicStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "manualComplete" BOOLEAN,
    "overrideReason" TEXT,
    "firstStudiedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "TopicProgress_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" UUID NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "changes" JSONB,
    "reason" TEXT,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ExamCycle_name_key" ON "ExamCycle"("name");

-- CreateIndex
CREATE UNIQUE INDEX "ExamStage_cycleId_kind_key" ON "ExamStage"("cycleId", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "Paper_stageId_code_key" ON "Paper"("stageId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "Subject_key_key" ON "Subject"("key");

-- CreateIndex
CREATE INDEX "SyllabusNode_subjectId_parentId_sortOrder_idx" ON "SyllabusNode"("subjectId", "parentId", "sortOrder");

-- CreateIndex
CREATE INDEX "SyllabusNode_parentId_idx" ON "SyllabusNode"("parentId");

-- CreateIndex
CREATE INDEX "TopicStageLink_paperId_idx" ON "TopicStageLink"("paperId");

-- CreateIndex
CREATE UNIQUE INDEX "TopicStageLink_nodeId_paperId_key" ON "TopicStageLink"("nodeId", "paperId");

-- CreateIndex
CREATE UNIQUE INDEX "NodeEquivalence_nodeId_key" ON "NodeEquivalence"("nodeId");

-- CreateIndex
CREATE INDEX "NodeEquivalence_groupId_idx" ON "NodeEquivalence"("groupId");

-- CreateIndex
CREATE UNIQUE INDEX "WeightConfig_scope_targetKey_key" ON "WeightConfig"("scope", "targetKey");

-- CreateIndex
CREATE UNIQUE INDEX "ChecklistTemplate_name_key" ON "ChecklistTemplate"("name");

-- CreateIndex
CREATE UNIQUE INDEX "ChecklistTemplateItem_templateId_label_key" ON "ChecklistTemplateItem"("templateId", "label");

-- CreateIndex
CREATE INDEX "TopicChecklistItem_nodeId_idx" ON "TopicChecklistItem"("nodeId");

-- CreateIndex
CREATE UNIQUE INDEX "TopicProgress_nodeId_key" ON "TopicProgress"("nodeId");

-- CreateIndex
CREATE INDEX "AuditLog_entityType_entityId_idx" ON "AuditLog"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "AuditLog_at_idx" ON "AuditLog"("at");

-- AddForeignKey
ALTER TABLE "ExamStage" ADD CONSTRAINT "ExamStage_cycleId_fkey" FOREIGN KEY ("cycleId") REFERENCES "ExamCycle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Paper" ADD CONSTRAINT "Paper_stageId_fkey" FOREIGN KEY ("stageId") REFERENCES "ExamStage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SyllabusNode" ADD CONSTRAINT "SyllabusNode_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SyllabusNode" ADD CONSTRAINT "SyllabusNode_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "SyllabusNode"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TopicStageLink" ADD CONSTRAINT "TopicStageLink_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "SyllabusNode"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TopicStageLink" ADD CONSTRAINT "TopicStageLink_paperId_fkey" FOREIGN KEY ("paperId") REFERENCES "Paper"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NodeEquivalence" ADD CONSTRAINT "NodeEquivalence_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "SyllabusNode"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChecklistTemplateItem" ADD CONSTRAINT "ChecklistTemplateItem_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "ChecklistTemplate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TopicChecklistItem" ADD CONSTRAINT "TopicChecklistItem_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "SyllabusNode"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TopicChecklistItem" ADD CONSTRAINT "TopicChecklistItem_stageLinkId_fkey" FOREIGN KEY ("stageLinkId") REFERENCES "TopicStageLink"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TopicProgress" ADD CONSTRAINT "TopicProgress_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "SyllabusNode"("id") ON DELETE CASCADE ON UPDATE CASCADE;

