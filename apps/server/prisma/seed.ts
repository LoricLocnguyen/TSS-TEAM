import * as crypto from 'crypto';
import {
  PrismaClient,
  AgentRole as PrismaAgentRole,
  AgentStatus as PrismaAgentStatus,
  StepStatus as PrismaStepStatus,
} from '@prisma/client';
import { AGENT_ROLE_LIST, DEFAULT_AVATAR_MODEL } from '@clb/shared';
import {
  HARNESS_TOOLS,
  HARNESS_SKILLS,
  HARNESS_MODEL_ROUTES,
  HARNESS_AGENT_SKILLS,
} from './harness-seed';

const prisma = new PrismaClient();

/** Sinh mã thành viên ngẫu nhiên khi seed lần đầu; không lưu mã mặc định trong repo public. */
function generateMemberCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(10);
  let out = '';
  for (let i = 0; i < 10; i += 1) out += chars[bytes[i] % chars.length];
  return `MEM-${out}`;
}

const SAMPLE_PIPELINE_TITLE = 'Sản xuất video TikTok';

async function main() {
  console.log('Seeding 11 CLB AI Agents & MemberCodes...');

  const agentIdByRole = new Map<string, string>();

  for (const meta of AGENT_ROLE_LIST) {
    const agent = await prisma.agent.upsert({
      where: { role: meta.role as unknown as PrismaAgentRole },
      update: {
        deskIndex: meta.deskIndex,
        avatarModel: DEFAULT_AVATAR_MODEL,
      },
      create: {
        role: meta.role as unknown as PrismaAgentRole,
        realUserName: meta.defaultMemberPlaceholder,
        avatarModel: DEFAULT_AVATAR_MODEL,
        deskIndex: meta.deskIndex,
        status: PrismaAgentStatus.OFFLINE,
        currentAction: 'Ngồi chờ thành viên kết nối',
      },
    });

    agentIdByRole.set(meta.role, agent.id);

    const existingCode = await prisma.memberCode.findUnique({ where: { agentId: agent.id } });
    if (!existingCode) {
      const code = generateMemberCode();
      await prisma.memberCode.create({ data: { code, agentId: agent.id } });
      // Chỉ in ra console local MỘT LẦN khi seed lần đầu để chủ dự án ghi lại; không lưu vào repo.
      console.log(`[seed] Mã đăng nhập mới cho ${meta.role}: ${code}`);
    }
  }

  // ===== Seed Harness: ToolDefinition, SkillDefinition, ModelRoute, AgentProfile, AgentSkill =====
  console.log('Seeding Harness registry (tools, skills, model routes, agent profiles)...');
  for (const tool of HARNESS_TOOLS) {
    await prisma.toolDefinition.upsert({
      where: { key: tool.key },
      update: {
        name: tool.name,
        purpose: tool.purpose,
        access: tool.access,
        riskLevel: tool.riskLevel as any,
        requiresApproval: tool.requiresApproval,
        enabled: true,
      },
      create: {
        key: tool.key,
        name: tool.name,
        purpose: tool.purpose,
        access: tool.access,
        riskLevel: tool.riskLevel as any,
        requiresApproval: tool.requiresApproval,
        enabled: true,
      },
    });
  }

  const skillIdByKey = new Map<string, string>();
  for (const skill of HARNESS_SKILLS) {
    const row = await prisma.skillDefinition.upsert({
      where: { key: skill.key },
      update: {
        name: skill.name,
        description: skill.description,
        inputSchema: skill.inputSchema as any,
        outputSchema: skill.outputSchema as any,
        allowedTools: [...skill.allowedTools],
        riskLevel: skill.riskLevel as any,
        modelTier: skill.modelTier,
        enabled: true,
      },
      create: {
        key: skill.key,
        name: skill.name,
        description: skill.description,
        inputSchema: skill.inputSchema as any,
        outputSchema: skill.outputSchema as any,
        allowedTools: [...skill.allowedTools],
        riskLevel: skill.riskLevel as any,
        modelTier: skill.modelTier,
        enabled: true,
      },
    });
    skillIdByKey.set(skill.key, row.id);
  }

  for (const route of HARNESS_MODEL_ROUTES) {
    await prisma.modelRoute.upsert({
      where: { key: route.key },
      update: {
        taskType: route.taskType,
        tier: route.tier,
        primaryModelVar: route.primaryModelVar,
        fallbackModelVar: route.fallbackModelVar,
        maxTokens: route.maxTokens,
        enabled: true,
      },
      create: {
        key: route.key,
        taskType: route.taskType,
        tier: route.tier,
        primaryModelVar: route.primaryModelVar,
        fallbackModelVar: route.fallbackModelVar,
        maxTokens: route.maxTokens,
        enabled: true,
      },
    });
  }

  for (const meta of AGENT_ROLE_LIST) {
    const agentId = agentIdByRole.get(meta.role)!;
    const profile = await prisma.agentProfile.upsert({
      where: { agentId },
      update: {
        primaryModelVar: 'FREELLM_MODEL',
        fallbackModelVar: 'FREELLM_MODEL_HEAVY',
        enabled: true,
      },
      create: {
        agentId,
        description: `Hồ sơ Harness cho vai ${meta.role}`,
        primaryModelVar: 'FREELLM_MODEL',
        fallbackModelVar: 'FREELLM_MODEL_HEAVY',
        enabled: true,
        maxSteps: 5,
        maxRetries: 2,
        maxTokens: 4000,
        maxCostUsd: 0.5,
        maxDurationSec: 60,
      },
    });
    for (const skillKey of HARNESS_AGENT_SKILLS[meta.role] || []) {
      const skillId = skillIdByKey.get(skillKey);
      if (!skillId) continue;
      await prisma.agentSkill.upsert({
        where: { agentProfileId_skillId: { agentProfileId: profile.id, skillId } },
        update: { enabled: true },
        create: { agentProfileId: profile.id, skillId, enabled: true },
      });
    }
  }

  const existingSample = await prisma.taskPipeline.findFirst({
    where: { title: SAMPLE_PIPELINE_TITLE },
  });

  if (!existingSample) {
    const sampleSteps = [
      { title: 'Viết kịch bản', role: 'CONTENT' },
      { title: 'Dựng video', role: 'VIDEO_AUTO' },
      { title: 'Chỉnh sửa video', role: 'EDITOR' },
      { title: 'Duyệt nội dung', role: 'DIRECTOR' },
      { title: 'Đăng bài', role: 'POSTING' },
    ];

    const now = new Date();
    const pipeline = await prisma.taskPipeline.create({
      data: {
        title: SAMPLE_PIPELINE_TITLE,
        description: 'Dây chuyền mẫu sản xuất video TikTok cho CLB AI Agent',
        currentStep: 1,
        status: 'RUNNING',
        steps: {
          create: sampleSteps.map((s, idx) => ({
            stepOrder: idx + 1,
            title: s.title,
            status: idx === 0 ? PrismaStepStatus.RUNNING : PrismaStepStatus.PENDING,
            assignedAgentId: agentIdByRole.get(s.role)!,
            inputPayload: idx === 0 ? { topic: 'Giới thiệu hoạt động CLB AI Agent tuần này' } : undefined,
            startedAt: idx === 0 ? now : null,
          })),
        },
      },
      include: { steps: { orderBy: { stepOrder: 'asc' } } },
    });

    const firstStep = pipeline.steps[0];
    if (firstStep) {
      await prisma.stepTransitionLog.create({
        data: {
          pipelineId: pipeline.id,
          stepId: firstStep.id,
          fromStatus: null,
          toStatus: PrismaStepStatus.RUNNING,
          actorAgentId: firstStep.assignedAgentId,
          note: 'Khởi tạo dây chuyền mẫu',
        },
      });
    }
    console.log(`Seeded sample pipeline "${SAMPLE_PIPELINE_TITLE}" (id=${pipeline.id}).`);
  } else {
    console.log(`Sample pipeline "${SAMPLE_PIPELINE_TITLE}" already exists (id=${existingSample.id}).`);
  }

  console.log('Seed completed: 11 agents, 11 member codes & sample pipeline ready.');
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
