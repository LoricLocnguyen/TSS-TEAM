import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { AGENT_ROLE_BY_KEY, AgentRole, AgentStatus } from '@clb/shared';
import { PALETTE, ROLE_VISUAL_STYLES } from '../../config/officeTheme';
import { useOfficeStore } from '../../stores/officeStore';
import { AgentRecord } from '../../types/office';

interface DeskStationProps {
  agent: AgentRecord;
  index: number;
}

// Create 3D nameplate texture
function createNameplateTexture(name: string, role: string, accentColor: string): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 64;
  const cx = cv.getContext('2d')!;
  cx.fillStyle = PALETTE.navyPanel;
  cx.fillRect(0, 0, 256, 64);
  cx.fillStyle = accentColor;
  cx.fillRect(0, 0, 6, 64);
  cx.fillStyle = PALETTE.ivoryText;
  cx.font = 'bold 20px Arial, sans-serif';
  cx.textAlign = 'left';
  cx.textBaseline = 'middle';
  cx.fillText(name, 16, 20);
  cx.fillStyle = accentColor;
  cx.font = '14px Arial, sans-serif';
  cx.fillText(role, 16, 44);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Role-specific desk items
function DeskItems({ role, deskWidth, accentColor, agentName, agentRoleDisplay }: {
  role: string;
  deskWidth: number;
  accentColor: string;
  agentName: string;
  agentRoleDisplay: string;
}) {
  const roleItems: Record<string, Array<{
    model: 'box' | 'cylinder' | 'sphere';
    position: [number, number, number];
    scale: [number, number, number];
    color: string;
    emissive?: string;
    emissiveIntensity?: number;
  }>> = {
    DIRECTOR: [
      { model: 'box', position: [-2.0, 1.25, -0.2], scale: [0.6, 0.8, 0.4], color: PALETTE.deskWood },
      { model: 'cylinder', position: [1.8, 1.3, -0.3], scale: [0.15, 0.4, 0.15], color: PALETTE.warmYellow, emissive: PALETTE.warmYellow, emissiveIntensity: 0.5 },
      { model: 'box', position: [-1.5, 1.2, 0.5], scale: [0.4, 0.3, 0.3], color: PALETTE.plantGreen },
      { model: 'box', position: [1.2, 1.18, 0.4], scale: [0.35, 0.05, 0.5], color: PALETTE.ivoryText },
    ],
    MARKETING: [
      { model: 'cylinder', position: [1.5, 1.3, -0.2], scale: [0.2, 0.5, 0.2], color: PALETTE.coral, emissive: PALETTE.coral, emissiveIntensity: 0.4 },
      { model: 'box', position: [-1.6, 1.18, 0.3], scale: [0.5, 0.05, 0.7], color: PALETTE.ivoryText },
      { model: 'sphere', position: [1.0, 1.25, 0.4], scale: [0.15, 0.15, 0.15], color: PALETTE.coral, emissive: PALETTE.coral, emissiveIntensity: 0.3 },
    ],
    CONTENT: [
      { model: 'box', position: [1.5, 1.25, -0.1], scale: [0.3, 0.4, 0.2], color: PALETTE.seaBlue },
      { model: 'cylinder', position: [1.2, 1.2, 0.3], scale: [0.1, 0.15, 0.1], color: PALETTE.aqua, emissive: PALETTE.aqua, emissiveIntensity: 0.3 },
      { model: 'box', position: [-1.6, 1.18, 0.2], scale: [0.4, 0.05, 0.6], color: PALETTE.ivoryText },
      { model: 'box', position: [-1.2, 1.25, -0.3], scale: [0.25, 0.35, 0.15], color: PALETTE.plantGreen },
    ],
    VIDEO_AUTO: [
      { model: 'box', position: [1.5, 1.3, -0.1], scale: [0.4, 0.3, 0.5], color: PALETTE.tealBase },
      { model: 'cylinder', position: [1.7, 1.4, -0.3], scale: [0.12, 0.2, 0.12], color: PALETTE.aqua, emissive: PALETTE.aqua, emissiveIntensity: 0.6 },
      { model: 'box', position: [-1.6, 1.18, 0.3], scale: [0.5, 0.05, 0.7], color: PALETTE.slateDeep },
      { model: 'sphere', position: [1.0, 1.25, 0.4], scale: [0.12, 0.12, 0.12], color: PALETTE.warmYellow },
    ],
    EDITOR: [
      { model: 'box', position: [1.5, 1.25, -0.1], scale: [0.5, 0.05, 0.6], color: PALETTE.plantGreen },
      { model: 'cylinder', position: [1.2, 1.2, 0.4], scale: [0.1, 0.15, 0.1], color: PALETTE.plantGreen, emissive: PALETTE.plantGreen, emissiveIntensity: 0.4 },
      { model: 'box', position: [-1.6, 1.18, 0.2], scale: [0.4, 0.05, 0.6], color: PALETTE.ivoryText },
      { model: 'box', position: [-1.2, 1.25, -0.3], scale: [0.3, 0.4, 0.1], color: PALETTE.warmYellow },
    ],
    DESIGNER: [
      { model: 'box', position: [1.5, 1.25, -0.1], scale: [0.6, 0.4, 0.4], color: PALETTE.coral },
      { model: 'cylinder', position: [1.8, 1.3, 0.2], scale: [0.1, 0.2, 0.1], color: PALETTE.coral, emissive: PALETTE.coral, emissiveIntensity: 0.3 },
      { model: 'box', position: [-1.6, 1.18, 0.3], scale: [0.5, 0.05, 0.7], color: PALETTE.coral },
      { model: 'sphere', position: [1.0, 1.25, 0.4], scale: [0.15, 0.15, 0.15], color: PALETTE.aqua },
    ],
    POSTING: [
      { model: 'box', position: [1.5, 1.25, -0.1], scale: [0.4, 0.5, 0.1], color: PALETTE.warmYellow, emissive: PALETTE.warmYellow, emissiveIntensity: 0.3 },
      { model: 'box', position: [-1.6, 1.18, 0.3], scale: [0.5, 0.05, 0.7], color: PALETTE.ivoryText },
      { model: 'cylinder', position: [1.2, 1.25, 0.3], scale: [0.12, 0.2, 0.12], color: PALETTE.seaBlue },
    ],
    SALES: [
      { model: 'box', position: [1.5, 1.25, -0.1], scale: [0.4, 0.3, 0.2], color: PALETTE.seaBlue },
      { model: 'cylinder', position: [1.2, 1.3, 0.3], scale: [0.1, 0.2, 0.1], color: PALETTE.seaBlue, emissive: PALETTE.seaBlue, emissiveIntensity: 0.3 },
      { model: 'box', position: [-1.6, 1.18, 0.2], scale: [0.4, 0.05, 0.6], color: PALETTE.ivoryText },
      { model: 'sphere', position: [1.8, 1.25, -0.2], scale: [0.15, 0.15, 0.15], color: PALETTE.plantGreen, emissive: PALETTE.plantGreen, emissiveIntensity: 0.3 },
    ],
    SUPPORT: [
      { model: 'box', position: [1.5, 1.25, -0.1], scale: [0.4, 0.4, 0.15], color: PALETTE.seaBlue },
      { model: 'cylinder', position: [1.7, 1.3, 0.1], scale: [0.08, 0.15, 0.08], color: PALETTE.seaBlue, emissive: PALETTE.seaBlue, emissiveIntensity: 0.4 },
      { model: 'box', position: [-1.6, 1.18, 0.2], scale: [0.5, 0.05, 0.7], color: PALETTE.ivoryText },
      { model: 'box', position: [1.0, 1.25, 0.4], scale: [0.3, 0.35, 0.1], color: PALETTE.plantGreen },
    ],
    FINANCE: [
      { model: 'box', position: [1.5, 1.25, -0.1], scale: [0.5, 0.4, 0.1], color: PALETTE.plantGreen },
      { model: 'cylinder', position: [1.8, 1.3, 0.2], scale: [0.1, 0.15, 0.1], color: PALETTE.plantGreen, emissive: PALETTE.plantGreen, emissiveIntensity: 0.3 },
      { model: 'box', position: [-1.6, 1.18, 0.2], scale: [0.6, 0.05, 0.8], color: PALETTE.ivoryText },
      { model: 'box', position: [-1.2, 1.25, -0.3], scale: [0.3, 0.4, 0.2], color: PALETTE.warmYellow },
    ],
    TECH_LEAD: [
      { model: 'box', position: [1.5, 1.25, -0.1], scale: [0.5, 0.3, 0.3], color: PALETTE.slate },
      { model: 'cylinder', position: [1.2, 1.4, 0.3], scale: [0.1, 0.25, 0.1], color: PALETTE.warmYellow, emissive: PALETTE.warmYellow, emissiveIntensity: 0.4 },
      { model: 'box', position: [-1.6, 1.18, 0.2], scale: [0.5, 0.05, 0.7], color: PALETTE.ivoryText },
      { model: 'sphere', position: [1.0, 1.25, 0.4], scale: [0.12, 0.12, 0.12], color: PALETTE.aqua, emissive: PALETTE.aqua, emissiveIntensity: 0.5 },
    ],
  };

  const items = roleItems[role] || [];
  const [nameplateTex] = useState(() => createNameplateTexture(agentName, agentRoleDisplay, accentColor));

  useEffect(() => () => nameplateTex.dispose(), [nameplateTex]);

  return (
    <group>
      {/* Role-specific desk items */}
      {items.map((item, i) => (
        <mesh key={i} position={item.position} scale={item.scale}>
          {item.model === 'box' && <boxGeometry args={[1, 1, 1]} />}
          {item.model === 'cylinder' && <cylinderGeometry args={[1, 1, 1, 10]} />}
          {item.model === 'sphere' && <sphereGeometry args={[1, 10, 10]} />}
          <meshLambertMaterial
            color={item.color}
            emissive={item.emissive || PALETTE.nearBlack}
            emissiveIntensity={item.emissiveIntensity || 0}
          />
        </mesh>
      ))}

      {/* 3D Nameplate on desk */}
      <mesh position={[0, 1.35, 0.95]}>
        <planeGeometry args={[1.6, 0.4]} />
        <meshBasicMaterial
          map={nameplateTex}
          transparent
          opacity={0.95}
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh position={[0, 1.35, 0.92]}>
        <boxGeometry args={[1.7, 0.5, 0.05]} />
        <meshLambertMaterial color={PALETTE.navyPanelDeep} />
      </mesh>
      {/* Nameplate stand */}
      <mesh position={[-0.7, 1.1, 0.95]}>
        <boxGeometry args={[0.1, 0.3, 0.1]} />
        <meshLambertMaterial color={PALETTE.deskWoodDark} />
      </mesh>
      <mesh position={[0.7, 1.1, 0.95]}>
        <boxGeometry args={[0.1, 0.3, 0.1]} />
        <meshLambertMaterial color={PALETTE.deskWoodDark} />
      </mesh>

      {/* Desk lamp with glass shade */}
      <group position={[deskWidth / 2 - 0.6, 0, -0.35]}>
        <mesh position={[0, 1.19, 0]}>
          <cylinderGeometry args={[0.12, 0.16, 0.05, 10]} />
          <meshLambertMaterial color={PALETTE.metalSoft} />
        </mesh>
        <mesh position={[0.1, 1.48, 0]} rotation={[0, 0, -0.4]}>
          <cylinderGeometry args={[0.025, 0.025, 0.55, 8]} />
          <meshLambertMaterial color={PALETTE.ivoryShade} />
        </mesh>
        {/* Glass shade - use simpler material for performance */}
        <mesh position={[0.25, 1.72, 0]}>
          <boxGeometry args={[0.32, 0.18, 0.32]} />
          <meshLambertMaterial
            color={PALETTE.ivoryText}
            emissive={PALETTE.warmYellow}
            emissiveIntensity={0.35}
            transparent
            opacity={0.3}
            side={THREE.DoubleSide}
          />
        </mesh>
      </group>
    </group>
  );
}

