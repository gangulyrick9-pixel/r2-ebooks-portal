/// <reference lib="webworker" />
import { env } from '@huggingface/transformers';
import { KokoroTTS } from 'kokoro-js';

env.allowLocalModels = false;
env.useBrowserCache = true;

const SUPPORTED_VOICES = new Set([
  'hf_alpha',
  'hf_beta',
  'hm_omega',
  'hm_psi',
  'af_heart',
  'af_bella',
  'af_nicole',
  'af_sky',
  'am_adam',
  'am_michael',
  'bf_emma',
  'bm_george',
]);

let tts: KokoroTTS | null = null;
let loadingPromise: Promise<KokoroTTS> | null = null;
let latestRequestId = 0;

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
  )
    .then((instance) => {
      tts = instance;
      self.postMessage({
        type: 'ready',
        voices: instance.voices ? Object.keys(instance.voices) : [],
      });
      return instance;
    })
    .catch((err) => {
      loadingPromise = null;
      throw err;
    });

  return loadingPromise;
}

self.addEventListener('message', async (event: MessageEvent) => {
  const data = event.data as
    | { type: 'init' }
    | { type: 'cancel' }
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

    if (data.type === 'cancel') {
      latestRequestId = -1;
      return;
    }

    if (data.type === 'speak') {
      latestRequestId = data.id;
      const model = await ensureModel();

      if (data.id !== latestRequestId) return;

      const requested = SUPPORTED_VOICES.has(data.voice)
        ? data.voice
        : 'af_heart';

      // Verify the installed kokoro-js build includes the requested voice preset
      if (model.voices && !(requested in model.voices)) {
        throw new Error(
          `Kokoro voice preset "${requested}" is not bundled in this build.`
        );
      }

      const clampedSpeed = Math.min(2.0, Math.max(0.5, Number(data.speed) || 1));

      const audio = await model.generate(data.text, {
        voice: requested as never,
        speed: clampedSpeed,
      });

      if (data.id !== latestRequestId) return;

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
    if (data.type === 'speak' && data.id !== latestRequestId) return;
    self.postMessage({
      type: 'error',
      error: err instanceof Error ? err.message : 'Kokoro TTS worker error',
    });
  }
});
