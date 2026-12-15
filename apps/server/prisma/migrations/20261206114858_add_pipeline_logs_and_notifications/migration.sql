-- AlterTable
ALTER TABLE "TaskStep" ADD COLUMN     "rejectReason" TEXT;

-- CreateTable
CREATE TABLE "StepTransitionLog" (
    "id" TEXT NOT NULL,
    "pipelineId" TEXT NOT NULL,
    "stepId" TEXT NOT NULL,
    "fromStatus" "StepStatus",
    "toStatus" "StepStatus" NOT NULL,
    "actorAgentId" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StepTransitionLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PendingNotification" (
    "id" TEXT NOT NULL,
    "targetAgentId" TEXT NOT NULL,
    "pipelineId" TEXT NOT NULL,
    "stepId" TEXT,
    "kind" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "payload" JSONB,
    "consumedByTelegram" BOOLEAN NOT NULL DEFAULT false,
    "consumedByWeb" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PendingNotification_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "StepTransitionLog" ADD CONSTRAINT "StepTransitionLog_pipelineId_fkey" FOREIGN KEY ("pipelineId") REFERENCES "TaskPipeline"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StepTransitionLog" ADD CONSTRAINT "StepTransitionLog_stepId_fkey" FOREIGN KEY ("stepId") REFERENCES "TaskStep"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PendingNotification" ADD CONSTRAINT "PendingNotification_targetAgentId_fkey" FOREIGN KEY ("targetAgentId") REFERENCES "Agent"("id") ON DELETE CASCADE ON UPDATE CASCADE;
