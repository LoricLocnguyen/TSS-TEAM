/**
 * Dữ liệu seed cho Harness. Chỉ chứa tên biến môi trường và cấu hình an toàn,
 * tuyệt đối không chứa API key hay secret.
 */

export const HARNESS_TOOLS = [
  {
    key: 'memory.read',
    name: 'Đọc bộ nhớ dự án đã duyệt',
    purpose: 'Đọc các mục ProjectMemory đã được Giám đốc duyệt và không phải dữ liệu mẫu.',
    access: 'READ',
    riskLevel: 'LOW',
    requiresApproval: false,
  },
  {
    key: 'content.propose',
    name: 'Đề xuất nội dung',
    purpose: 'Tạo đề xuất caption/bài đăng để đưa vào change set chờ duyệt.',
    access: 'WRITE',
    riskLevel: 'MEDIUM',
    requiresApproval: true,
  },
  {
    key: 'analytics.read',
    name: 'Đọc số liệu hiệu quả',
    purpose: 'Đọc số liệu kênh khi đã kết nối thật. Chưa kết nối thì trả trạng thái BLOCKED.',
    access: 'READ',
    riskLevel: 'LOW',
    requiresApproval: false,
  },
] as const;

export const HARNESS_SKILLS = [
  {
    key: 'content.caption',
    name: 'Viết caption',
    description: 'Viết caption ngắn cho kênh nội dung, trả về JSON {title, caption}.',
    inputSchema: {
      type: 'object',
      required: ['brief'],
      properties: {
        brief: { type: 'string' },
        title: { type: 'string' },
        channel: { type: 'string' },
      },
    },
    outputSchema: {
      type: 'object',
      required: ['title', 'caption'],
      properties: {
        title: { type: 'string', minLength: 1, maxLength: 200 },
        caption: { type: 'string', minLength: 1, maxLength: 4000 },
      },
    },
    allowedTools: ['memory.read', 'content.propose'],
    riskLevel: 'MEDIUM',
    modelTier: 'LIGHT',
  },
  {
    key: 'marketing.plan',
    name: 'Lập kế hoạch nội dung',
    description: 'Đề xuất dàn ý chiến dịch và lịch nội dung, trả về JSON {title, caption}.',
    inputSchema: {
      type: 'object',
      required: ['brief'],
      properties: { brief: { type: 'string' }, title: { type: 'string' } },
    },
    outputSchema: {
      type: 'object',
      required: ['title', 'caption'],
      properties: { title: { type: 'string' }, caption: { type: 'string' } },
    },
    allowedTools: ['memory.read'],
    riskLevel: 'MEDIUM',
    modelTier: 'HEAVY',
  },
  {
    key: 'research.summary',
    name: 'Tóm tắt nghiên cứu',
    description: 'Tóm tắt ghi chú nghiên cứu thành JSON {title, caption}.',
    inputSchema: {
      type: 'object',
      required: ['brief'],
      properties: { brief: { type: 'string' }, title: { type: 'string' } },
    },
    outputSchema: {
      type: 'object',
      required: ['title', 'caption'],
      properties: { title: { type: 'string' }, caption: { type: 'string' } },
    },
    allowedTools: ['memory.read'],
    riskLevel: 'LOW',
    modelTier: 'LIGHT',
  },
] as const;

export const HARNESS_MODEL_ROUTES = [
  {
    key: 'LIGHT',
    taskType: 'content.caption',
    tier: 'LIGHT',
    primaryModelVar: 'FREELLM_MODEL',
    fallbackModelVar: 'FREELLM_MODEL_HEAVY',
    maxTokens: 1200,
  },
  {
    key: 'HEAVY',
    taskType: 'marketing.plan',
    tier: 'HEAVY',
    primaryModelVar: 'FREELLM_MODEL_HEAVY',
    fallbackModelVar: 'FREELLM_MODEL',
    maxTokens: 1800,
  },
  {
    key: 'CRITIC',
    taskType: 'critic',
    tier: 'CRITIC',
    primaryModelVar: 'FREELLM_MODEL_CRITIC',
    fallbackModelVar: 'FREELLM_MODEL',
    maxTokens: 800,
  },
] as const;

export const HARNESS_AGENT_SKILLS: Record<string, string[]> = {
  CONTENT: ['content.caption'],
  MARKETING: ['marketing.plan', 'research.summary'],
  SUPPORT: ['research.summary'],
};