const DeskStation = memo(function DeskStation({ agent, index }: DeskStationProps) {
  const status = agent.status;
  const handoff = useOfficeStore((s) => s.handoffEffects[agent.id]);
  const isDirector = agent.role === AgentRole.DIRECTOR;

  const meta = AGENT_ROLE_BY_KEY[agent.role];
  const style = ROLE_VISUAL_STYLES[agent.role];
  const deskX = meta.deskPosition.x;
  const deskZ = meta.deskPosition.z - 1.55;
  const deskWidth = isDirector ? 5.4 : 3.6;
  const monitorWidth = isDirector ? 1.7 : 1.15;

  const screenMatRef = useRef<THREE.MeshLambertMaterial>(null);
  const stripMatRef = useRef<THREE.MeshLambertMaterial>(null);
  const lampShadeMatRef = useRef<THREE.MeshLambertMaterial>(null);
  const keyboardMatRef = useRef<THREE.MeshLambertMaterial>(null);
  const mouseRef = useRef<THREE.Mesh>(null);

  const accentColor = useMemo(() => new THREE.Color(style.accentHex), [style.accentHex]);
  const busyColor = useMemo(() => new THREE.Color(PALETTE.plantGreen), []);
  const handoffColor = useMemo(() => new THREE.Color(PALETTE.seaBlue), []);
  const breakColor = useMemo(() => new THREE.Color(PALETTE.warmYellow), []);
  const offColor = useMemo(() => new THREE.Color(PALETTE.nearBlack), []);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    const isHandoffTarget = handoff?.kind === 'target';
    const isBusy = status === AgentStatus.BUSY;
    const isIdle = status === AgentStatus.IDLE;
    const isBreak = status === AgentStatus.BREAK;

    if (screenMatRef.current) {
      if (status === AgentStatus.OFFLINE) {
        screenMatRef.current.emissiveIntensity = 0.08;
      } else if (isBusy || isHandoffTarget) {
        screenMatRef.current.emissiveIntensity = 0.4 + Math.sin(t * 5 + index) * 0.08;
      } else {
        screenMatRef.current.emissiveIntensity = 0.22 + Math.sin(t * 1.8 + index) * 0.05;
      }
    }

    if (stripMatRef.current) {
      if (isHandoffTarget) {
        stripMatRef.current.emissive.copy(handoffColor);
        stripMatRef.current.emissiveIntensity = 0.6 + Math.sin(t * 8) * 0.15;
      } else if (isBusy) {
        stripMatRef.current.emissive.copy(busyColor);
        stripMatRef.current.emissiveIntensity = 0.55 + Math.sin(t * 4 + index) * 0.1;
      } else if (isBreak) {
        stripMatRef.current.emissive.copy(breakColor);
        stripMatRef.current.emissiveIntensity = 0.28;
      } else if (isIdle) {
        stripMatRef.current.emissive.copy(accentColor);
        stripMatRef.current.emissiveIntensity = 0.2;
      } else {
        stripMatRef.current.emissive.copy(offColor);
        stripMatRef.current.emissiveIntensity = 0.05;
      }
    }

    if (lampShadeMatRef.current) {
      if (isHandoffTarget) {
        lampShadeMatRef.current.emissive.set(PALETTE.seaBlue);
        lampShadeMatRef.current.emissiveIntensity = 0.7 + Math.sin(t * 8) * 0.15;
      } else if (isBusy) {
        lampShadeMatRef.current.emissive.set(PALETTE.warmYellow);
        lampShadeMatRef.current.emissiveIntensity = 0.62;
      } else if (isIdle) {
        lampShadeMatRef.current.emissive.set(PALETTE.warmYellow);
        lampShadeMatRef.current.emissiveIntensity = 0.28;
      } else {
        lampShadeMatRef.current.emissive.set(PALETTE.nearBlack);
        lampShadeMatRef.current.emissiveIntensity = 0.05;
      }
    }

    if (keyboardMatRef.current) {
      keyboardMatRef.current.emissive.set(isBusy ? PALETTE.slateDeep : PALETTE.nearBlack);
      keyboardMatRef.current.emissiveIntensity = isBusy ? 0.4 : 0;
    }

    if (mouseRef.current) {
      if (isBusy) {
        mouseRef.current.position.x = 0.75 + Math.sin(t * 5 + index) * 0.07;
        mouseRef.current.position.z = 0.28 + Math.cos(t * 4 + index) * 0.035;
      } else {
        mouseRef.current.position.x = 0.75;
        mouseRef.current.position.z = 0.28;
      }
    }
  });

  return (
    <group position={[deskX, 0, deskZ]}>
      {/* Mặt bàn & 2 chân bàn */}
      <mesh position={[0, 1.06, 0]}>
        <boxGeometry args={[deskWidth, 0.18, 1.9]} />
        <meshLambertMaterial color={isDirector ? PALETTE.deskWoodDark : PALETTE.deskWood} />
      </mesh>
      <mesh position={[-deskWidth / 2 + 0.15, 0.53, 0]}>
        <boxGeometry args={[0.18, 1.0, 1.7]} />
        <meshLambertMaterial color={PALETTE.deskWoodDark} />
      </mesh>
      <mesh position={[deskWidth / 2 - 0.15, 0.53, 0]}>
        <boxGeometry args={[0.18, 1.0, 1.7]} />
        <meshLambertMaterial color={PALETTE.deskWoodDark} />
      </mesh>

      {/* Màn hình */}
      <mesh position={[0, 1.66, -0.45]}>
        <boxGeometry args={[monitorWidth, 0.78, 0.07]} />
        <meshLambertMaterial color={PALETTE.navyPanelDeep} />
      </mesh>
      <mesh position={[0, 1.66, -0.41]}>
        <planeGeometry args={[monitorWidth - 0.13, 0.64]} />
        <meshLambertMaterial
          ref={screenMatRef}
          color={PALETTE.seaBlue}
          emissive={PALETTE.seaBlue}
          emissiveIntensity={0.28}
        />
      </mesh>

      {/* Đế bàn phím + chuột + tập giấy */}
      <mesh position={[0, 1.18, 0.25]}>
        <boxGeometry args={[0.95, 0.055, 0.34]} />
        <meshLambertMaterial ref={keyboardMatRef} color={PALETTE.slateDeep} />
      </mesh>
      <mesh ref={mouseRef} position={[0.75, 1.205, 0.28]} scale={[0.78, 0.42, 1.2]}>
        <sphereGeometry args={[0.105, 8, 6]} />
        <meshLambertMaterial color={PALETTE.slate} />
      </mesh>
      <mesh position={[0.75, 1.17, 0.28]}>
        <boxGeometry args={[0.16, 0.05, 0.26]} />
        <meshLambertMaterial color={PALETTE.slateDeep} />
      </mesh>
      <mesh position={[deskWidth / 2 - 0.6, 1.17, 0.1]}>
        <boxGeometry args={[0.55, 0.04, 0.75]} />
        <meshLambertMaterial color={PALETTE.ivoryText} />
      </mesh>

      {/* Dải đèn LED bàn */}
      <mesh position={[0, 1.13, 0.96]}>
        <boxGeometry args={[deskWidth - 0.2, 0.06, 0.06]} />
        <meshLambertMaterial
          ref={stripMatRef}
          color={PALETTE.nearBlack}
          emissive={style.accentHex}
          emissiveIntensity={0.16}
        />
      </mesh>

      {/* Đèn bàn (sáng rõ khi BUSY hoặc nhận handoff) */}
      <group position={[-deskWidth / 2 + 0.42, 0, -0.35]}>
        <mesh position={[0, 1.19, 0]}>
          <cylinderGeometry args={[0.14, 0.18, 0.06, 10]} />
          <meshLambertMaterial color={PALETTE.metalSoft} />
        </mesh>
        <mesh position={[0.1, 1.48, 0]} rotation={[0, 0, -0.45]}>
          <cylinderGeometry args={[0.03, 0.03, 0.62, 8]} />
          <meshLambertMaterial color={PALETTE.ivoryShade} />
        </mesh>
        <mesh position={[0.25, 1.72, 0]}>
          <boxGeometry args={[0.36, 0.2, 0.36]} />
          <meshLambertMaterial
            ref={lampShadeMatRef}
            color={PALETTE.ivoryText}
            emissive={PALETTE.warmYellow}
            emissiveIntensity={0.28}
          />
        </mesh>
      </group>

      {/* Ghế ngồi */}
      <mesh position={[0, 0.28, 1.55]}>
        <boxGeometry args={[1.15, 0.55, 0.14]} />
        <meshLambertMaterial color={PALETTE.chairFabricDark} />
      </mesh>
      <mesh position={[0, 0.62, 1.5]}>
        <boxGeometry args={[1.3, 0.14, 1.1]} />
        <meshLambertMaterial color={PALETTE.chairFabric} />
      </mesh>

      {/* Bảng tên đỏ Giám đốc */}
      {isDirector && (
        <mesh position={[2.1, 1.42, 0.2]}>
          <boxGeometry args={[0.7, 0.5, 0.06]} />
          <meshLambertMaterial color={PALETTE.coral} />
        </mesh>
      )}

      {/* New: DeskItems with role-specific items, 3D nameplate, and glass lamp shade */}
      <DeskItems
        role={agent.role}
        deskWidth={deskWidth}
        accentColor={style.accentHex}
        agentName={agent.realUserName || meta.displayName}
        agentRoleDisplay={meta.displayName}
      />
    </group>
  );
});

