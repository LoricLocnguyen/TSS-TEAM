
/**
 * Tải và cache AudioBuffer từ file audio
 */
class AudioAssetLoader {
  private cache = new Map<string, AudioBuffer>();
  private audioCtx: AudioContext | null = null;

  private getAudioContext(): AudioContext {
    if (!this.audioCtx) {
      this.audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    return this.audioCtx;
  }

  async load(url: string): Promise<AudioBuffer> {
    if (this.cache.has(url)) {
      return this.cache.get(url)!;
    }

    const ctx = this.getAudioContext();
    const response = await fetch(url);
    const arrayBuffer = await response.arrayBuffer();
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
    this.cache.set(url, audioBuffer);
    return audioBuffer;
  }

  preload(urls: string[]) {
    return Promise.all(urls.map((url) => this.load(url)));
  }

  get(url: string): AudioBuffer | undefined {
    return this.cache.get(url);
  }
}

export const audioAssetLoader = new AudioAssetLoader();

/**
 * Các asset âm thanh mặc định (sẽ được tạo bằng Web Audio API nếu file không có)
 * Các file này có thể được đặt vào public/audio/ sau này
 */
export const AUDIO_ASSETS = {
  // Âm thanh môi trường (ambience) - loop
  ambience: '/audio/ambience.mp3',

  // Tiếng gõ phím - phát khi agent đang BUSY/Typing
  typing: '/audio/typing.mp3',

  // Tiếng bước chân - phát khi agent đang di chuyển
  footsteps: '/audio/footsteps.mp3',

  // Tiếng vẫy tay/chào - phát khi agent Talking/handoff
  wave: '/audio/wave.mp3',

  // Tiếng notification nhẹ
  notification: '/audio/notification.mp3',
};

/**
 * Tạo âm thanh tổng hợp (synthetic) bằng Web Audio API khi không có file
 * Dùng cho testing/fallback
 */
export function createSyntheticAudio(type: 'typing' | 'footsteps' | 'ambience' | 'wave' | 'notification'): AudioBuffer {
  const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
  const sampleRate = ctx.sampleRate;

  let duration = 0;
  let generate: (t: number, i: number) => number;

  switch (type) {
    case 'typing':
      duration = 0.1;
      generate = (t) => {
        // Click nhẹ ngẫu nhiên
        return (Math.random() * 2 - 1) * Math.exp(-t * 80) * 0.3;
      };
      break;
    case 'footsteps':
      duration = 0.3;
      generate = (t) => {
        // Thump thấp
        return Math.sin(t * 120) * Math.exp(-t * 15) * 0.4;
      };
      break;
    case 'ambience':
      duration = 10; // Loop dài
      generate = (t) => {
        // White noise nhẹ + hum thấp
        return (Math.random() * 2 - 1) * 0.02 + Math.sin(t * 60) * 0.01;
      };
      break;
    case 'wave':
      duration = 0.5;
      generate = (t) => {
        // Swish âm thanh
        return Math.sin(t * 800 + t * t * 200) * Math.exp(-t * 6) * 0.3;
      };
      break;
    case 'notification':
      duration = 0.4;
      generate = (t) => {
        // Ding nhẹ
        return Math.sin(t * 880) * Math.exp(-t * 8) * 0.4;
      };
      break;
  }

  const length = Math.ceil(duration * sampleRate);
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);

  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    data[i] = generate(t, i);
  }

  return buffer;
}

/**
 * Preload tất cả audio assets (thử file thật trước, fallback synthetic)
 */
export async function preloadAllAudio(): Promise<void> {
  const urls = Object.values(AUDIO_ASSETS);

  for (const url of urls) {
    try {
      await audioAssetLoader.load(url);
    } catch {
      // Fallback: tạo synthetic và cache
      const type = Object.keys(AUDIO_ASSETS).find(
        (k) => AUDIO_ASSETS[k as keyof typeof AUDIO_ASSETS] === url
      ) as keyof typeof AUDIO_ASSETS | undefined;
      if (type) {
        const synthetic = createSyntheticAudio(type);
        // Cache synthetic buffer bằng cách hack vào loader
        (audioAssetLoader as any).cache.set(url, synthetic);
      }
    }
  }
}