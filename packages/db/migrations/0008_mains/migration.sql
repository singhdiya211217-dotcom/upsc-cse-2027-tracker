-- CreateEnum
CREATE TYPE "MainsPaperKind" AS ENUM ('SECTIONAL', 'FULL', 'ESSAY');

-- CreateEnum
CREATE TYPE "Evaluator" AS ENUM ('SELF', 'COACHING', 'MENTOR', 'PEER');

-- CreateTable
CREATE TABLE "MainsPaper" (
    "id" UUID NOT NULL,
    "kind" "MainsPaperKind" NOT NULL,
    "name" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "paperId" UUID,
    "status" "SetStatus" NOT NULL DEFAULT 'DONE',
    "byAnswer" BOOLEAN NOT NULL DEFAULT true,
    "questionsTotal" INTEGER,
    "questionsAttempted" INTEGER,
    "minutesAllowed" INTEGER,
    "minutesTaken" INTEGER,
    "totalMarks" DOUBLE PRECISION,
    "maxMarks" DOUBLE PRECISION,
    "evaluator" "Evaluator",
    "source" "PracticeSource" NOT NULL DEFAULT 'COACHING',
    "sourceDetail" TEXT,
    "sessionId" UUID,
    "notes" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "MainsPaper_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MainsAnswer" (
    "id" UUID NOT NULL,
    "mainsPaperId" UUID,
    "date" DATE NOT NULL,
    "paperId" UUID,
    "subjectId" UUID,
    "nodeId" UUID,
    "question" TEXT NOT NULL,
    "directive" TEXT,
    "wordLimit" INTEGER,
    "wordsWritten" INTEGER,
    "maxMarks" DOUBLE PRECISION NOT NULL,
    "marks" DOUBLE PRECISION,
    "evaluator" "Evaluator",
    "minutes" INTEGER,
    "source" "PracticeSource" NOT NULL DEFAULT 'OTHER',
    "sourceDetail" TEXT,
    "pyqYear" INTEGER,
    "answerText" TEXT,
    "attachmentPath" TEXT,
    "feedback" TEXT,
    "essaySection" TEXT,
    "sessionId" UUID,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "MainsAnswer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnswerEvaluation" (
    "id" UUID NOT NULL,
    "answerId" UUID NOT NULL,
    "dimension" TEXT NOT NULL,
    "rating" INTEGER,
    "comment" TEXT,

    CONSTRAINT "AnswerEvaluation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ImprovementAction" (
    "id" UUID NOT NULL,
    "answerId" UUID NOT NULL,
    "text" TEXT NOT NULL,
    "doneAt" TIMESTAMPTZ(3),
    "taskId" UUID,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ImprovementAction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Directive" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "isSystem" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Directive_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MainsPaper_sessionId_key" ON "MainsPaper"("sessionId");

-- CreateIndex
CREATE INDEX "MainsPaper_date_idx" ON "MainsPaper"("date");

-- CreateIndex
CREATE UNIQUE INDEX "MainsAnswer_sessionId_key" ON "MainsAnswer"("sessionId");

-- CreateIndex
CREATE INDEX "MainsAnswer_date_idx" ON "MainsAnswer"("date");

-- CreateIndex
CREATE INDEX "MainsAnswer_nodeId_idx" ON "MainsAnswer"("nodeId");

-- CreateIndex
CREATE INDEX "MainsAnswer_mainsPaperId_idx" ON "MainsAnswer"("mainsPaperId");

-- CreateIndex
CREATE UNIQUE INDEX "AnswerEvaluation_answerId_dimension_key" ON "AnswerEvaluation"("answerId", "dimension");

-- CreateIndex
CREATE INDEX "ImprovementAction_answerId_idx" ON "ImprovementAction"("answerId");

-- CreateIndex
CREATE UNIQUE INDEX "Directive_name_key" ON "Directive"("name");

-- AddForeignKey
ALTER TABLE "MainsPaper" ADD CONSTRAINT "MainsPaper_paperId_fkey" FOREIGN KEY ("paperId") REFERENCES "Paper"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MainsPaper" ADD CONSTRAINT "MainsPaper_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "StudySession"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MainsAnswer" ADD CONSTRAINT "MainsAnswer_mainsPaperId_fkey" FOREIGN KEY ("mainsPaperId") REFERENCES "MainsPaper"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MainsAnswer" ADD CONSTRAINT "MainsAnswer_paperId_fkey" FOREIGN KEY ("paperId") REFERENCES "Paper"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MainsAnswer" ADD CONSTRAINT "MainsAnswer_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MainsAnswer" ADD CONSTRAINT "MainsAnswer_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "SyllabusNode"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MainsAnswer" ADD CONSTRAINT "MainsAnswer_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "StudySession"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnswerEvaluation" ADD CONSTRAINT "AnswerEvaluation_answerId_fkey" FOREIGN KEY ("answerId") REFERENCES "MainsAnswer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImprovementAction" ADD CONSTRAINT "ImprovementAction_answerId_fkey" FOREIGN KEY ("answerId") REFERENCES "MainsAnswer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImprovementAction" ADD CONSTRAINT "ImprovementAction_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "StudyTask"("id") ON DELETE SET NULL ON UPDATE CASCADE;

