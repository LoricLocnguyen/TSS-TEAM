import 'reflect-metadata';
process.env.NODE_ENV = 'test';
process.env.SKIP_REDIS = 'true';

import { execSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { PrismaClient } from '@prisma/client';

function readEnvDatabaseUrl(): string {
  const envPath = path.resolve(__dirname, '..', '.env');
  const raw = fs.readFileSync(envPath, 'utf-8');
  const line = raw.split(/\r?\n/).find((l) => l.trim().startsWith('DATABASE_URL='));
  if (!line) throw new Error('DATABASE_URL not found');
  return line.slice(line.indexOf('=') + 1).trim().replace(/^"|"$/g, '');
}

function withSchema(url: string, schema: string): string {
  return `${url.split('?')[0]}?schema=${schema}`;
}

describe('Vòng 1B — Rollback migration trên database test riêng', () => {
  const schemaName = `rollback_test_${Date.now()}`;
  const baseUrl = readEnvDatabaseUrl();
  const testUrl = withSchema(baseUrl, schemaName);
  let prisma: PrismaClient;

  beforeAll(async () => {
    const serverDir = path.resolve(__dirname, '..');
    const env = { ...process.env, DATABASE_URL: testUrl };
    execSync('npx prisma migrate deploy', { cwd: serverDir, env, stdio: 'pipe', timeout: 120000 });
    execSync('npx ts-node prisma/seed.ts', { cwd: serverDir, env, stdio: 'pipe', timeout: 120000 });
    prisma = new PrismaClient({ datasourceUrl: testUrl });
  }, 240000);

  afterAll(async () => {
    if (prisma) {
      try {
        await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
      } catch {
        // bỏ qua
      }
      await prisma.$disconnect();
    }
  });

  const listTables = async (): Promise<string[]> => {
    const rows = await prisma.$queryRawUnsafe<Array<{ table_name: string }>>(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = '${schemaName}'`,
    );
    return rows.map((r) => r.table_name);
  };

  const executeRollback = async (relativeSql: string) => {
    const raw = fs.readFileSync(path.resolve(__dirname, '..', relativeSql), 'utf-8');
    const cleaned = raw
      .split(/\r?\n/)
      .filter((line) => !line.trim().startsWith('--'))
      .join('\n');
    const statements = cleaned.split(';').map((s) => s.trim()).filter(Boolean);
    for (const sql of statements) {
      await prisma.$executeRawUnsafe(sql);
    }
  };

  it('rollback gỡ toàn bộ bảng/enum mới nhưng giữ nguyên bảng cũ và dữ liệu mẫu', async () => {
    const harnessTables = [
      'AgentProfile', 'SkillDefinition', 'AgentSkill', 'ToolDefinition', 'ModelRoute',
      'Run', 'RunStep', 'ToolCall', 'VerificationResult', 'ChangeSet', 'ChangeSetItem',
      'Approval', 'ChangeSnapshot', 'TrashEntry', 'Budget', 'CostLedger', 'TraceEvent',
      'ProjectMemory', 'ContentEntry', 'ContentColumnLog',
    ];
    const round0Tables = ['AuditLog', 'IdempotencyRecord'];
    const oldTables = ['Agent', 'MemberCode', 'TaskPipeline', 'TaskStep', 'ChatMessage', 'GuestInteraction'];

    // Trước rollback: đủ bảng mới + bảng cũ + dữ liệu seed.
    const before = await listTables();
    for (const t of [...harnessTables, ...round0Tables, ...oldTables]) {
      expect(before).toContain(t);
    }
    const agentsBefore = await prisma.$queryRawUnsafe<Array<{ c: number }>>('SELECT COUNT(*)::int AS c FROM "Agent"');
    const pipelinesBefore = await prisma.$queryRawUnsafe<Array<{ c: number }>>('SELECT COUNT(*)::int AS c FROM "TaskPipeline"');
    const stepsBefore = await prisma.$queryRawUnsafe<Array<{ c: number }>>('SELECT COUNT(*)::int AS c FROM "TaskStep"');
    expect(agentsBefore[0].c).toBe(11);
    expect(pipelinesBefore[0].c).toBeGreaterThanOrEqual(1);
    expect(stepsBefore[0].c).toBeGreaterThanOrEqual(1);

    // Rollback ngược Vòng 2 trước, rồi harness_core, rồi round0_security (chỉ drop bảng/enum mới).
    await executeRollback('prisma/rollback/content_kanban.down.sql');
    const afterKanban = await listTables();
    expect(afterKanban).not.toContain('ContentColumnLog');
    expect(afterKanban).toContain('ContentEntry');

    await executeRollback('prisma/rollback/harness_core.down.sql');
    const afterHarness = await listTables();
    for (const t of harnessTables) expect(afterHarness).not.toContain(t);
    for (const t of [...round0Tables, ...oldTables]) expect(afterHarness).toContain(t);

    await executeRollback('prisma/rollback/round0_security.down.sql');
    const after = await listTables();
    for (const t of [...harnessTables, ...round0Tables]) expect(after).not.toContain(t);
    for (const t of oldTables) expect(after).toContain(t);

    // Enum mới đã bị gỡ.
    const enumRows = await prisma.$queryRawUnsafe<Array<{ typname: string }>>(
      `SELECT t.typname FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = '${schemaName}' AND t.typname IN ('RunStatus','ChangeSetStatus','RiskLevel','MemoryType','BudgetScope')`,
    );
    expect(enumRows).toHaveLength(0);

    // Dữ liệu cũ còn nguyên vẹn sau rollback.
    const agentsAfter = await prisma.$queryRawUnsafe<Array<{ c: number }>>('SELECT COUNT(*)::int AS c FROM "Agent"');
    const codesAfter = await prisma.$queryRawUnsafe<Array<{ c: number }>>('SELECT COUNT(*)::int AS c FROM "MemberCode"');
    const pipelinesAfter = await prisma.$queryRawUnsafe<Array<{ c: number }>>('SELECT COUNT(*)::int AS c FROM "TaskPipeline"');
    const stepsAfter = await prisma.$queryRawUnsafe<Array<{ c: number }>>('SELECT COUNT(*)::int AS c FROM "TaskStep"');
    expect(agentsAfter[0].c).toBe(11);
    expect(codesAfter[0].c).toBe(11);
    expect(pipelinesAfter[0].c).toBe(pipelinesBefore[0].c);
    expect(stepsAfter[0].c).toBe(stepsBefore[0].c);
    const samplePipeline = await prisma.$queryRawUnsafe<Array<{ title: string }>>('SELECT title FROM "TaskPipeline" LIMIT 1');
    expect(samplePipeline[0]?.title).toBeTruthy();
  });
});
