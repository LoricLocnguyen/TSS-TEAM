import { AgentRole, AgentStatus, ReactionType } from '@clb/shared';

/**
 * Bảng màu duy nhất cho văn phòng 3D CLB AI Agent.
 * Phong cách "modern office": gỗ–kem làm nền, teal–aqua làm điểm nhấn,
 * xanh lá + san hô + vàng ấm chỉ dùng cho chi tiết nhỏ.
 * Mọi vật liệu Three.js, biển hiệu, nameplate phải tham chiếu từ đây
 * (không rải hex rời rạc trong component).
 */
export const PALETTE = {
  // Nền & kiến trúc
  floorWood: '#C9B58F',
  floorWoodLight: '#D2BE98',
  floorSeam: 'rgba(120, 96, 64, 0.32)',
  floorSheen: 'rgba(255, 249, 238, 0.10)',
  wallCream: '#E9E2D3',
  wallCreamShade: '#DED6C5',
  tealBase: '#5F888C',
  tealBaseDark: '#4F7276',
  partitionWood: '#B3A184',

  // Điểm nhấn
  aqua: '#57BFC0',
  seaBlue: '#5D9EB5',
  seaBlueDark: '#4E8AA0',
  plantGreen: '#56856A',
  coral: '#E88772',
  warmYellow: '#E5B95F',

  // Nội thất
  deskWood: '#80664B',
  deskWoodDark: '#6B5540',
  slate: '#344653',
  slateDeep: '#2A3A45',
  chairFabric: '#4A6473',
  chairFabricDark: '#3E5563',
  metalSoft: '#7C8B90',
  clayPot: '#A98A6A',
  ivoryText: '#F4F1E8',
  ivoryShade: '#DDD8CB',

  // Thảm chia khu (cùng họ teal xám, chỉ khác sắc độ)
  rugA: '#7E9798',
  rugB: '#8A9C9C',
  rugC: '#74898C',
  rugD: '#839595',
  rugE: '#8D9C99',
  rugF: '#7D9294',

  // Kính, màn hình, thiết bị
  glass: '#BFDDE0',
  screenDeep: '#13202F',
  screenGlow: '#7FA8B8',
  pipelineWaiting: '#3C4E5E',
  serverBody: '#2E4048',
  holoBase: '#2B3F49',
  wire: '#4A5762',
  nearBlack: '#202A32',

  // Ánh sáng (dùng chung cho ngày & đêm, chỉ khác cường độ)
  sunWarm: '#FFF1DC',
  ambientWarm: '#F4F1E8',

  // Nền trời / sương mù (dùng chung cho ngày & đêm)
  skyDay: '#D7E5E7',
  skyNight: '#12202F',
  cityDay: '#9DB4B7',
  cityNight: '#0E1826',
  windowDay: '#E4F1F1',
  windowNight: '#C9D6C4',
  windowGlowDay: '#B7DCDE',
  windowGlowNight: '#7F9273',

  // Vỏ UI (dock, panel kính, thẻ tên)
  navyPanel: '#17263A',
  navyPanelDeep: '#101B28',
  navyPanelSoft: '#1C2E44',
  navyBorder: '#2E4257',
} as const;

/** Các màu nhấn nhỏ (biển hiệu, ghim bảng, đồ trang trí). */
export const ACCENT_SWATCHES = [
  PALETTE.warmYellow,
  PALETTE.coral,
  PALETTE.plantGreen,
  PALETTE.seaBlue,
  PALETTE.clayPot,
  PALETTE.aqua,
];

/** Màu gáy sách trên kệ (trong họ palette, không neon). */
export const BOOK_COLORS = [
  PALETTE.coral,
  PALETTE.seaBlue,
  PALETTE.plantGreen,
  PALETTE.warmYellow,
  PALETTE.clayPot,
  PALETTE.aqua,
];

export interface RoleVisualStyle {
  displayName: string;
  accentHex: string;
  bodyHex: string;
  sleeveHex: string;
  pantsHex: string;
  hairHex: string;
  skinHex: string;
  zoneLabel: string;
}

