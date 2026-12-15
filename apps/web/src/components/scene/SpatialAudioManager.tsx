import { useEffect, useRef, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { AgentStatus } from '@clb/shared';
import { useSpatialAudio } from '../../hooks/useSpatialAudio';
import { audioAssetLoader, preloadAllAudio, AUDIO_ASSETS, createSyntheticAudio } from '../../services/audioAssets';

interface SpatialAudioManagerProps {
  agents: Array<{
    id: string;
    role: string;
    status: AgentStatus;
    position: { x: number; y: number; z: number };
    currentAction: string;
  }>;
}

export function SpatialAudioManager({ agents }: SpatialAudioManagerProps) {
  const { camera } = useThree();
  const { enabled, playSound } = useSpatialAudio();

  // Refs để quản lý âm thanh đang phát
  const ambienceRef = useRef<{ stop: () => void; audioCtx: AudioContext } | null>(null);
  const agentSoundsRef = useRef<Map<string, { stop: () => void; audioCtx: AudioContext }>>(new Map());
  const lastAgentStatesRef = useRef<Map<string, { status: AgentStatus; isMoving: boolean }>>(new Map());

  // Camera position hiện tại
  const cameraPos = useMemo(() => new THREE.Vector3(
    camera.position.x,
    camera.position.y,
    camera.position.z
  ), [camera.position.x, camera.position.y, camera.position.z]);

  // Preload audio khi mount
  useEffect(() => {
    preloadAllAudio().catch(console.error);
  }, []);

  // Quản lý ambience (loop liên tục khi enabled)
  useFrame(() => {
    if (!enabled) {
      // Dừng ambience khi tắt
      if (ambienceRef.current) {
        ambienceRef.current.stop();
        ambienceRef.current = null;
      }
      // Dừng tất cả agent sounds
      agentSoundsRef.current.forEach((sound) => sound.stop());
      agentSoundsRef.current.clear();
      return;
    }

    // Bắt đầu ambience nếu chưa có
    if (!ambienceRef.current) {
      const ambienceBuffer = audioAssetLoader.get(AUDIO_ASSETS.ambience) || createSyntheticAudio('ambience');
      const result = playSound(ambienceBuffer, new THREE.Vector3(0, 0, 0), cameraPos, {
        maxDistance: 100,
        rolloffFactor: 0.5,
        loop: true,
      });
      if (result) ambienceRef.current = result;
    }
  });

  // Xử lý âm thanh agent dựa trên trạng thái
  useFrame((_, _delta) => {
    if (!enabled) return;

    const cameraPosition = new THREE.Vector3(
      camera.position.x,
      camera.position.y,
      camera.position.z
    );

    agents.forEach((agent) => {
      const agentPos = new THREE.Vector3(agent.position.x, agent.position.y + 1.5, agent.position.z);
      const distance = agentPos.distanceTo(cameraPosition);

      // Chỉ phát nếu đủ gần (25m)
      if (distance > 25) {
        // Dừng âm thanh agent này nếu quá xa
        const existing = agentSoundsRef.current.get(agent.id);
        if (existing) {
          existing.stop();
          agentSoundsRef.current.delete(agent.id);
        }
        return;
      }

      const lastState = lastAgentStatesRef.current.get(agent.id) || {
        status: AgentStatus.OFFLINE,
        isMoving: false
      };

      // Xác định trạng thái hiện tại
      const isMoving = agent.currentAction.includes('di chuyển') || agent.currentAction.includes('đi');
      const currentStatus = agent.status;

      // Kiểm tra có thay đổi trạng thái không
      const stateChanged = lastState.status !== currentStatus || lastState.isMoving !== isMoving;
      lastAgentStatesRef.current.set(agent.id, { status: currentStatus, isMoving });

      // Dừng âm thanh cũ nếu state thay đổi
      if (stateChanged) {
        const existing = agentSoundsRef.current.get(agent.id);
        if (existing) {
          existing.stop();
          agentSoundsRef.current.delete(agent.id);
        }
      }

      // Phát âm thanh dựa trên trạng thái
      if (isMoving) {
        // Tiếng bước chân
        if (!agentSoundsRef.current.has(agent.id)) {
          const footstepsBuffer = audioAssetLoader.get(AUDIO_ASSETS.footsteps) || createSyntheticAudio('footsteps');
          const result = playSound(footstepsBuffer, agentPos, cameraPosition, {
            maxDistance: 25,
            rolloffFactor: 1.5,
            loop: true,
          });
          if (result) agentSoundsRef.current.set(agent.id, result);
        }
      } else if (currentStatus === AgentStatus.BUSY) {
        // Tiếng gõ phím khi đang làm việc
        if (!agentSoundsRef.current.has(agent.id)) {
          const typingBuffer = audioAssetLoader.get(AUDIO_ASSETS.typing) || createSyntheticAudio('typing');
          const result = playSound(typingBuffer, agentPos, cameraPosition, {
            maxDistance: 15,
            rolloffFactor: 2,
            loop: true,
          });
          if (result) agentSoundsRef.current.set(agent.id, result);
        }
      } else if (currentStatus === AgentStatus.IDLE || currentStatus === AgentStatus.BREAK) {
        // Không phát âm thanh đặc biệt (chỉ ambience)
      }
    });
  });

  // Cleanup khi unmount
  useEffect(() => {
    return () => {
      if (ambienceRef.current) {
        ambienceRef.current.stop();
      }
      agentSoundsRef.current.forEach((sound) => sound.stop());
      agentSoundsRef.current.clear();
    };
  }, []);

  // Component này không render gì
  return null;
}