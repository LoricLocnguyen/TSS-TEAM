import {
  PrismaClient,
  AgentRole as PrismaAgentRole,
  AgentStatus as PrismaAgentStatus,
  StepStatus as PrismaStepStatus,
} from '@prisma/client';
import { AGENT_ROLE_LIST, DEFAULT_AVATAR_MODEL } from '@clb/shared';

const prisma = new PrismaClient();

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

    await prisma.memberCode.upsert({
      where: { agentId: agent.id },
      update: { code: meta.defaultMemberCode },
      create: {
        code: meta.defaultMemberCode,
        agentId: agent.id,
      },
    });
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
