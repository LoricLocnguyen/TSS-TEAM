import { AgentRole } from './enums';

export interface Vector3Position {
  x: number;
  y: number;
  z: number;
  rotationY?: number;
}

export interface AgentRoleMetadata {
  role: AgentRole;
  displayName: string;
  deskIndex: number;
  defaultMemberPlaceholder: string;
  defaultMemberCode: string;
  deskPosition: Vector3Position;
}

export const DEFAULT_AVATAR_MODEL = '/models/agent-voxel.glb';

export const AGENT_ROLE_LIST: AgentRoleMetadata[] = [
  {
    role: AgentRole.DIRECTOR,
    displayName: 'Giám đốc',
    deskIndex: 1,
    defaultMemberPlaceholder: '[Thành viên - Giám đốc]',
    defaultMemberCode: 'CLB-DIRECTOR',
    deskPosition: { x: 6, y: 0, z: 7.05, rotationY: Math.PI },
  },
  {
    role: AgentRole.MARKETING,
    displayName: 'Marketing',
    deskIndex: 2,
    defaultMemberPlaceholder: '[Thành viên - Marketing]',
    defaultMemberCode: 'CLB-MARKETING',
    deskPosition: { x: -11, y: 0, z: 5.05, rotationY: Math.PI },
  },
  {
    role: AgentRole.CONTENT,
    displayName: 'Content',
    deskIndex: 3,
    defaultMemberPlaceholder: '[Thành viên - Content]',
    defaultMemberCode: 'CLB-CONTENT',
    deskPosition: { x: -2, y: 0, z: 5.05, rotationY: Math.PI },
  },
  {
    role: AgentRole.VIDEO_AUTO,
    displayName: 'Video Auto',
    deskIndex: 4,
    defaultMemberPlaceholder: '[Thành viên - Video Auto]',
    defaultMemberCode: 'CLB-VIDEO-AUTO',
    deskPosition: { x: -9.5, y: 0, z: -7.45, rotationY: Math.PI },
  },
  {
    role: AgentRole.EDITOR,
    displayName: 'Editor',
    deskIndex: 5,
    defaultMemberPlaceholder: '[Thành viên - Editor]',
    defaultMemberCode: 'CLB-EDITOR',
    deskPosition: { x: -4.5, y: 0, z: -7.45, rotationY: Math.PI },
  },
  {
    role: AgentRole.DESIGNER,
    displayName: 'Designer',
    deskIndex: 6,
    defaultMemberPlaceholder: '[Thành viên - Designer]',
    defaultMemberCode: 'CLB-DESIGNER',
    deskPosition: { x: -6.5, y: 0, z: 5.05, rotationY: Math.PI },
  },
  {
    role: AgentRole.POSTING,
    displayName: 'Posting',
    deskIndex: 7,
    defaultMemberPlaceholder: '[Thành viên - Posting]',
    defaultMemberCode: 'CLB-POSTING',
    deskPosition: { x: 14.5, y: 0, z: -7.95, rotationY: Math.PI },
  },
  {
    role: AgentRole.SALES,
    displayName: 'Sales',
    deskIndex: 8,
    defaultMemberPlaceholder: '[Thành viên - Sales]',
    defaultMemberCode: 'CLB-SALES',
    deskPosition: { x: 14.5, y: 0, z: -0.95, rotationY: Math.PI },
  },
  {
    role: AgentRole.SUPPORT,
    displayName: 'Support',
    deskIndex: 9,
    defaultMemberPlaceholder: '[Thành viên - Support]',
    defaultMemberCode: 'CLB-SUPPORT',
    deskPosition: { x: 14.5, y: 0, z: 6.05, rotationY: Math.PI },
  },
  {
    role: AgentRole.FINANCE,
    displayName: 'Finance',
    deskIndex: 10,
    defaultMemberPlaceholder: '[Thành viên - Finance]',
    defaultMemberCode: 'CLB-FINANCE',
    deskPosition: { x: 9.5, y: 0, z: -7.95, rotationY: Math.PI },
  },
  {
    role: AgentRole.TECH_LEAD,
    displayName: 'Tech Lead',
    deskIndex: 11,
    defaultMemberPlaceholder: '[Thành viên - Tech Lead]',
    defaultMemberCode: 'CLB-TECH-LEAD',
    deskPosition: { x: 4.5, y: 0, z: -7.95, rotationY: Math.PI },
  },
];

export const AGENT_ROLE_BY_KEY: Record<AgentRole, AgentRoleMetadata> =
  AGENT_ROLE_LIST.reduce((acc, item) => {
    acc[item.role] = item;
    return acc;
  }, {} as Record<AgentRole, AgentRoleMetadata>);