export const ROLE_VISUAL_STYLES: Record<AgentRole, RoleVisualStyle> = {
  [AgentRole.DIRECTOR]: {
    displayName: 'Giám đốc',
    accentHex: '#ffd166',
    bodyHex: '#22386b',
    sleeveHex: '#22386b',
    pantsHex: '#1b2440',
    hairHex: '#20242c',
    skinHex: '#a9743f',
    zoneLabel: 'GIÁM ĐỐC',
  },
  [AgentRole.MARKETING]: {
    displayName: 'Marketing',
    accentHex: '#ff9f1c',
    bodyHex: '#e07b39',
    sleeveHex: '#e07b39',
    pantsHex: '#3a3f4a',
    hairHex: '#20242c',
    skinHex: '#f2c49b',
    zoneLabel: 'SÁNG TẠO',
  },
  [AgentRole.CONTENT]: {
    displayName: 'Content',
    accentHex: '#c77dff',
    bodyHex: '#7a4fa3',
    sleeveHex: '#7a4fa3',
    pantsHex: '#463a5e',
    hairHex: '#191c22',
    skinHex: '#f2c49b',
    zoneLabel: 'SÁNG TẠO',
  },
  [AgentRole.VIDEO_AUTO]: {
    displayName: 'Video Auto',
    accentHex: '#17b6c9',
    bodyHex: '#1f8a8a',
    sleeveHex: '#2b2f38',
    pantsHex: '#232833',
    hairHex: '#20242c',
    skinHex: '#f2c49b',
    zoneLabel: 'STUDIO',
  },
  [AgentRole.EDITOR]: {
    displayName: 'Editor',
    accentHex: '#22c55e',
    bodyHex: '#3f9e4d',
    sleeveHex: '#3f9e4d',
    pantsHex: '#2c4630',
    hairHex: '#20242c',
    skinHex: '#f2c49b',
    zoneLabel: 'STUDIO',
  },
  [AgentRole.DESIGNER]: {
    displayName: 'Designer',
    accentHex: '#ef476f',
    bodyHex: '#c94f8e',
    sleeveHex: '#c94f8e',
    pantsHex: '#6e2a4a',
    hairHex: '#f28bb4',
    skinHex: '#f2c49b',
    zoneLabel: 'SÁNG TẠO',
  },
  [AgentRole.POSTING]: {
    displayName: 'Posting',
    accentHex: '#f2c230',
    bodyHex: '#f2c230',
    sleeveHex: '#f2c230',
    pantsHex: '#333842',
    hairHex: '#20242c',
    skinHex: '#f2c49b',
    zoneLabel: 'VẬN HÀNH',
  },
  [AgentRole.SALES]: {
    displayName: 'Sales',
    accentHex: '#7fb2e0',
    bodyHex: '#7fb2e0',
    sleeveHex: '#7fb2e0',
    pantsHex: '#2c3644',
    hairHex: '#20242c',
    skinHex: '#f2c49b',
    zoneLabel: 'VẬN HÀNH',
  },
  [AgentRole.SUPPORT]: {
    displayName: 'Support',
    accentHex: '#4dabf7',
    bodyHex: '#2b5ea7',
    sleeveHex: '#2b5ea7',
    pantsHex: '#26314a',
    hairHex: '#191c22',
    skinHex: '#f2c49b',
    zoneLabel: 'VẬN HÀNH',
  },
  [AgentRole.FINANCE]: {
    displayName: 'Finance',
    accentHex: '#51cf66',
    bodyHex: '#3e7d4e',
    sleeveHex: '#e8e6df',
    pantsHex: '#2c3138',
    hairHex: '#2a2320',
    skinHex: '#f2c49b',
    zoneLabel: 'TÀI CHÍNH & TECH',
  },
  [AgentRole.TECH_LEAD]: {
    displayName: 'Tech Lead',
    accentHex: '#e0a458',
    bodyHex: '#cbb59a',
    sleeveHex: '#3b4252',
    pantsHex: '#33424a',
    hairHex: '#20242c',
    skinHex: '#f2c49b',
    zoneLabel: 'TÀI CHÍNH & TECH',
  },
};

export const STATUS_VISUAL: Record<
  AgentStatus,
  { label: string; dotColor: string; glowColor: string }
> = {
  [AgentStatus.IDLE]: {
    label: 'Đang rảnh',
    dotColor: '#22c55e',
    glowColor: 'rgba(34, 197, 94, 0.7)',
  },
  [AgentStatus.BUSY]: {
    label: 'Đang bận',
    dotColor: '#ef4444',
    glowColor: 'rgba(239, 68, 68, 0.8)',
  },
  [AgentStatus.BREAK]: {
    label: 'Nghỉ giải lao',
    dotColor: '#facc15',
    glowColor: 'rgba(250, 204, 21, 0.75)',
  },
  [AgentStatus.OFFLINE]: {
    label: 'Ngoại tuyến',
    dotColor: '#94a3b8',
    glowColor: 'rgba(148, 163, 184, 0.4)',
  },
};

export const REACTION_EMOJI: Record<ReactionType, string> = {
  [ReactionType.HEART]: '❤️',
  [ReactionType.CLAP]: '👏',
  [ReactionType.COFFEE]: '☕',
  [ReactionType.FIRE]: '🔥',
};

export type CameraPresetKey = 'overview' | 'desks' | 'meeting' | 'lounge' | 'cafe' | 'myDesk';

export const CAMERA_PRESETS: Record<
  CameraPresetKey,
  { label: string; position: [number, number, number]; target: [number, number, number] }
> = {
  overview: {
    label: '🏠 Toàn cảnh',
    // Giá trị dự phòng; CameraRig tự tính lại theo mặt bằng mới + panel phải.
    position: [26, 28, 31],
    target: [2.5, 1.0, 0.5],
  },
  desks: {
    label: '💻 Khu bàn việc',
    position: [-8, 15, 19],
    target: [-3, 1.1, -1.5],
  },
  meeting: {
    label: '🗣️ Phòng họp',
    // Hạ góc nhìn để thấy bàn họp qua vách kính, không bị tấm trần che.
    position: [7.5, 6.6, 19.5],
    target: [0.5, 1.0, 10.0],
  },
  lounge: {
    label: '☕ Khu thư giãn',
    position: [16, 12, 19],
    target: [11.4, 1.0, 8.6],
  },
  cafe: {
    label: '☕ Phòng cafe',
    // Giá trị dự phòng; CameraRig tự canh theo vùng cafe.
    position: [44, 20, 24],
    target: [27.5, 1.0, 0],
  },
  myDesk: {
    label: '🪑 Bàn của tôi',
    position: [0, 0, 0], // sẽ được cập nhật động
    target: [0, 1.1, 0],
  },
};
