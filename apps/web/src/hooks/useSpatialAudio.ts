import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import * as THREE from 'three';

interface SpatialAudioState {
  enabled: boolean;
  volume: number;
  toggleEnabled: () => void;
  setVolume: (volume: number) => void;
  setEnabled: (enabled: boolean) => void;
}

export const useSpatialAudioStore = create<SpatialAudioState>()(
  persist(
    (set) => ({
      enabled: false,
      volume: 0.3,
      toggleEnabled: () => set((state) => ({ enabled: !state.enabled })),
      setVolume: (volume: number) => set({ volume: Math.max(0, Math.min(1, volume)) }),
      setEnabled: (enabled: boolean) => set({ enabled }),
    }),
    {
      name: 'clb-spatial-audio',
      storage: createJSONStorage(() => localStorage),
    }
  )
);

/**
 * Hook để phát âm thanh không gian (spatial audio) dựa trên vị trí camera
 * Tự động tắt khi store.enabled = false
 */
export function useSpatialAudio() {
  const { enabled, volume } = useSpatialAudioStore();

  const playSound = (
    audioBuffer: AudioBuffer | null,
    position: THREE.Vector3,
    cameraPosition: THREE.Vector3,
    options: {
      maxDistance?: number;
      rolloffFactor?: number;
      loop?: boolean;
    } = {}
  ) => {
    if (!enabled || !audioBuffer) return null;

    const { maxDistance = 20, rolloffFactor = 1, loop = false } = options;

    const distance = position.distanceTo(cameraPosition);
    if (distance > maxDistance) return null;

    // Tính volume dựa trên khoảng cách (inverse distance model)
    const gain = Math.max(0, 1 - distance / maxDistance) ** rolloffFactor;
    const finalVolume = volume * gain;

    const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
    const source = audioCtx.createBufferSource();
    const gainNode = audioCtx.createGain();

    source.buffer = audioBuffer;
    source.loop = loop;
    gainNode.gain.value = finalVolume;

    source.connect(gainNode).connect(audioCtx.destination);
    source.start(0);

    return { stop: () => source.stop(), audioCtx };
  };

  return { enabled, volume, playSound };
}