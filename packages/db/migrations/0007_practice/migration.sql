-- CreateEnum
CREATE TYPE "SetKind" AS ENUM ('PRACTICE', 'TEST');

-- CreateEnum
CREATE TYPE "TestType" AS ENUM ('SECTIONAL', 'FULL_GS1', 'CSAT', 'CUSTOM');

-- CreateEnum
CREATE TYPE "SetStatus" AS ENUM ('SCHEDULED', 'DONE');

-- CreateEnum
CREATE TYPE "SetEntry" AS ENUM ('TALLY', 'QUESTIONS');

-- CreateEnum
CREATE TYPE "PracticeSource" AS ENUM ('COACHING', 'PYQ', 'BOOK', 'OTHER');

-- CreateEnum
CREATE TYPE "Difficulty" AS ENUM ('EASY', 'MEDIUM', 'HARD');

-- CreateEnum
CREATE TYPE "AttemptResult" AS ENUM ('CORRECT', 'INCORRECT', 'SKIPPED');

-- CreateEnum
CREATE TYPE "MistakeType" AS ENUM ('DIDNT_KNOW', 'CONCEPT_CONFUSION', 'MISREAD', 'SILLY', 'BAD_ELIMINATION');

-- CreateEnum
CREATE TYPE "Confidence" AS ENUM ('SURE', 'FIFTY_FIFTY', 'GUESS');

-- AlterTable
ALTER TABLE "Profile" ADD COLUMN     "mcqWeakMinAttempts" INTEGER NOT NULL DEFAULT 10,
ADD COLUMN     "mcqWeakThreshold" INTEGER NOT NULL DEFAULT 50;

-- CreateTable
CREATE TABLE "MarkingScheme" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "plus" DOUBLE PRECISION NOT NULL,
    "minus" DOUBLE PRECISION NOT NULL,
    "blank" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "questionCount" INTEGER,
    "maxMarks" DOUBLE PRECISION,
    "qualifyingPercent" DOUBLE PRECISION,
    "isSystem" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "MarkingScheme_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PracticeSet" (
    "id" UUID NOT NULL,
    "kind" "SetKind" NOT NULL,
    "testType" "TestType",
    "name" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "source" "PracticeSource" NOT NULL,
    "sourceDetail" TEXT,
    "pyqYear" INTEGER,
    "paperId" UUID,
    "entry" "SetEntry" NOT NULL,
    "status" "SetStatus" NOT NULL DEFAULT 'DONE',
    "schemeId" UUID,
    "plus" DOUBLE PRECISION,
    "minus" DOUBLE PRECISION,
    "blank" DOUBLE PRECISION,
    "maxMarks" DOUBLE PRECISION,
    "questionCount" INTEGER,
    "qualifyingPercent" DOUBLE PRECISION,
    "minutesAllowed" INTEGER,
    "minutesTaken" INTEGER,
    "sessionId" UUID,
    "notes" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "PracticeSet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PracticeTally" (
    "id" UUID NOT NULL,
    "setId" UUID NOT NULL,
    "subjectId" UUID,
    "nodeId" UUID,
    "correct" INTEGER NOT NULL,
    "incorrect" INTEGER NOT NULL,
    "skipped" INTEGER NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "PracticeTally_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuestionType" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "isSystem" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "QuestionType_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Question" (
    "id" UUID NOT NULL,
    "subjectId" UUID,
    "paperId" UUID,
    "nodeId" UUID,
    "source" "PracticeSource" NOT NULL,
    "sourceDetail" TEXT,
    "pyqYear" INTEGER,
    "ref" TEXT,
    "difficulty" "Difficulty",
    "typeId" UUID,
    "text" TEXT,
    "options" JSONB,
    "correctOption" TEXT,
    "explanation" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Question_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuestionAttempt" (
    "id" UUID NOT NULL,
    "questionId" UUID NOT NULL,
    "setId" UUID,
    "myAnswer" TEXT,
    "result" "AttemptResult" NOT NULL,
    "attemptedOn" DATE NOT NULL,
    "mistake" "MistakeType",
    "confidence" "Confidence",
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QuestionAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MarkingScheme_name_key" ON "MarkingScheme"("name");

-- CreateIndex
CREATE UNIQUE INDEX "PracticeSet_sessionId_key" ON "PracticeSet"("sessionId");

-- CreateIndex
CREATE INDEX "PracticeSet_date_idx" ON "PracticeSet"("date");

-- CreateIndex
CREATE INDEX "PracticeSet_kind_status_idx" ON "PracticeSet"("kind", "status");

-- CreateIndex
CREATE INDEX "PracticeTally_setId_idx" ON "PracticeTally"("setId");

-- CreateIndex
CREATE INDEX "PracticeTally_nodeId_idx" ON "PracticeTally"("nodeId");

-- CreateIndex
CREATE UNIQUE INDEX "QuestionType_name_key" ON "QuestionType"("name");

-- CreateIndex
CREATE INDEX "Question_nodeId_idx" ON "Question"("nodeId");

-- CreateIndex
CREATE INDEX "Question_subjectId_idx" ON "Question"("subjectId");

-- CreateIndex
CREATE INDEX "QuestionAttempt_questionId_idx" ON "QuestionAttempt"("questionId");

-- CreateIndex
CREATE INDEX "QuestionAttempt_setId_idx" ON "QuestionAttempt"("setId");

-- CreateIndex
CREATE INDEX "QuestionAttempt_attemptedOn_idx" ON "QuestionAttempt"("attemptedOn");

-- AddForeignKey
ALTER TABLE "PracticeSet" ADD CONSTRAINT "PracticeSet_paperId_fkey" FOREIGN KEY ("paperId") REFERENCES "Paper"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PracticeSet" ADD CONSTRAINT "PracticeSet_schemeId_fkey" FOREIGN KEY ("schemeId") REFERENCES "MarkingScheme"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PracticeSet" ADD CONSTRAINT "PracticeSet_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "StudySession"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PracticeTally" ADD CONSTRAINT "PracticeTally_setId_fkey" FOREIGN KEY ("setId") REFERENCES "PracticeSet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PracticeTally" ADD CONSTRAINT "PracticeTally_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PracticeTally" ADD CONSTRAINT "PracticeTally_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "SyllabusNode"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Question" ADD CONSTRAINT "Question_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Question" ADD CONSTRAINT "Question_paperId_fkey" FOREIGN KEY ("paperId") REFERENCES "Paper"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Question" ADD CONSTRAINT "Question_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "SyllabusNode"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Question" ADD CONSTRAINT "Question_typeId_fkey" FOREIGN KEY ("typeId") REFERENCES "QuestionType"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuestionAttempt" ADD CONSTRAINT "QuestionAttempt_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuestionAttempt" ADD CONSTRAINT "QuestionAttempt_setId_fkey" FOREIGN KEY ("setId") REFERENCES "PracticeSet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

