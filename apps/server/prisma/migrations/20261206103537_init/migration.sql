-- CreateEnum
CREATE TYPE "AgentRole" AS ENUM ('DIRECTOR', 'MARKETING', 'CONTENT', 'VIDEO_AUTO', 'EDITOR', 'DESIGNER', 'POSTING', 'SALES', 'SUPPORT', 'FINANCE', 'TECH_LEAD');

-- CreateEnum
CREATE TYPE "AgentStatus" AS ENUM ('IDLE', 'BUSY', 'BREAK', 'OFFLINE');

-- CreateEnum
CREATE TYPE "StepStatus" AS ENUM ('PENDING', 'RUNNING', 'AWAITING_HUMAN', 'COMPLETED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ReactionType" AS ENUM ('HEART', 'CLAP', 'COFFEE', 'FIRE');

-- CreateTable
CREATE TABLE "Agent" (
    "id" TEXT NOT NULL,
    "role" "AgentRole" NOT NULL,
    "realUserName" TEXT NOT NULL,
    "telegramUserId" TEXT,
    "avatarModel" TEXT NOT NULL,
    "deskIndex" INTEGER NOT NULL,
    "status" "AgentStatus" NOT NULL DEFAULT 'OFFLINE',
    "currentAction" TEXT NOT NULL DEFAULT 'Chưa hoạt động',
    "lastActive" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Agent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MemberCode" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "agentId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MemberCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TaskPipeline" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "currentStep" INTEGER NOT NULL DEFAULT 1,
    "status" TEXT NOT NULL DEFAULT 'RUNNING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TaskPipeline_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TaskStep" (
    "id" TEXT NOT NULL,
    "pipelineId" TEXT NOT NULL,
    "stepOrder" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "status" "StepStatus" NOT NULL DEFAULT 'PENDING',
    "assignedAgentId" TEXT NOT NULL,
    "inputPayload" JSONB,
    "outputPayload" JSONB,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "TaskStep_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChatMessage" (
    "id" TEXT NOT NULL,
    "senderAgentId" TEXT NOT NULL,
    "targetAgentId" TEXT,
    "content" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChatMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GuestInteraction" (
    "id" TEXT NOT NULL,
    "guestSession" TEXT NOT NULL,
    "reactionType" "ReactionType",
    "commentContent" TEXT,
    "guestName" TEXT,
    "targetAgentId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GuestInteraction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Agent_role_key" ON "Agent"("role");

-- CreateIndex
CREATE UNIQUE INDEX "Agent_telegramUserId_key" ON "Agent"("telegramUserId");

-- CreateIndex
CREATE UNIQUE INDEX "Agent_deskIndex_key" ON "Agent"("deskIndex");

-- CreateIndex
CREATE UNIQUE INDEX "MemberCode_code_key" ON "MemberCode"("code");

-- CreateIndex
CREATE UNIQUE INDEX "MemberCode_agentId_key" ON "MemberCode"("agentId");

-- CreateIndex
CREATE UNIQUE INDEX "TaskStep_pipelineId_stepOrder_key" ON "TaskStep"("pipelineId", "stepOrder");

-- AddForeignKey
ALTER TABLE "MemberCode" ADD CONSTRAINT "MemberCode_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "Agent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskStep" ADD CONSTRAINT "TaskStep_pipelineId_fkey" FOREIGN KEY ("pipelineId") REFERENCES "TaskPipeline"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskStep" ADD CONSTRAINT "TaskStep_assignedAgentId_fkey" FOREIGN KEY ("assignedAgentId") REFERENCES "Agent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatMessage" ADD CONSTRAINT "ChatMessage_senderAgentId_fkey" FOREIGN KEY ("senderAgentId") REFERENCES "Agent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatMessage" ADD CONSTRAINT "ChatMessage_targetAgentId_fkey" FOREIGN KEY ("targetAgentId") REFERENCES "Agent"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GuestInteraction" ADD CONSTRAINT "GuestInteraction_targetAgentId_fkey" FOREIGN KEY ("targetAgentId") REFERENCES "Agent"("id") ON DELETE SET NULL ON UPDATE CASCADE;
