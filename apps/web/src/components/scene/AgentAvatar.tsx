import { Component, ReactNode, useEffect, useMemo, useRef } from 'react';
import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { AgentAnim, AgentRole, AgentStatus, CafePose } from '@clb/shared';
import { ROLE_VISUAL_STYLES } from '../../config/officeTheme';

export interface AgentAvatarProps {
  modelUrl: string;
  role: AgentRole;
  status: AgentStatus;
  anim: AgentAnim | null;
  isMoving: boolean;
  isAtDesk: boolean;
  /** Tư thế cafe: ngồi ghế/sofa thì dùng clip Sitting. */
  cafePose?: CafePose | null;
}

type ClipKey = 'Walking' | 'Typing' | 'Talking' | 'Sitting' | 'Idle';

function resolveTargetClip(
  status: AgentStatus,
  anim: AgentAnim | null,
  isMoving: boolean,
  isAtDesk: boolean,
  cafePose?: CafePose | null,
): { clip: ClipKey; speed: number } {
  // Đang ngồi trong cafe: ưu tiên clip Sitting, không chạy clip đi bộ.
  if (cafePose === 'sit' || cafePose === 'sofa') {
    return { clip: 'Sitting', speed: 0.9 };
  }
  if (isMoving) {
    return { clip: 'Walking', speed: 1.15 };
  }
  if (anim === 'Talking') {
    return { clip: 'Talking', speed: 1.1 };
  }
  if (anim === 'Walking') {
    return { clip: 'Walking', speed: 1.0 };
  }
  if (status === AgentStatus.OFFLINE) {
    return { clip: isAtDesk ? 'Sitting' : 'Idle', speed: 0.15 };
  }
  if (status === AgentStatus.BREAK) {
    return { clip: 'Idle', speed: 0.85 };
  }
  if (status === AgentStatus.BUSY) {
    return { clip: isAtDesk ? 'Typing' : 'Talking', speed: 1.75 };
  }
  // IDLE
  return { clip: isAtDesk ? 'Typing' : 'Idle', speed: 0.5 };
}

/**
 * Renderer GLB độc lập — dùng chung cho cả model voxel mặc định (/models/agent-voxel.glb)
 * lẫn model Mixamo có AnimationClips (Typing / Walking / Talking / Sitting / Idle) sau này
 * mà không cần sửa logic điều khiển ở AgentCharacter.
 */
function GltfAvatarInner({
  modelUrl,
  role,
  status,
  anim,
  isMoving,
  isAtDesk,
  cafePose,
}: AgentAvatarProps) {
  const gltf = useGLTF(modelUrl);
  const style = ROLE_VISUAL_STYLES[role];

  const { clonedScene, tintedMaterials } = useMemo(() => {
    const cloned = cloneSkeleton(gltf.scene);
    const matList: THREE.MeshStandardMaterial[] = [];
    const seen = new Map<THREE.Material, THREE.Material>();

    cloned.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = false;
        mesh.receiveShadow = false;

        const oldMat = mesh.material;
        if (oldMat && !Array.isArray(oldMat)) {
          let nextMat = seen.get(oldMat);
          if (!nextMat) {
            nextMat = oldMat.clone();
            const std = nextMat as THREE.MeshStandardMaterial;
            if (std.name === 'BodyMat') std.color.set(style.bodyHex);
            else if (std.name === 'SleeveMat') std.color.set(style.sleeveHex);
            else if (std.name === 'PantsMat') std.color.set(style.pantsHex);
            else if (std.name === 'HairMat') std.color.set(style.hairHex);
            else if (std.name === 'SkinMat') std.color.set(style.skinHex);
            seen.set(oldMat, nextMat);
            matList.push(std);
          }
          mesh.material = nextMat;
        }
      }
    });

    return { clonedScene: cloned, tintedMaterials: matList };
  }, [gltf.scene, style]);

  useEffect(() => {
    const isOffline = status === AgentStatus.OFFLINE;
    for (const mat of tintedMaterials) {
      mat.transparent = isOffline;
      mat.opacity = isOffline ? 0.42 : 1;
      mat.needsUpdate = true;
    }
  }, [status, tintedMaterials]);

  const mixer = useMemo(() => new THREE.AnimationMixer(clonedScene), [clonedScene]);

  const actions = useMemo(() => {
    const map = new Map<string, THREE.AnimationAction>();
    for (const clip of gltf.animations) {
      map.set(clip.name.toLowerCase(), mixer.clipAction(clip));
    }
    return map;
  }, [gltf.animations, mixer]);

  const activeActionRef = useRef<THREE.AnimationAction | null>(null);

  useEffect(() => {
    const { clip, speed } = resolveTargetClip(status, anim, isMoving, isAtDesk, cafePose);
    const nextAction =
      actions.get(clip.toLowerCase()) ||
      actions.get('idle') ||
      actions.values().next().value ||
      null;

    if (!nextAction) return;

    nextAction.timeScale = speed;

    if (activeActionRef.current !== nextAction) {
      if (activeActionRef.current) {
        activeActionRef.current.fadeOut(0.18);
      }
      nextAction.reset().fadeIn(0.18).play();
      activeActionRef.current = nextAction;
    }
  }, [actions, anim, isAtDesk, isMoving, status, cafePose]);

  useEffect(() => () => {
    mixer.stopAllAction();
  }, [mixer]);

  useFrame((_, delta) => {
    mixer.update(Math.min(delta, 0.1));
  });

  return <primitive object={clonedScene} scale={1.35} />;
}

/**
 * Fallback voxel đơn giản chỉ kích hoạt nếu file GLB chưa tải được.
 */
function FallbackAvatar({ role, status }: { role: AgentRole; status: AgentStatus }) {
  const style = ROLE_VISUAL_STYLES[role];
  const opacity = status === AgentStatus.OFFLINE ? 0.45 : 1;
  return (
    <group scale={1.35}>
      <mesh position={[0, 1.35, 0]}>
        <boxGeometry args={[0.95, 1.0, 0.5]} />
        <meshLambertMaterial color={style.bodyHex} transparent={opacity < 1} opacity={opacity} />
      </mesh>
      <mesh position={[0, 2.35, 0]}>
        <boxGeometry args={[0.9, 0.85, 0.85]} />
        <meshLambertMaterial color={style.skinHex} transparent={opacity < 1} opacity={opacity} />
      </mesh>
    </group>
  );
}

class AvatarErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

export function AgentAvatar(props: AgentAvatarProps) {
  return (
    <AvatarErrorBoundary fallback={<FallbackAvatar role={props.role} status={props.status} />}>
      <GltfAvatarInner {...props} />
    </AvatarErrorBoundary>
  );
}

useGLTF.preload('/models/agent-voxel-draco-meshopt.glb');
