-- Rollback an toàn migration harness_core (Vòng 1A).
-- Chỉ gỡ bảng/enum mới của Harness; KHÔNG đụng bảng cũ (Agent, MemberCode, TaskPipeline, PipelineStep...).
-- Chạy trên database/schema test riêng sau khi đã sao lưu; không chạy trên DB dev thật khi chưa duyệt.

DROP TABLE IF EXISTS "ChangeSnapshot" CASCADE;
DROP TABLE IF EXISTS "Approval" CASCADE;
DROP TABLE IF EXISTS "ChangeSetItem" CASCADE;
DROP TABLE IF EXISTS "TrashEntry" CASCADE;
DROP TABLE IF EXISTS "VerificationResult" CASCADE;
DROP TABLE IF EXISTS "ToolCall" CASCADE;
DROP TABLE IF EXISTS "RunStep" CASCADE;
DROP TABLE IF EXISTS "ChangeSet" CASCADE;
DROP TABLE IF EXISTS "Run" CASCADE;
DROP TABLE IF EXISTS "TraceEvent" CASCADE;
DROP TABLE IF EXISTS "CostLedger" CASCADE;
DROP TABLE IF EXISTS "Budget" CASCADE;
DROP TABLE IF EXISTS "ProjectMemory" CASCADE;
DROP TABLE IF EXISTS "ContentEntry" CASCADE;
DROP TABLE IF EXISTS "AgentSkill" CASCADE;
DROP TABLE IF EXISTS "AgentProfile" CASCADE;
DROP TABLE IF EXISTS "ModelRoute" CASCADE;
DROP TABLE IF EXISTS "ToolDefinition" CASCADE;
DROP TABLE IF EXISTS "SkillDefinition" CASCADE;

DROP TYPE IF EXISTS "RunStatus";
DROP TYPE IF EXISTS "VerificationStatus";
DROP TYPE IF EXISTS "ChangeSetStatus";
DROP TYPE IF EXISTS "ChangeSetKind";
DROP TYPE IF EXISTS "RiskLevel";
DROP TYPE IF EXISTS "ApprovalDecision";
DROP TYPE IF EXISTS "MemoryType";
DROP TYPE IF EXISTS "MemoryStatus";
DROP TYPE IF EXISTS "BudgetScope";
