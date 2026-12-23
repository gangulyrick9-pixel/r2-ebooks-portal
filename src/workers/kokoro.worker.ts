/// <reference lib="webworker" />
import { KokoroTTS } from 'kokoro-js';

let tts: KokoroTTS | null = null;
let loadingPromise: Promise<KokoroTTS> | null = null;

async function ensureModel(): Promise<KokoroTTS> {
  if (tts) return tts;
  if (loadingPromise) return loadingPromise;

  loadingPromise = KokoroTTS.from_pretrained(
    'onnx-community/Kokoro-82M-ONNX',
    {
      dtype: 'q8',
      progress_callback: (info: {
        status?: string;
        file?: string;
        progress?: number;
      }) => {
        self.postMessage({
          type: 'progress',
          status: info.status || 'loading',
          file: info.file || '',
          progress: typeof info.progress === 'number' ? info.progress : 0,
        });
      },
    }
  ).then((instance) => {
    tts = instance;
    self.postMessage({
      type: 'ready',
      voices: instance.voices ? Object.keys(instance.voices) : [],
    });
    return instance;
  });

  return loadingPromise;
}

self.addEventListener('message', async (event: MessageEvent) => {
  const data = event.data as
    | { type: 'init' }
    | {
        type: 'speak';
        id: number;
        text: string;
        voice: string;
        speed: number;
      };

  try {
    if (data.type === 'init') {
      await ensureModel();
      return;
    }

    if (data.type === 'speak') {
      const model = await ensureModel();
      const audio = await model.generate(data.text, {
        voice: data.voice as never,
        speed: data.speed,
      });

      const samples = new Float32Array(audio.audio);
      self.postMessage(
        {
          type: 'audio',
          id: data.id,
          samples,
          sampleRate: audio.sampling_rate,
        },
        [samples.buffer]
      );
    }
  } catch (err) {
    self.postMessage({
      type: 'error',
      error: err instanceof Error ? err.message : 'Kokoro TTS worker error',
    });
  }
});
