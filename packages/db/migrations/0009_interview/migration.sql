-- CreateEnum
CREATE TYPE "PrepStatus" AS ENUM ('NOT_STARTED', 'IN_PROGRESS', 'READY');

-- CreateEnum
CREATE TYPE "InterviewCategory" AS ENUM ('DAF', 'CURRENT_AFFAIRS', 'STATE_DISTRICT', 'OPINION', 'SUBJECT', 'PERSONAL');

-- CreateEnum
CREATE TYPE "QuestionStatus" AS ENUM ('DRAFT', 'READY');

-- CreateEnum
CREATE TYPE "NoteKind" AS ENUM ('ISSUE', 'STATE', 'DISTRICT', 'TOPIC');

-- CreateEnum
CREATE TYPE "MockMode" AS ENUM ('IN_PERSON', 'ONLINE', 'SELF_RECORDED');

-- AlterEnum
ALTER TYPE "ActivityType" ADD VALUE 'INTERVIEW_PREP';

-- CreateTable
CREATE TABLE "DafSection" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "isSystem" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "DafSection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DafEntry" (
    "id" UUID NOT NULL,
    "sectionId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "details" TEXT,
    "status" "PrepStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "isPrivate" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "DafEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InterviewQuestion" (
    "id" UUID NOT NULL,
    "category" "InterviewCategory" NOT NULL,
    "question" TEXT NOT NULL,
    "points" TEXT,
    "status" "QuestionStatus" NOT NULL DEFAULT 'DRAFT',
    "dafEntryId" UUID,
    "noteId" UUID,
    "source" TEXT NOT NULL DEFAULT 'OWN',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "InterviewQuestion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuestionPractice" (
    "id" UUID NOT NULL,
    "questionId" UUID NOT NULL,
    "practisedOn" DATE NOT NULL,
    "rating" INTEGER NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QuestionPractice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InterviewNote" (
    "id" UUID NOT NULL,
    "kind" "NoteKind" NOT NULL,
    "title" TEXT NOT NULL,
    "background" TEXT,
    "viewpoints" TEXT,
    "wayForward" TEXT,
    "myView" TEXT,
    "body" TEXT,
    "sources" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "InterviewNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MockInterview" (
    "id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "panel" TEXT,
    "mode" "MockMode" NOT NULL DEFAULT 'IN_PERSON',
    "status" "SetStatus" NOT NULL DEFAULT 'DONE',
    "minutes" INTEGER,
    "recordingPath" TEXT,
    "evaluator" "Evaluator",
    "marks" DOUBLE PRECISION,
    "maxMarks" DOUBLE PRECISION,
    "feedback" TEXT,
    "sessionId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "MockInterview_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MockRating" (
    "id" UUID NOT NULL,
    "mockId" UUID NOT NULL,
    "dimension" TEXT NOT NULL,
    "rating" INTEGER,
    "comment" TEXT,

    CONSTRAINT "MockRating_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MockQuestion" (
    "id" UUID NOT NULL,
    "mockId" UUID NOT NULL,
    "questionId" UUID NOT NULL,
    "howItWent" INTEGER,
    "note" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "MockQuestion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MockAction" (
    "id" UUID NOT NULL,
    "mockId" UUID NOT NULL,
    "text" TEXT NOT NULL,
    "doneAt" TIMESTAMPTZ(3),
    "taskId" UUID,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MockAction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DafSection_name_key" ON "DafSection"("name");

-- CreateIndex
CREATE INDEX "DafEntry_sectionId_idx" ON "DafEntry"("sectionId");

-- CreateIndex
CREATE INDEX "InterviewQuestion_category_idx" ON "InterviewQuestion"("category");

-- CreateIndex
CREATE INDEX "InterviewQuestion_dafEntryId_idx" ON "InterviewQuestion"("dafEntryId");

-- CreateIndex
CREATE INDEX "QuestionPractice_questionId_idx" ON "QuestionPractice"("questionId");

-- CreateIndex
CREATE INDEX "InterviewNote_kind_idx" ON "InterviewNote"("kind");

-- CreateIndex
CREATE UNIQUE INDEX "MockInterview_sessionId_key" ON "MockInterview"("sessionId");

-- CreateIndex
CREATE INDEX "MockInterview_date_idx" ON "MockInterview"("date");

-- CreateIndex
CREATE UNIQUE INDEX "MockRating_mockId_dimension_key" ON "MockRating"("mockId", "dimension");

-- CreateIndex
CREATE INDEX "MockQuestion_mockId_idx" ON "MockQuestion"("mockId");

-- CreateIndex
CREATE INDEX "MockQuestion_questionId_idx" ON "MockQuestion"("questionId");

-- CreateIndex
CREATE INDEX "MockAction_mockId_idx" ON "MockAction"("mockId");

-- AddForeignKey
ALTER TABLE "DafEntry" ADD CONSTRAINT "DafEntry_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "DafSection"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InterviewQuestion" ADD CONSTRAINT "InterviewQuestion_dafEntryId_fkey" FOREIGN KEY ("dafEntryId") REFERENCES "DafEntry"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InterviewQuestion" ADD CONSTRAINT "InterviewQuestion_noteId_fkey" FOREIGN KEY ("noteId") REFERENCES "InterviewNote"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuestionPractice" ADD CONSTRAINT "QuestionPractice_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "InterviewQuestion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MockInterview" ADD CONSTRAINT "MockInterview_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "StudySession"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MockRating" ADD CONSTRAINT "MockRating_mockId_fkey" FOREIGN KEY ("mockId") REFERENCES "MockInterview"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MockQuestion" ADD CONSTRAINT "MockQuestion_mockId_fkey" FOREIGN KEY ("mockId") REFERENCES "MockInterview"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MockQuestion" ADD CONSTRAINT "MockQuestion_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "InterviewQuestion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MockAction" ADD CONSTRAINT "MockAction_mockId_fkey" FOREIGN KEY ("mockId") REFERENCES "MockInterview"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MockAction" ADD CONSTRAINT "MockAction_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "StudyTask"("id") ON DELETE SET NULL ON UPDATE CASCADE;

