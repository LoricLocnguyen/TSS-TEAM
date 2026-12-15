import { CAFE_JUKEBOX_TRACKS, cafeJukeboxTrack } from '@clb/shared';

/**
 * Jukebox tự sinh bằng WebAudio (Phần 6.2).
 *
 * - Không có file nhạc và không dùng bản ghi của người khác. Quyền sử dụng thuộc dự án.
 * - Mỗi người tự bật tiếng. Mặc định tắt tiếng. Lựa chọn được nhớ trong sessionStorage.
 * - Âm lượng giảm dần khi nhân vật rời xa cafe.
 */

const MUTE_KEY = 'clb_cafe_jukebox_muted';
const NOTE_FREQ: Record<string, number> = {
  C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.0, A4: 440.0, B4: 493.88,
  C5: 523.25, D5: 587.33,
  A3: 220.0, B3: 246.94, C3: 130.81,
};

export function isJukeboxMuted(): boolean {
  try {
    return sessionStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return true;
  }
}

export function setJukeboxMuted(muted: boolean): void {
  try {
    sessionStorage.setItem(MUTE_KEY, muted ? '1' : '0');
  } catch {
    // bỏ qua nếu trình duyệt chặn bộ nhớ phiên
  }
}

interface Scheduled {
  trackId: string;
  startedAt: number;
  nodes: OscillatorNode[];
  gain: GainNode;
}

let active: Scheduled | null = null;
let ctxRef: AudioContext | null = null;

function ensureCtx(): AudioContext | null {
  try {
    if (!ctxRef) ctxRef = new AudioContext();
    if (ctxRef.state === 'suspended') void ctxRef.resume();
    return ctxRef;
  } catch {
    return null;
  }
}

export function stopJukeboxAudio(): void {
  if (!active) return;
  try {
    for (const node of active.nodes) {
      try { node.stop(); } catch { /* đã dừng */ }
      node.disconnect();
    }
    active.gain.disconnect();
  } catch {
    // bỏ qua
  }
  active = null;
}

export function playJukeboxTrack(trackId: string | null, startedAt: number, volume: number): boolean {
  const track = cafeJukeboxTrack(trackId);
  if (!track) {
    stopJukeboxAudio();
    return false;
  }
  const ctx = ensureCtx();
  if (!ctx) return false;

  stopJukeboxAudio();

  const gain = ctx.createGain();
  gain.gain.value = Math.max(0, Math.min(0.35, volume));
  gain.connect(ctx.destination);

  const notes = track.melody.trim().split(/\s+/);
  const beatSec = 60 / track.bpm;
  const elapsed = Math.max(0, (Date.now() - startedAt) / 1000);
  const totalSec = notes.length * beatSec * Math.max(1, track.loops);
  const offset = totalSec > 0 ? elapsed % totalSec : 0;

  const nodes: OscillatorNode[] = [];
  const masterStart = ctx.currentTime + 0.03 - offset;
  for (let loop = 0; loop < track.loops; loop += 1) {
    notes.forEach((note, i) => {
      const freq = NOTE_FREQ[note];
      if (!freq) return;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const at = masterStart + (loop * notes.length + i) * beatSec;
      if (at < ctx.currentTime - beatSec) return;
      osc.connect(gain);
      osc.start(Math.max(ctx.currentTime, at));
      osc.stop(at + beatSec * 0.92);
      nodes.push(osc);
    });
  }

  // Bass nhẹ mỗi 2 nhịp, cùng oscillator tĩnh.
  for (let loop = 0; loop < track.loops; loop += 1) {
    for (let i = 0; i < notes.length; i += 2) {
      const freq = NOTE_FREQ[notes[i]];
      if (!freq) continue;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = freq / 2;
      const at = masterStart + (loop * notes.length + i) * beatSec;
      if (at < ctx.currentTime - beatSec) continue;
      osc.connect(gain);
      osc.start(Math.max(ctx.currentTime, at));
      osc.stop(at + beatSec * 1.8);
      nodes.push(osc);
    }
  }

  active = { trackId: track.id, startedAt, nodes, gain };
  return true;
}

export function setJukeboxVolume(volume: number): void {
  if (!active || !ctxRef) return;
  const clamped = Math.max(0, Math.min(0.35, volume));
  active.gain.gain.setTargetAtTime(clamped, ctxRef.currentTime, 0.12);
}

export function isJukeboxPlayingAudio(trackId: string): boolean {
  return active?.trackId === trackId;
}

export const JUKEBOX_TRACKS_UI = CAFE_JUKEBOX_TRACKS;
