-- CreateTable
CREATE TABLE "ReadinessSnapshot" (
    "id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "stage" TEXT NOT NULL,
    "score" DOUBLE PRECISION,
    "status" TEXT NOT NULL,
    "coverage" DOUBLE PRECISION NOT NULL,
    "components" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ReadinessSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecommendationState" (
    "id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "dismissedUntil" DATE,
    "taskId" UUID,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "RecommendationState_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ReadinessSnapshot_date_stage_key" ON "ReadinessSnapshot"("date", "stage");

-- CreateIndex
CREATE UNIQUE INDEX "RecommendationState_key_key" ON "RecommendationState"("key");

-- AddForeignKey
ALTER TABLE "RecommendationState" ADD CONSTRAINT "RecommendationState_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "StudyTask"("id") ON DELETE SET NULL ON UPDATE CASCADE;