/**
 * Render 11 bàn làm việc + gộp toàn bộ 330 phím bàn phím vào 1 InstancedMesh duy nhất.
 */
export function DesksLayer() {
  const agentIds = useOfficeStore((s) => s.agentIds);
  const agentsById = useOfficeStore((s) => s.agentsById);
  const keysRef = useRef<THREE.InstancedMesh>(null);

  const agents = useMemo(
    () => agentIds.map((id) => agentsById[id]).filter((a): a is AgentRecord => Boolean(a)),
    [agentIds, agentsById],
  );

  const keyCount = Math.max(1, agents.length * 30);

  useEffect(() => {
    const mesh = keysRef.current;
    if (!mesh || agents.length === 0) return;

    const dummy = new THREE.Object3D();
    let idx = 0;
    for (const agent of agents) {
      const meta = AGENT_ROLE_BY_KEY[agent.role];
      const dx = meta.deskPosition.x;
      const dz = meta.deskPosition.z - 1.55;
      for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 10; col++) {
          dummy.position.set(dx - 0.41 + col * 0.09, 1.218, dz + 0.15 + row * 0.085);
          dummy.updateMatrix();
          mesh.setMatrixAt(idx++, dummy.matrix);
        }
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
  }, [agents]);

  return (
    <group>
      {agents.map((agent, i) => (
        <DeskStation key={agent.id} agent={agent} index={i} />
      ))}
      {agents.length > 0 && (
        <instancedMesh ref={keysRef} args={[undefined, undefined, keyCount]}>
          <boxGeometry args={[0.055, 0.018, 0.055]} />
          <meshLambertMaterial color={PALETTE.ivoryShade} />
        </instancedMesh>
      )}
    </group>
  );
}
