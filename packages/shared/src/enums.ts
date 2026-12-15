export enum AgentRole {
  DIRECTOR = 'DIRECTOR',
  MARKETING = 'MARKETING',
  CONTENT = 'CONTENT',
  VIDEO_AUTO = 'VIDEO_AUTO',
  EDITOR = 'EDITOR',
  DESIGNER = 'DESIGNER',
  POSTING = 'POSTING',
  SALES = 'SALES',
  SUPPORT = 'SUPPORT',
  FINANCE = 'FINANCE',
  TECH_LEAD = 'TECH_LEAD',
}

export enum AgentStatus {
  IDLE = 'IDLE',
  BUSY = 'BUSY',
  BREAK = 'BREAK',
  OFFLINE = 'OFFLINE',
}

export enum StepStatus {
  PENDING = 'PENDING',
  RUNNING = 'RUNNING',
  AWAITING_HUMAN = 'AWAITING_HUMAN',
  COMPLETED = 'COMPLETED',
  REJECTED = 'REJECTED',
}

export enum ReactionType {
  HEART = 'HEART',
  CLAP = 'CLAP',
  COFFEE = 'COFFEE',
  FIRE = 'FIRE',
}

export type AgentAnim = 'Typing' | 'Walking' | 'Talking' | 'Sitting';

export type AgentCommandType = 'MOVE' | 'STATUS' | 'CHAT' | 'ACTION' | 'EMOTE' | 'CAFE_ITEM' | 'CAFE_JUKEBOX';

/** Biểu cảm nhanh của thành viên (Phần 6.1). Chỉ là hiệu ứng tại chỗ, không đổi trạng thái nhiệm vụ. */
export type EmoteType = 'WAVE' | 'CLAP' | 'HEART' | 'LAUGH' | 'HOP' | 'NOD';

export const EMOTES: EmoteType[] = ['WAVE', 'CLAP', 'HEART', 'LAUGH', 'HOP', 'NOD'];

/** Món cầm tay trong cafe (Phần 6.2). Định nghĩa chi tiết nằm ở cafe62.ts. */
export type CafeItem = 'coffee' | 'milktea' | 'matcha' | 'orange' | 'cake';
