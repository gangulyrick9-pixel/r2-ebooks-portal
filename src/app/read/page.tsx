'use client';

import {
  Suspense,
  type TouchEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Feather,
  List,
  Loader2,
  Minus,
  Pause,
  Play,
  Plus,
  SkipBack,
  SkipForward,
  Square,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import {
  type Book,
  getSupabaseClient,
  isSupabaseConfigured,
} from '@/lib/supabase';
import { WriteToMeModal } from '@/components/ReaderModals';

type ReaderTheme = 'light' | 'sepia' | 'dark';

interface SavedBookmark {
  id: string;
  label: string;
  location: string | number;
  createdAt: string;
}

interface ChapterItem {
  label: string;
  target: string | number;
}

interface PdfRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface PdfSentence {
  text: string;
  rects: PdfRect[];
}

function splitParagraphIntoSentenceRanges(
  text: string
): Array<{ start: number; end: number }> {
  const ranges: Array<{ start: number; end: number }> = [];

  // Split on double line breaks / paragraph gaps first
  const paraRegex = /[^\n]+(?:\n(?!\n)[^\n]+)*/g;
  let paraMatch: RegExpExecArray | null;

  const hasSegmenter =
    typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function';
  const segmenter = hasSegmenter
    ? new Intl.Segmenter('en', { granularity: 'sentence' })
    : null;

  while ((paraMatch = paraRegex.exec(text)) !== null) {
    const paraStart = paraMatch.index;
    const paraText = paraMatch[0];

    if (segmenter) {
      for (const seg of segmenter.segment(paraText)) {
        const raw = seg.segment;
        const lead = raw.length - raw.trimStart().length;
        const trail = raw.length - raw.trimEnd().length;
        const start = paraStart + seg.index + lead;
        const end = paraStart + seg.index + raw.length - trail;
        if (end > start) {
          ranges.push({ start, end });
        }
      }
    } else {
      const sentRegex = /[^.!?]+(?:[.!?]+["”’')\]]*|\s*$)/g;
      let sentMatch: RegExpExecArray | null;
      while ((sentMatch = sentRegex.exec(paraText)) !== null) {
        const raw = sentMatch[0];
        const lead = raw.length - raw.trimStart().length;
        const trail = raw.length - raw.trimEnd().length;
        const start = paraStart + sentMatch.index + lead;
        const end = paraStart + sentMatch.index + raw.length - trail;
        if (end > start) {
          ranges.push({ start, end });
        }
      }
    }
  }

  return ranges;
}

interface VoiceOption {
  id: string;
  label: string;
  shortLabel: string;
  provider: 'edge' | 'kokoro';
  langPrefix: 'en-IN' | 'en-US' | 'en-GB';
  gender: 'female' | 'male';
  preferredNames: string[];
  fallbackSlot: number;
}

const KOKORO_VOICES: VoiceOption[] = [
  {
    id: 'en-IN-NeerjaNeural',
    label: 'Indian English — Neerja (Female)',
    shortLabel: 'Neerja',
    provider: 'edge',
    langPrefix: 'en-IN',
    gender: 'female',
    preferredNames: ['neerja', 'heera', 'veena', 'kalpana', 'aditi', 'priya'],
    fallbackSlot: 0,
  },
  {
    id: 'en-IN-PrabhatNeural',
    label: 'Indian English — Prabhat (Male)',
    shortLabel: 'Prabhat',
    provider: 'edge',
    langPrefix: 'en-IN',
    gender: 'male',
    preferredNames: ['prabhat', 'ravi', 'rishi', 'hemant', 'arjun'],
    fallbackSlot: 1,
  },
  {
    id: 'en-IN-KavyaNeural',
    label: 'Indian English — Kavya (Female)',
    shortLabel: 'Kavya',
    provider: 'edge',
    langPrefix: 'en-IN',
    gender: 'female',
    preferredNames: ['kavya', 'heera', 'lekha', 'neerja', 'swara'],
    fallbackSlot: 2,
  },
  {
    id: 'hf_alpha',
    label: 'Indian (Offline) — Alpha',
    shortLabel: 'Alpha',
    provider: 'kokoro',
    langPrefix: 'en-IN',
    gender: 'female',
    preferredNames: ['heera', 'veena', 'neerja', 'lekha'],
    fallbackSlot: 0,
  },
  {
    id: 'hm_omega',
    label: 'Indian (Offline) — Omega',
    shortLabel: 'Omega',
    provider: 'kokoro',
    langPrefix: 'en-IN',
    gender: 'male',
    preferredNames: ['ravi', 'prabhat', 'rishi', 'hemant'],
    fallbackSlot: 1,
  },
  {
    id: 'hf_beta',
    label: 'Indian (Offline) — Beta',
    shortLabel: 'Beta',
    provider: 'kokoro',
    langPrefix: 'en-IN',
    gender: 'female',
    preferredNames: ['lekha', 'heera', 'kavya'],
    fallbackSlot: 2,
  },
  {
    id: 'hm_psi',
    label: 'Indian (Offline) — Psi',
    shortLabel: 'Psi',
    provider: 'kokoro',
    langPrefix: 'en-IN',
    gender: 'male',
    preferredNames: ['rishi', 'ravi', 'prabhat'],
    fallbackSlot: 3,
  },
  {
    id: 'bf_emma',
    label: 'British — Emma (Female)',
    shortLabel: 'Emma',
    provider: 'kokoro',
    langPrefix: 'en-GB',
    gender: 'female',
    preferredNames: ['libby', 'sonia', 'hazel', 'serena', 'kate'],
    fallbackSlot: 4,
  },
  {
    id: 'bm_george',
    label: 'British — George (Male)',
    shortLabel: 'George',
    provider: 'kokoro',
    langPrefix: 'en-GB',
    gender: 'male',
    preferredNames: ['george', 'ryan', 'daniel', 'oliver', 'arthur'],
    fallbackSlot: 5,
  },
  {
    id: 'af_heart',
    label: 'American — Heart (Female)',
    shortLabel: 'Heart',
    provider: 'kokoro',
    langPrefix: 'en-US',
    gender: 'female',
    preferredNames: ['aria', 'ava', 'samantha', 'jenny', 'zira'],
    fallbackSlot: 6,
  },
  {
    id: 'af_bella',
    label: 'American — Bella (Female)',
    shortLabel: 'Bella',
    provider: 'kokoro',
    langPrefix: 'en-US',
    gender: 'female',
    preferredNames: ['jenny', 'emma', 'allison', 'zira', 'susan'],
    fallbackSlot: 7,
  },
  {
    id: 'af_nicole',
    label: 'American — Nicole (Female)',
    shortLabel: 'Nicole',
    provider: 'kokoro',
    langPrefix: 'en-US',
    gender: 'female',
    preferredNames: ['michelle', 'victoria', 'hazel', 'karen', 'eva'],
    fallbackSlot: 8,
  },
  {
    id: 'af_sky',
    label: 'American — Sky (Female)',
    shortLabel: 'Sky',
    provider: 'kokoro',
    langPrefix: 'en-US',
    gender: 'female',
    preferredNames: ['ana', 'siri', 'tess', 'moira', 'fiona'],
    fallbackSlot: 9,
  },
  {
    id: 'am_adam',
    label: 'American — Adam (Male)',
    shortLabel: 'Adam',
    provider: 'kokoro',
    langPrefix: 'en-US',
    gender: 'male',
    preferredNames: ['david', 'guy', 'alex', 'mark', 'andrew'],
    fallbackSlot: 10,
  },
  {
    id: 'am_michael',
    label: 'American — Michael (Male)',
    shortLabel: 'Michael',
    provider: 'kokoro',
    langPrefix: 'en-US',
    gender: 'male',
    preferredNames: ['mark', 'christopher', 'eric', 'brian', 'fred'],
    fallbackSlot: 11,
  },
];

const PLAYBACK_SPEEDS = [0.8, 1.0, 1.25, 1.5];

const THEME_STYLES: Record<
  ReaderTheme,
  {
    bg: string;
    surface: string;
    paper: string;
    text: string;
    border: string;
    muted: string;
    pillActive: string;
  }
> = {
  light: {
    bg: 'bg-[#F8F4EA]',
    surface: 'bg-[#FFFDF8]',
    paper: 'bg-[#FFFDF8]',
    text: 'text-[#1E1B18]',
    border: 'border-[#B45309]/25',
    muted: 'text-[#1E1B18]/60',
    pillActive: 'bg-[#EFE4CC] text-[#7C2D12] font-semibold',
  },
  sepia: {
    bg: 'bg-[#EFE3C8]',
    surface: 'bg-[#F8EED8]',
    paper: 'bg-[#FBF3E0]',
    text: 'text-[#3B2A1A]',
    border: 'border-[#B45309]/35',
    muted: 'text-[#6E5338]',
    pillActive: 'bg-[#DFCCA6] text-[#3B2A1A] font-semibold',
  },
  dark: {
    bg: 'bg-[#141210]',
    surface: 'bg-[#1E1B18]',
    paper: 'bg-[#1E1B18]',
    text: 'text-[#F5EFE2]',
    border: 'border-[#B45309]/30',
    muted: 'text-[#C8BFA9]',
    pillActive: 'bg-[#7C2D12] text-[#F8F4EA] font-semibold',
  },
};

function splitIntoSentences(rawText: string): string[] {
  const normalized = rawText.replace(/\s+/g, ' ').trim();
  if (!normalized) return [];
  const matches = normalized.match(/[^.!?]+[.!?]+(\s|$)|[^.!?]+$/g);
  return (matches || [normalized])
    .map((s) => s.trim())
    .filter((s) => s.length > 1);
}

/**
 * Pick a distinct browser SpeechSynthesisVoice for a given Kokoro voice ID
 * so changing voices in fallback mode produces noticeably different voices.
 */
function pickSystemVoice(
  voiceId: string,
  available: SpeechSynthesisVoice[]
): SpeechSynthesisVoice | null {
  if (!available.length) return null;
  const spec = KOKORO_VOICES.find((v) => v.id === voiceId) || KOKORO_VOICES[0];

  const englishVoices = available.filter((v) =>
    v.lang.toLowerCase().startsWith('en')
  );
  const pool = englishVoices.length > 0 ? englishVoices : available;

  // 1) Always prioritize en-IN voices first for Indian English presets (and when matching region)
  const inPool = pool.filter((v) => v.lang.toLowerCase().startsWith('en-in'));
  const regionPool = pool.filter((v) =>
    v.lang.toLowerCase().startsWith(spec.langPrefix.toLowerCase())
  );
  const searchOrder =
    spec.langPrefix === 'en-IN'
      ? [inPool, pool].filter((l) => l.length > 0)
      : [regionPool, inPool, pool].filter((l) => l.length > 0);

  for (const list of searchOrder) {
    for (const hint of spec.preferredNames) {
      const match = list.find((v) => v.name.toLowerCase().includes(hint));
      if (match) return match;
    }
  }

  // 2) Match gender keyword in voice name
  const femaleHints = ['female', 'woman', 'samantha', 'zira', 'hazel', 'susan', 'aria', 'jenny'];
  const maleHints = ['male', 'man', 'david', 'mark', 'george', 'daniel', 'guy', 'alex'];
  const genderHints = spec.gender === 'female' ? femaleHints : maleHints;

  const genderMatches = pool.filter((v) =>
    genderHints.some((h) => v.name.toLowerCase().includes(h))
  );
  if (genderMatches.length > 0) {
    return genderMatches[spec.fallbackSlot % genderMatches.length];
  }

  // 3) Deterministic spread across available English voices
  return pool[spec.fallbackSlot % pool.length];
}

/**
 * Minimal silent 8kHz mono WAV data URI looped quietly during synthesis gaps
 * and page turns so mobile browsers keep the background media session alive.
 */
const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

function float32ToWavBlobUrl(samples: Float32Array, sampleRate: number): string {
  const numChannels = 1;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = samples.length * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bytesPerSample * 8, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return URL.createObjectURL(new Blob([buffer], { type: 'audio/wav' }));
}

function speedToEdgeRate(speed: number): string {
  const pct = Math.max(-50, Math.min(100, Math.round((speed - 1) * 100)));
  return `${pct >= 0 ? '+' : ''}${pct}%`;
}

function ReaderContent() {
  const searchParams = useSearchParams();
  const bookId = searchParams.get('id');

  const [book, setBook] = useState<Book | null>(null);
  const [format, setFormat] = useState<'epub' | 'pdf' | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Reader settings
  const [theme, setTheme] = useState<ReaderTheme>('light');
  const [fontSize, setFontSize] = useState(18);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'bookmarks' | 'chapters'>('bookmarks');
  const [writeModalOpen, setWriteModalOpen] = useState(false);

  // Navigation & position
  const [chapters, setChapters] = useState<ChapterItem[]>([]);
  const [bookmarks, setBookmarks] = useState<SavedBookmark[]>([]);
  const [currentLabel, setCurrentLabel] = useState('');
  const [currentLocation, setCurrentLocation] = useState<string | number>('');
  const [pdfPage, setPdfPage] = useState(1);
  const [pdfTotalPages, setPdfTotalPages] = useState(0);
  const [scrubValue, setScrubValue] = useState<number | null>(null);
  const [epubProgressPct, setEpubProgressPct] = useState(0);

  // Extracted lines/sentences & live PDF coordinates
  const [sentences, setSentences] = useState<string[]>([]);
  const [pdfSentences, setPdfSentences] = useState<PdfSentence[]>([]);
  const [activeSentenceIdx, setActiveSentenceIdx] = useState<number>(-1);

  // Audio Narration (Kokoro Web Worker + SpeechSynthesis fallback)
  const [isNarrating, setIsNarrating] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [voice, setVoice] = useState('en-IN-NeerjaNeural');
  const [speed, setSpeed] = useState(1.0);
  const [modelProgress, setModelProgress] = useState<number | null>(null);
  const [modelStatus, setModelStatus] = useState('');
  const [modelReady, setModelReady] = useState(false);
  const [usingFallbackVoice, setUsingFallbackVoice] = useState(false);
  const [systemVoices, setSystemVoices] = useState<SpeechSynthesisVoice[]>([]);

  // Refs
  const pageFrameRef = useRef<HTMLDivElement | null>(null);
  const epubContainerRef = useRef<HTMLDivElement | null>(null);
  const epubRenditionRef = useRef<any>(null);
  const epubBookRef = useRef<any>(null);
  const pdfWrapperRef = useRef<HTMLDivElement | null>(null);
  const pdfCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pdfOverlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pdfDocRef = useRef<any>(null);
  const pdfDprRef = useRef<number>(1);
  const workerRef = useRef<Worker | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const silentAudioElRef = useRef<HTMLAudioElement | null>(null);
  const activeObjectUrlRef = useRef<string | null>(null);
  const edgePrefetchRef = useRef<Map<string, Promise<string>>>(new Map());
  const ttsAbortRef = useRef<AbortController | null>(null);
  const playSessionRef = useRef(0);
  const formatRef = useRef<'epub' | 'pdf' | null>(null);
  const pdfPageRef = useRef<number>(1);
  const pdfTotalPagesRef = useRef<number>(0);
  const pendingAutoReadRef = useRef<boolean>(false);
  const isNarratingRef = useRef(false);
  const isPausedRef = useRef(false);
  const useSpeechFallbackRef = useRef(false);
  const sentencesRef = useRef<string[]>([]);
  const pdfSentencesRef = useRef<PdfSentence[]>([]);
  const activeIdxRef = useRef(-1);
  const voiceRef = useRef(voice);
  const speedRef = useRef(speed);
  const systemVoicesRef = useRef<SpeechSynthesisVoice[]>([]);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const hasPlayedOpenAnimRef = useRef(false);
  const nextPagePrefetchedRef = useRef<number>(-1);

  useEffect(() => {
    isNarratingRef.current = isNarrating;
  }, [isNarrating]);

  useEffect(() => {
    isPausedRef.current = isPaused;
  }, [isPaused]);

  useEffect(() => {
    sentencesRef.current = sentences;
  }, [sentences]);

  useEffect(() => {
    pdfSentencesRef.current = pdfSentences;
  }, [pdfSentences]);

  useEffect(() => {
    activeIdxRef.current = activeSentenceIdx;
  }, [activeSentenceIdx]);

  useEffect(() => {
    voiceRef.current = voice;
  }, [voice]);

  useEffect(() => {
    speedRef.current = speed;
  }, [speed]);

  useEffect(() => {
    systemVoicesRef.current = systemVoices;
  }, [systemVoices]);

  useEffect(() => {
    formatRef.current = format;
  }, [format]);

  useEffect(() => {
    pdfPageRef.current = pdfPage;
  }, [pdfPage]);

  useEffect(() => {
    pdfTotalPagesRef.current = pdfTotalPages;
  }, [pdfTotalPages]);

  const getPersistentAudio = useCallback(() => {
    return audioElRef.current;
  }, []);

  const startSilentKeepAlive = useCallback(() => {
    const el = silentAudioElRef.current;
    if (!el) return;
    el.volume = 0.01;
    el.play().catch(() => undefined);
  }, []);

  const stopSilentKeepAlive = useCallback(() => {
    const el = silentAudioElRef.current;
    if (!el) return;
    el.pause();
  }, []);

  const releaseActiveObjectUrl = useCallback(() => {
    if (activeObjectUrlRef.current) {
      URL.revokeObjectURL(activeObjectUrlRef.current);
      activeObjectUrlRef.current = null;
    }
  }, []);

  // Preload available browser system voices for SpeechSynthesis fallback
  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const loadVoices = () => {
      const v = window.speechSynthesis.getVoices();
      if (v.length > 0) setSystemVoices(v);
    };
    loadVoices();
    window.speechSynthesis.addEventListener('voiceschanged', loadVoices);
    return () => {
      window.speechSynthesis.removeEventListener('voiceschanged', loadVoices);
    };
  }, []);

  // Trigger lightweight CSS 3D page-turn animation on the page frame
  const triggerPageAnim = useCallback(
    (kind: 'open' | 'next' | 'prev') => {
      const el = pageFrameRef.current;
      if (!el) return;
      el.classList.remove(
        'animate-book-open',
        'animate-page-next',
        'animate-page-prev'
      );
      // Force reflow to restart animation smoothly
      void el.offsetWidth;
      if (kind === 'open') el.classList.add('animate-book-open');
      else if (kind === 'next') el.classList.add('animate-page-next');
      else el.classList.add('animate-page-prev');
    },
    []
  );

  // Play book-opening animation once loading completes
  useEffect(() => {
    if (!loading && book && !hasPlayedOpenAnimRef.current) {
      hasPlayedOpenAnimRef.current = true;
      setTimeout(() => triggerPageAnim('open'), 30);
    }
  }, [loading, book, triggerPageAnim]);

  // Load saved bookmarks for this book
  useEffect(() => {
    if (!bookId || typeof window === 'undefined') return;
    try {
      const raw = localStorage.getItem(`reader_bookmarks_${bookId}`);
      if (raw) {
        setBookmarks(JSON.parse(raw) as SavedBookmark[]);
      }
    } catch {
      // Ignore malformed storage
    }
  }, [bookId]);

  // Persist reading position helper
  const savePosition = useCallback(
    (location: string | number, label: string) => {
      if (!bookId || typeof window === 'undefined') return;
      setCurrentLocation(location);
      setCurrentLabel(label);
      try {
        localStorage.setItem(
          `reader_pos_${bookId}`,
          JSON.stringify({ location, label })
        );
      } catch {
        // Ignore quota errors
      }
    },
    [bookId]
  );

  // Draw translucent antique-gold highlight rectangles across all visual line segments spanned by the active sentence
  useEffect(() => {
    if (format !== 'pdf') return;
    const overlay = pdfOverlayCanvasRef.current;
    if (!overlay) return;
    const ctx = overlay.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, overlay.width, overlay.height);

    const activeSentence =
      activeSentenceIdx >= 0 ? pdfSentencesRef.current[activeSentenceIdx] : null;
    if (!activeSentence || activeSentence.rects.length === 0) return;

    const padX = 4 * pdfDprRef.current;
    const padY = 2.5 * pdfDprRef.current;
    const radius = 4 * pdfDprRef.current;

    activeSentence.rects.forEach((rect, i) => {
      const rx = Math.max(0, rect.x - padX);
      const ry = Math.max(0, rect.y - padY);
      const rw = Math.min(overlay.width - rx, rect.width + padX * 2);
      const rh = Math.min(overlay.height - ry, rect.height + padY * 2);

      ctx.fillStyle = 'rgba(234, 179, 8, 0.32)';
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(rx, ry, rw, rh, radius);
      } else {
        ctx.rect(rx, ry, rw, rh);
      }
      ctx.fill();

      // Subtle brass-gold left indicator bar on the starting line of the sentence
      if (i === 0) {
        ctx.fillStyle = 'rgba(180, 83, 9, 0.68)';
        ctx.fillRect(rx, ry, 3 * pdfDprRef.current, rh);
      }
    });
  }, [activeSentenceIdx, pdfSentences, format]);

  // Extract sentences from active EPUB view
  const extractEpubSentences = useCallback(() => {
    const rendition = epubRenditionRef.current;
    if (!rendition) return;
    try {
      const contentsList = rendition.getContents() as Array<{
        document: Document;
      }>;
      const textParts: string[] = [];
      contentsList.forEach((c) => {
        const bodyText = c.document?.body?.innerText || '';
        if (bodyText.trim()) textParts.push(bodyText);
      });
      const extracted = splitIntoSentences(textParts.join(' '));
      setSentences(extracted);
    } catch {
      setSentences([]);
    }
  }, []);

  // Highlight active sentence inside EPUB iframe DOM
  useEffect(() => {
    if (format !== 'epub' || !epubRenditionRef.current) return;
    const rendition = epubRenditionRef.current;
    try {
      const contentsList = rendition.getContents() as Array<{
        document: Document;
      }>;
      const targetSentence =
        activeSentenceIdx >= 0 ? sentences[activeSentenceIdx] : '';

      contentsList.forEach((c) => {
        const doc = c.document;
        if (!doc?.body) return;
        const prev = doc.querySelectorAll('mark[data-kokoro-hl]');
        prev.forEach((el) => {
          const parent = el.parentNode;
          if (parent) {
            parent.replaceChild(
              doc.createTextNode(el.textContent || ''),
              el
            );
            parent.normalize();
          }
        });

        if (!targetSentence || targetSentence.length < 4) return;
        const snippet = targetSentence.slice(0, 40);
        const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
        let node: Node | null;
        while ((node = walker.nextNode())) {
          const val = node.nodeValue || '';
          const idx = val.indexOf(snippet);
          if (idx !== -1 && node.parentNode) {
            const range = doc.createRange();
            const end = Math.min(val.length, idx + targetSentence.length);
            range.setStart(node, idx);
            range.setEnd(node, end);
            const mark = doc.createElement('mark');
            mark.setAttribute('data-kokoro-hl', 'true');
            mark.style.backgroundColor = 'rgba(234, 179, 8, 0.32)';
            mark.style.color = 'inherit';
            mark.style.borderRadius = '3px';
            mark.style.padding = '0 2px';
            try {
              range.surroundContents(mark);
              mark.scrollIntoView({ behavior: 'smooth', block: 'center' });
            } catch {
              // Range crosses element boundaries; fallback to caption highlight
            }
            break;
          }
        }
      });
    } catch {
      // Ignore DOM highlight errors across pages
    }
  }, [activeSentenceIdx, sentences, format]);

  // Render PDF page scaled to fit both width and height + extract line coordinates
  const renderPdfPage = useCallback(
    async (pageNum: number) => {
      const pdfDoc = pdfDocRef.current;
      const canvas = pdfCanvasRef.current;
      const overlay = pdfOverlayCanvasRef.current;
      const wrapper = pdfWrapperRef.current;
      if (!pdfDoc || !canvas || !wrapper) return;

      const clamped = Math.max(1, Math.min(pageNum, pdfDoc.numPages));
      setPdfPage(clamped);

      const page = await pdfDoc.getPage(clamped);
      const unscaledViewport = page.getViewport({ scale: 1 });

      const availableWidth = Math.max(200, wrapper.clientWidth - 20);
      const availableHeight = Math.max(200, wrapper.clientHeight - 20);

      const fitScale = Math.min(
        availableWidth / unscaledViewport.width,
        availableHeight / unscaledViewport.height
      );
      const zoomMultiplier = fontSize / 18;
      const dpr =
        typeof window !== 'undefined'
          ? Math.min(window.devicePixelRatio || 1, 2)
          : 1;
      pdfDprRef.current = dpr;

      const renderViewport = page.getViewport({
        scale: fitScale * zoomMultiplier * dpr,
      });

      const context = canvas.getContext('2d');
      if (!context) return;

      const pixelW = Math.floor(renderViewport.width);
      const pixelH = Math.floor(renderViewport.height);
      const cssW = `${Math.floor(pixelW / dpr)}px`;
      const cssH = `${Math.floor(pixelH / dpr)}px`;

      canvas.width = pixelW;
      canvas.height = pixelH;
      canvas.style.width = cssW;
      canvas.style.height = cssH;

      if (overlay) {
        overlay.width = pixelW;
        overlay.height = pixelH;
        overlay.style.width = cssW;
        overlay.style.height = cssH;
        const oCtx = overlay.getContext('2d');
        oCtx?.clearRect(0, 0, pixelW, pixelH);
      }

      await page.render({ canvasContext: context, viewport: renderViewport })
        .promise;

      // Extract text items with exact canvas bounding boxes grouped into lines
      const pdfjsLib = await import('pdfjs-dist');
      const textContent = await page.getTextContent();

      interface RawPiece {
        str: string;
        x: number;
        yTop: number;
        baselineY: number;
        width: number;
        height: number;
      }

      const pieces: RawPiece[] = [];
      for (const item of textContent.items as Array<{
        str?: string;
        transform?: number[];
        width?: number;
        height?: number;
      }>) {
        if (!item.str || !item.str.trim() || !item.transform) continue;
        const tx = pdfjsLib.Util.transform(
          renderViewport.transform,
          item.transform
        );
        const fontHeight = Math.max(
          8 * dpr,
          Math.hypot(tx[2], tx[3]) || (item.height || 12) * renderViewport.scale
        );
        const itemWidth = Math.max(
          2,
          (item.width || 0) * renderViewport.scale
        );
        const x = tx[4];
        const baselineY = tx[5];
        const yTop = baselineY - fontHeight * 0.85;

        pieces.push({
          str: item.str,
          x,
          yTop,
          baselineY,
          width: itemWidth,
          height: fontHeight,
        });
      }

      // Sort top-to-bottom, then left-to-right
      pieces.sort((a, b) => {
        if (Math.abs(a.baselineY - b.baselineY) > Math.max(6 * dpr, a.height * 0.45)) {
          return a.baselineY - b.baselineY;
        }
        return a.x - b.x;
      });

      const groupedLines: Array<{
        baselineY: number;
        minX: number;
        minY: number;
        maxX: number;
        maxY: number;
        parts: Array<{ x: number; yTop: number; width: number; height: number; str: string }>;
      }> = [];

      for (const p of pieces) {
        const last = groupedLines[groupedLines.length - 1];
        const threshold = Math.max(6 * dpr, p.height * 0.55);
        if (last && Math.abs(p.baselineY - last.baselineY) <= threshold) {
          last.parts.push({
            x: p.x,
            yTop: p.yTop,
            width: p.width,
            height: p.height,
            str: p.str,
          });
          last.minX = Math.min(last.minX, p.x);
          last.minY = Math.min(last.minY, p.yTop);
          last.maxX = Math.max(last.maxX, p.x + p.width);
          last.maxY = Math.max(last.maxY, p.yTop + p.height);
        } else {
          groupedLines.push({
            baselineY: p.baselineY,
            minX: p.x,
            minY: p.yTop,
            maxX: p.x + p.width,
            maxY: p.yTop + p.height,
            parts: [
              {
                x: p.x,
                yTop: p.yTop,
                width: p.width,
                height: p.height,
                str: p.str,
              },
            ],
          });
        }
      }

      // Build continuous paragraph text with a character-offset map linking back to exact line/word rects
      interface OffsetSpan {
        start: number;
        end: number;
        lineIdx: number;
        rect: PdfRect;
      }

      let fullText = '';
      const offsetSpans: OffsetSpan[] = [];
      let prevLineMeta: { baselineY: number; height: number; text: string } | null =
        null;

      groupedLines.forEach((g, lineIdx) => {
        g.parts.sort((a, b) => a.x - b.x);
        const lineText = g.parts
          .map((part) => part.str.trim())
          .filter(Boolean)
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();
        if (!lineText) return;

        const lineHeight = Math.max(10 * dpr, g.maxY - g.minY);

        if (prevLineMeta) {
          const lineGap = g.baselineY - prevLineMeta.baselineY;
          const isParagraphBreak =
            lineGap > Math.max(lineHeight, prevLineMeta.height) * 1.65;
          const endsWithSoftHyphen =
            /[A-Za-z]-$/.test(fullText) && /^[a-z]/.test(lineText);

          if (isParagraphBreak) {
            fullText += '\n\n';
          } else if (endsWithSoftHyphen) {
            fullText = fullText.slice(0, -1);
            const lastSpan = offsetSpans[offsetSpans.length - 1];
            if (lastSpan && lastSpan.end > fullText.length) {
              lastSpan.end = fullText.length;
            }
          } else {
            fullText += ' ';
          }
        }

        // Map each piece/item inside the line to its exact character range & bounding rect
        g.parts.forEach((part, pIdx) => {
          const trimmed = part.str.replace(/\s+/g, ' ').trim();
          if (!trimmed) return;
          if (pIdx > 0 && !fullText.endsWith(' ') && !fullText.endsWith('\n')) {
            fullText += ' ';
          }
          const start = fullText.length;
          fullText += trimmed;
          const end = fullText.length;
          offsetSpans.push({
            start,
            end,
            lineIdx,
            rect: {
              x: part.x,
              y: part.yTop,
              width: Math.max(4, part.width),
              height: Math.max(10 * dpr, part.height),
            },
          });
        });

        prevLineMeta = {
          baselineY: g.baselineY,
          height: lineHeight,
          text: lineText,
        };
      });

      // Split reconstructed text into natural complete sentences via Intl.Segmenter (with regex fallback)
      const sentenceRanges = splitParagraphIntoSentenceRanges(fullText);
      const extractedSentences: PdfSentence[] = sentenceRanges
        .map(({ start, end }) => {
          const text = fullText.slice(start, end).replace(/\s+/g, ' ').trim();
          if (!text) return null;

          // Merge overlapping rects per visual line so multi-line sentences highlight cleanly
          const rectsByLine = new Map<number, PdfRect>();
          for (const span of offsetSpans) {
            if (span.end <= start || span.start >= end) continue;
            const spanLen = Math.max(1, span.end - span.start);
            const overlapStart = Math.max(start, span.start);
            const overlapEnd = Math.min(end, span.end);
            const startRatio = (overlapStart - span.start) / spanLen;
            const endRatio = (overlapEnd - span.start) / spanLen;

            const rx = span.rect.x + span.rect.width * startRatio;
            const rw = Math.max(4, span.rect.width * (endRatio - startRatio));
            const ry = span.rect.y;
            const rh = span.rect.height;

            const existing = rectsByLine.get(span.lineIdx);
            if (existing) {
              const minX = Math.min(existing.x, rx);
              const minY = Math.min(existing.y, ry);
              const maxX = Math.max(existing.x + existing.width, rx + rw);
              const maxY = Math.max(existing.y + existing.height, ry + rh);
              rectsByLine.set(span.lineIdx, {
                x: minX,
                y: minY,
                width: maxX - minX,
                height: maxY - minY,
              });
            } else {
              rectsByLine.set(span.lineIdx, { x: rx, y: ry, width: rw, height: rh });
            }
          }

          const rects = Array.from(rectsByLine.entries())
            .sort((a, b) => a[0] - b[0])
            .map((entry) => entry[1]);

          return { text, rects };
        })
        .filter((item): item is PdfSentence => item !== null && item.text.length > 0);

      pdfSentencesRef.current = extractedSentences;
      setPdfSentences(extractedSentences);
      setSentences(extractedSentences.map((s) => s.text));

      savePosition(clamped, `Page ${clamped} of ${pdfDoc.numPages}`);
    },
    [fontSize, savePosition]
  );

  // Fetch book metadata and stream file from R2
  useEffect(() => {
    let cancelled = false;

    async function initReader() {
      if (!bookId) {
        setError('No book ID provided.');
        setLoading(false);
        return;
      }
      if (!isSupabaseConfigured) {
        setError('Supabase environment variables are not configured.');
        setLoading(false);
        return;
      }

      try {
        const supabase = getSupabaseClient();
        const { data: bookRow, error: fetchError } = await supabase
          .from('books')
          .select('*')
          .eq('id', bookId)
          .single();

        if (fetchError || !bookRow) {
          throw new Error(fetchError?.message || 'Book not found.');
        }

        if (cancelled) return;
        const loadedBook = bookRow as Book;
        setBook(loadedBook);

        const workerBase = (
          process.env.NEXT_PUBLIC_UPLOAD_WORKER_URL || ''
        )
          .trim()
          .replace(/\/+$/, '');
        const proxyUrl = workerBase
          ? `${workerBase}/file?url=${encodeURIComponent(loadedBook.book_url)}`
          : null;

        let fileData: ArrayBuffer | null = null;
        let lastFetchError: unknown = null;

        // 1. Stream directly from R2 via Worker /file route (zero r2.dev CORS/throttling issues)
        if (proxyUrl) {
          try {
            const proxyRes = await fetch(proxyUrl, {
              mode: 'cors',
              credentials: 'omit',
            });
            if (!proxyRes.ok) {
              throw new Error(`Worker proxy failed: ${proxyRes.status}`);
            }
            fileData = await proxyRes.arrayBuffer();
          } catch (proxyErr) {
            lastFetchError = proxyErr;
          }
        }

        // 2. Automatic fallback to direct R2 URL if proxy fails
        if (!fileData) {
          try {
            const directRes = await fetch(loadedBook.book_url, {
              mode: 'cors',
              credentials: 'omit',
            });
            if (!directRes.ok) {
              throw new Error(`Failed to load PDF: ${directRes.status}`);
            }
            fileData = await directRes.arrayBuffer();
          } catch (directErr) {
            const detail =
              directErr instanceof Error
                ? directErr.message
                : lastFetchError instanceof Error
                ? lastFetchError.message
                : 'Network error';
            throw new Error(`${detail} — URL: ${loadedBook.book_url}`);
          }
        }
        if (cancelled) return;

        const isPdfFile = /\.pdf(\?.*)?$/i.test(loadedBook.book_url);
        const savedRaw = localStorage.getItem(`reader_pos_${bookId}`);
        const savedPos = savedRaw
          ? (JSON.parse(savedRaw) as { location: string | number })
          : null;

        if (isPdfFile) {
          setFormat('pdf');
          const pdfjsLib = await import('pdfjs-dist');
          pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';

          const pdfDoc = await pdfjsLib.getDocument({ data: fileData }).promise;
          if (cancelled) return;

          pdfDocRef.current = pdfDoc;
          setPdfTotalPages(pdfDoc.numPages);

          const pageChapters: ChapterItem[] = Array.from(
            { length: pdfDoc.numPages },
            (_, idx) => ({
              label: `Page ${idx + 1}`,
              target: idx + 1,
            })
          );
          setChapters(pageChapters);

          const initialPage =
            typeof savedPos?.location === 'number' ? savedPos.location : 1;
          setLoading(false);
          setTimeout(() => {
            if (!cancelled) renderPdfPage(initialPage);
          }, 50);
        } else {
          setFormat('epub');
          const ePubModule = await import('epubjs');
          const ePub = ePubModule.default;
          const epubBook = ePub(fileData);
          epubBookRef.current = epubBook;

          setLoading(false);

          setTimeout(async () => {
            if (cancelled || !epubContainerRef.current) return;
            const rendition = epubBook.renderTo(epubContainerRef.current, {
              width: '100%',
              height: '100%',
              spread: 'none',
            });
            epubRenditionRef.current = rendition;

            rendition.themes.register('light', {
              body: {
                background: '#FFFDF8',
                color: '#1E1B18',
                'line-height': '1.75',
              },
            });
            rendition.themes.register('sepia', {
              body: {
                background: '#FBF3E0',
                color: '#3B2A1A',
                'line-height': '1.75',
              },
            });
            rendition.themes.register('dark', {
              body: {
                background: '#1E1B18',
                color: '#F5EFE2',
                'line-height': '1.75',
              },
            });
            rendition.themes.select(theme);
            rendition.themes.fontSize(`${fontSize}px`);

            rendition.hooks.content.register(
              (contents: { document: Document }) => {
                const doc = contents?.document;
                if (!doc) return;
                doc.addEventListener('click', (ev: MouseEvent) => {
                  const target = ev.target as HTMLElement | null;
                  if (!target) return;
                  const block = target.closest(
                    'p, h1, h2, h3, h4, h5, h6, li, blockquote'
                  );
                  const rawClicked = (
                    block?.textContent ||
                    target.textContent ||
                    ''
                  )
                    .replace(/\s+/g, ' ')
                    .trim();
                  if (!rawClicked || rawClicked.length < 3) return;
                  const snippet = rawClicked.slice(0, 32).toLowerCase();
                  const idx = sentencesRef.current.findIndex(
                    (s) =>
                      s.toLowerCase().includes(snippet) ||
                      snippet.includes(s.slice(0, 24).toLowerCase())
                  );
                  if (idx >= 0) {
                    isNarratingRef.current = true;
                    isPausedRef.current = false;
                    setIsNarrating(true);
                    setIsPaused(false);
                    startSilentKeepAlive();
                    if ('mediaSession' in navigator) {
                      navigator.mediaSession.playbackState = 'playing';
                    }
                    advanceSpeakRef.current(idx);
                  }
                });
              }
            );

            rendition.on(
              'relocated',
              (location: {
                start?: {
                  cfi?: string;
                  percentage?: number;
                  displayed?: { page?: number; total?: number };
                };
              }) => {
                const cfi = location?.start?.cfi;
                const page = location?.start?.displayed?.page;
                const total = location?.start?.displayed?.total;
                if (typeof location?.start?.percentage === 'number') {
                  setEpubProgressPct(
                    Math.round(location.start.percentage * 100)
                  );
                }
                if (cfi) {
                  const label =
                    page && total ? `Page ${page} of ${total}` : 'Reading';
                  savePosition(cfi, label);
                }
                extractEpubSentences();
                if (
                  pendingAutoReadRef.current &&
                  isNarratingRef.current &&
                  !isPausedRef.current
                ) {
                  pendingAutoReadRef.current = false;
                  setTimeout(() => {
                    if (isNarratingRef.current && !isPausedRef.current) {
                      advanceSpeakRef.current(0);
                    }
                  }, 150);
                }
              }
            );

            const nav = await epubBook.loaded.navigation;
            if (nav?.toc) {
              setChapters(
                nav.toc.map((item: { label: string; href: string }) => ({
                  label: item.label.trim(),
                  target: item.href,
                }))
              );
            }

            await epubBook.ready;
            try {
              await epubBook.locations.generate(1200);
            } catch {
              // Ignore optional location generation errors
            }

            const startTarget =
              typeof savedPos?.location === 'string'
                ? savedPos.location
                : undefined;
            await rendition.display(startTarget);
            extractEpubSentences();
          }, 50);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : 'Unable to open book.'
          );
          setLoading(false);
        }
      }
    }

    initReader();

    return () => {
      cancelled = true;
      epubBookRef.current?.destroy?.();
      pdfDocRef.current?.destroy?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookId]);

  // Apply theme & font size changes dynamically
  useEffect(() => {
    if (format === 'epub' && epubRenditionRef.current) {
      epubRenditionRef.current.themes.select(theme);
      epubRenditionRef.current.themes.fontSize(`${fontSize}px`);
    } else if (format === 'pdf' && pdfDocRef.current) {
      renderPdfPage(pdfPage);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme, fontSize]);

  // Re-fit PDF page on window resize
  useEffect(() => {
    if (format !== 'pdf' || !pdfDocRef.current) return;
    const handleResize = () => {
      renderPdfPage(pdfPage);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [format, pdfPage, renderPdfPage]);

  const advanceSpeakRef = useRef<(idx: number) => void>(() => undefined);

  // Stop audio playback cleanly with monotonic run counter + AbortController
  const stopAudio = useCallback(() => {
    playSessionRef.current += 1;
    ttsAbortRef.current?.abort();
    ttsAbortRef.current = null;
    isNarratingRef.current = false;
    isPausedRef.current = false;
    pendingAutoReadRef.current = false;
    setIsNarrating(false);
    setIsPaused(false);
    setActiveSentenceIdx(-1);

    workerRef.current?.postMessage({ type: 'cancel' });
    stopSilentKeepAlive();

    if (audioElRef.current) {
      audioElRef.current.onended = null;
      audioElRef.current.onerror = null;
      audioElRef.current.pause();
    }
    releaseActiveObjectUrl();
    edgePrefetchRef.current.clear();
    nextPagePrefetchedRef.current = -1;

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }

    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
      navigator.mediaSession.playbackState = 'none';
    }
  }, [releaseActiveObjectUrl, stopSilentKeepAlive]);

  // Navigation handlers with 3D page-turn animation
  const handlePrevPage = useCallback(() => {
    if (isNarratingRef.current) stopAudio();
    if (format === 'epub' && epubRenditionRef.current) {
      triggerPageAnim('prev');
      epubRenditionRef.current.prev();
    } else if (format === 'pdf' && pdfPage > 1) {
      triggerPageAnim('prev');
      renderPdfPage(pdfPage - 1);
    }
  }, [format, pdfPage, renderPdfPage, stopAudio, triggerPageAnim]);

  const handleNextPage = useCallback(() => {
    if (isNarratingRef.current) stopAudio();
    if (format === 'epub' && epubRenditionRef.current) {
      triggerPageAnim('next');
      epubRenditionRef.current.next();
    } else if (format === 'pdf' && pdfPage < pdfTotalPages) {
      triggerPageAnim('next');
      renderPdfPage(pdfPage + 1);
    }
  }, [format, pdfPage, pdfTotalPages, renderPdfPage, stopAudio, triggerPageAnim]);

  // Global keyboard arrow & PageUp/PageDown navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }
      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        handleNextPage();
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        handlePrevPage();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleNextPage, handlePrevPage]);

  // Touch swipe handlers (min 50px horizontal threshold)
  function handleTouchStart(e: TouchEvent<HTMLDivElement>) {
    const touch = e.touches[0];
    if (!touch) return;
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  }

  function handleTouchEnd(e: TouchEvent<HTMLDivElement>) {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start) return;

    const touch = e.changedTouches[0];
    if (!touch) return;

    const deltaX = touch.clientX - start.x;
    const deltaY = touch.clientY - start.y;

    if (Math.abs(deltaX) >= 50 && Math.abs(deltaX) > Math.abs(deltaY)) {
      if (deltaX < 0) {
        handleNextPage();
      } else {
        handlePrevPage();
      }
    }
  }

  // Cancel current audio element / in-flight fetch without resetting narration mode
  const cancelCurrentUtterance = useCallback(() => {
    playSessionRef.current += 1;
    ttsAbortRef.current?.abort();
    ttsAbortRef.current = null;
    workerRef.current?.postMessage({ type: 'cancel' });

    if (audioElRef.current) {
      audioElRef.current.onended = null;
      audioElRef.current.onerror = null;
      audioElRef.current.pause();
    }

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }, []);

  // Browser SpeechSynthesis fallback using distinct mapped system voices
  const speakWithBrowserSpeech = useCallback(
    (idx: number) => {
      const list = sentencesRef.current;
      if (
        idx < 0 ||
        idx >= list.length ||
        typeof window === 'undefined' ||
        !('speechSynthesis' in window)
      ) {
        stopAudio();
        return;
      }

      window.speechSynthesis.cancel();
      setActiveSentenceIdx(idx);
      activeIdxRef.current = idx;
      const sessionId = ++playSessionRef.current;

      const utterance = new SpeechSynthesisUtterance(list[idx]);
      const available =
        systemVoicesRef.current.length > 0
          ? systemVoicesRef.current
          : window.speechSynthesis.getVoices();
      const chosen = pickSystemVoice(voiceRef.current, available);
      if (chosen) {
        utterance.voice = chosen;
        utterance.lang = chosen.lang;
      }
      utterance.rate = speedRef.current;

      utterance.onend = () => {
        if (
          !isNarratingRef.current ||
          isPausedRef.current ||
          sessionId !== playSessionRef.current
        ) {
          return;
        }
        const nextIdx = activeIdxRef.current + 1;
        if (nextIdx < sentencesRef.current.length) {
          speakWithBrowserSpeech(nextIdx);
        } else {
          // Auto-advance to next page if available
          handleAutoAdvanceRef.current();
        }
      };
      utterance.onerror = (ev) => {
        if (
          ev.error !== 'interrupted' &&
          ev.error !== 'canceled' &&
          sessionId === playSessionRef.current
        ) {
          stopAudio();
        }
      };
      window.speechSynthesis.speak(utterance);
    },
    [stopAudio]
  );

  const handleAutoAdvanceRef = useRef<() => void>(() => undefined);

  // Fetch an Edge TTS MP3 blob URL with caching/prefetching & optional AbortSignal
  const fetchEdgeAudioBlobUrl = useCallback(
    (
      text: string,
      voiceId: string,
      speedVal: number,
      signal?: AbortSignal
    ): Promise<string> => {
      const workerBase = (process.env.NEXT_PUBLIC_UPLOAD_WORKER_URL || '')
        .trim()
        .replace(/\/+$/, '');
      const ttsUrl = workerBase ? `${workerBase}/tts` : '';
      if (!ttsUrl) {
        return Promise.reject(new Error('Missing TTS worker URL'));
      }

      const rateStr = speedToEdgeRate(speedVal);
      const cacheKey = `${voiceId}|${rateStr}|${text}`;
      const existing = edgePrefetchRef.current.get(cacheKey);
      if (existing) return existing;

      const promise = fetch(ttsUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        mode: 'cors',
        credentials: 'omit',
        signal,
        body: JSON.stringify({ text, voice: voiceId, rate: rateStr }),
      })
        .then(async (res) => {
          if (!res.ok) throw new Error(`TTS HTTP ${res.status}`);
          const blob = await res.blob();
          return URL.createObjectURL(blob);
        })
        .catch((err) => {
          edgePrefetchRef.current.delete(cacheKey);
          throw err;
        });

      edgePrefetchRef.current.set(cacheKey, promise);
      return promise;
    },
    []
  );

  // Pre-fetch the first sentence of the next PDF page so page turns stay seamless while screen is off
  const prefetchNextPdfPageFirstSentence = useCallback(
    (voiceId: string, speedVal: number) => {
      if (
        formatRef.current !== 'pdf' ||
        !pdfDocRef.current ||
        pdfPageRef.current >= pdfTotalPagesRef.current
      ) {
        return;
      }
      const nextPageNum = pdfPageRef.current + 1;
      if (nextPagePrefetchedRef.current === nextPageNum) return;
      nextPagePrefetchedRef.current = nextPageNum;

      pdfDocRef.current
        .getPage(nextPageNum)
        .then((pg: any) => pg.getTextContent())
        .then((tc: { items: Array<{ str?: string }> }) => {
          const raw = tc.items
            .map((it) => it.str || '')
            .join(' ')
            .replace(/\s+/g, ' ')
            .trim();
          const firstRanges = splitParagraphIntoSentenceRanges(raw);
          const firstSentence =
            firstRanges.length > 0
              ? raw.slice(firstRanges[0].start, firstRanges[0].end).trim()
              : '';
          if (firstSentence) {
            fetchEdgeAudioBlobUrl(firstSentence, voiceId, speedVal).catch(
              () => undefined
            );
          }
        })
        .catch(() => undefined);
    },
    [fetchEdgeAudioBlobUrl]
  );

  // Request a specific sentence using persistent DOM <audio> elements + AbortController + prefetch queue
  const speakSentenceAt = useCallback(
    (idx: number) => {
      const list = sentencesRef.current;
      if (idx < 0 || idx >= list.length) {
        handleAutoAdvanceRef.current();
        return;
      }

      const selectedSpec =
        KOKORO_VOICES.find((v) => v.id === voiceRef.current) ||
        KOKORO_VOICES[0];

      const playUrlPersistently = (
        audioUrl: string,
        sessionId: number,
        isPrefetchedUrl: boolean
      ) => {
        if (
          sessionId !== playSessionRef.current ||
          !isNarratingRef.current ||
          isPausedRef.current
        ) {
          return;
        }
        const audio = getPersistentAudio();
        if (!audio) return;

        audio.onended = null;
        audio.onerror = null;

        if (!isPrefetchedUrl) {
          releaseActiveObjectUrl();
          activeObjectUrlRef.current = audioUrl;
        }

        audio.src = audioUrl;
        audio.playbackRate = 1.0;

        audio.onended = () => {
          if (
            !isNarratingRef.current ||
            isPausedRef.current ||
            sessionId !== playSessionRef.current
          ) {
            return;
          }
          startSilentKeepAlive();
          const nextIdx = activeIdxRef.current + 1;
          if (nextIdx < sentencesRef.current.length) {
            speakSentenceAt(nextIdx);
          } else {
            handleAutoAdvanceRef.current();
          }
        };

        audio.onerror = () => {
          if (
            !isNarratingRef.current ||
            isPausedRef.current ||
            sessionId !== playSessionRef.current
          ) {
            return;
          }
          setUsingFallbackVoice(true);
          setModelStatus('Using browser en-IN voice');
          speakWithBrowserSpeech(idx);
        };

        audio.play().catch(() => {
          // Keep silent loop active if autoplay policy momentarily pauses
        });
      };

      // 1) Microsoft Indian English neural voices via Worker POST /tts (best for background screen-off playback)
      if (selectedSpec.provider === 'edge') {
        cancelCurrentUtterance();
        startSilentKeepAlive();
        setActiveSentenceIdx(idx);
        activeIdxRef.current = idx;
        setUsingFallbackVoice(false);
        setModelStatus('');

        const sessionId = ++playSessionRef.current;
        const controller = new AbortController();
        ttsAbortRef.current = controller;

        const currentVoice = selectedSpec.id;
        const currentSpeed = speedRef.current;

        // Pre-fetch N+1 sentence immediately (and page N+1 sentence 0 near end of page)
        const nextText = list[idx + 1];
        if (nextText) {
          fetchEdgeAudioBlobUrl(nextText, currentVoice, currentSpeed).catch(
            () => undefined
          );
        } else {
          prefetchNextPdfPageFirstSentence(currentVoice, currentSpeed);
        }

        fetchEdgeAudioBlobUrl(
          list[idx],
          currentVoice,
          currentSpeed,
          controller.signal
        )
          .then((blobUrl) => {
            if (
              controller.signal.aborted ||
              sessionId !== playSessionRef.current ||
              !isNarratingRef.current ||
              isPausedRef.current
            ) {
              return;
            }
            playUrlPersistently(blobUrl, sessionId, true);
          })
          .catch((err) => {
            if (
              controller.signal.aborted ||
              (err instanceof DOMException && err.name === 'AbortError') ||
              sessionId !== playSessionRef.current ||
              !isNarratingRef.current ||
              isPausedRef.current
            ) {
              return;
            }
            setUsingFallbackVoice(true);
            setModelStatus('Using browser en-IN voice');
            speakWithBrowserSpeech(idx);
          });
        return;
      }

      if (useSpeechFallbackRef.current) {
        speakWithBrowserSpeech(idx);
        return;
      }

      if (!workerRef.current) {
        try {
          const worker = new Worker(
            new URL('../../workers/kokoro.worker.ts', import.meta.url),
            { type: 'module' }
          );
          workerRef.current = worker;

          worker.onerror = () => {
            useSpeechFallbackRef.current = true;
            setUsingFallbackVoice(true);
            setModelProgress(null);
            setModelStatus('Using browser voice (Kokoro unavailable)');
            if (isNarratingRef.current && !isPausedRef.current) {
              speakWithBrowserSpeech(Math.max(0, activeIdxRef.current));
            }
          };

          worker.onmessage = async (event: MessageEvent) => {
            const msg = event.data as
              | {
                  type: 'progress';
                  progress: number;
                  status: string;
                  file: string;
                }
              | { type: 'ready' }
              | {
                  type: 'audio';
                  id: number;
                  samples: Float32Array;
                  sampleRate: number;
                }
              | { type: 'error'; error: string };

            if (msg.type === 'progress') {
              setModelProgress(Math.round(msg.progress));
              setModelStatus(
                msg.file ? `Caching ${msg.file}...` : msg.status
              );
            } else if (msg.type === 'ready') {
              setModelReady(true);
              setModelProgress(null);
              setModelStatus('');
            } else if (msg.type === 'error') {
              useSpeechFallbackRef.current = true;
              setUsingFallbackVoice(true);
              setModelProgress(null);
              setModelStatus('Using built-in browser voice');
              if (isNarratingRef.current && !isPausedRef.current) {
                speakWithBrowserSpeech(Math.max(0, activeIdxRef.current));
              }
            } else if (msg.type === 'audio') {
              if (
                msg.id !== playSessionRef.current ||
                !isNarratingRef.current ||
                isPausedRef.current
              ) {
                return;
              }
              const wavUrl = float32ToWavBlobUrl(msg.samples, msg.sampleRate);
              playUrlPersistently(wavUrl, msg.id, false);
            }
          };
        } catch {
          useSpeechFallbackRef.current = true;
          setUsingFallbackVoice(true);
          setModelStatus('Using built-in browser voice');
          speakWithBrowserSpeech(idx);
          return;
        }
      }

      cancelCurrentUtterance();
      startSilentKeepAlive();
      setActiveSentenceIdx(idx);
      activeIdxRef.current = idx;
      const sessionId = ++playSessionRef.current;
      workerRef.current.postMessage({
        type: 'speak',
        id: sessionId,
        text: list[idx],
        voice: voiceRef.current,
        speed: speedRef.current,
      });
    },
    [
      cancelCurrentUtterance,
      fetchEdgeAudioBlobUrl,
      getPersistentAudio,
      prefetchNextPdfPageFirstSentence,
      releaseActiveObjectUrl,
      speakWithBrowserSpeech,
      startSilentKeepAlive,
    ]
  );

  // Keep refs wired for auto-advancing across pages while locked/backgrounded
  useEffect(() => {
    advanceSpeakRef.current = speakSentenceAt;
  }, [speakSentenceAt]);

  useEffect(() => {
    handleAutoAdvanceRef.current = async () => {
      if (!isNarratingRef.current || isPausedRef.current) {
        stopAudio();
        return;
      }

      startSilentKeepAlive();

      if (
        formatRef.current === 'pdf' &&
        pdfPageRef.current < pdfTotalPagesRef.current
      ) {
        const nextPage = pdfPageRef.current + 1;
        triggerPageAnim('next');
        await renderPdfPage(nextPage);
        setTimeout(() => {
          if (isNarratingRef.current && !isPausedRef.current) {
            if (sentencesRef.current.length > 0) {
              speakSentenceAt(0);
            } else {
              handleAutoAdvanceRef.current();
            }
          }
        }, 120);
        return;
      }

      if (formatRef.current === 'epub' && epubRenditionRef.current) {
        pendingAutoReadRef.current = true;
        triggerPageAnim('next');
        epubRenditionRef.current.next();
        return;
      }

      stopAudio();
    };
  }, [
    renderPdfPage,
    speakSentenceAt,
    startSilentKeepAlive,
    stopAudio,
    triggerPageAnim,
  ]);

  // Immediately restart current sentence with newly selected voice
  function handleVoiceChange(nextVoice: string) {
    setVoice(nextVoice);
    voiceRef.current = nextVoice;
    useSpeechFallbackRef.current = false;
    setUsingFallbackVoice(false);
    setModelStatus('');

    if (isNarratingRef.current && !isPausedRef.current) {
      cancelCurrentUtterance();
      const resumeIdx = Math.max(0, activeIdxRef.current);
      speakSentenceAt(resumeIdx);
    }
  }

  // Immediately restart current sentence with newly selected speed
  function handleSpeedChange(nextSpeed: number) {
    setSpeed(nextSpeed);
    speedRef.current = nextSpeed;

    if (isNarratingRef.current && !isPausedRef.current) {
      cancelCurrentUtterance();
      const resumeIdx = Math.max(0, activeIdxRef.current);
      speakSentenceAt(resumeIdx);
    }
  }

  // Instantaneous, race-condition-free Play / Pause handler using synchronous refs
  const handlePlayPause = useCallback(() => {
    const currentlyActive = isNarratingRef.current && !isPausedRef.current;

    if (currentlyActive) {
      // Immediately pause and abort any in-flight /tts fetch or stale callback
      playSessionRef.current += 1;
      ttsAbortRef.current?.abort();
      ttsAbortRef.current = null;
      workerRef.current?.postMessage({ type: 'cancel' });

      isPausedRef.current = true;
      setIsPaused(true);

      if (audioElRef.current) {
        audioElRef.current.pause();
      }
      stopSilentKeepAlive();

      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.pause();
      }
      if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
        navigator.mediaSession.playbackState = 'paused';
      }
      return;
    }

    // Starting fresh or resuming from pause
    if (sentencesRef.current.length === 0) return;

    const wasStarted = isNarratingRef.current;
    isNarratingRef.current = true;
    isPausedRef.current = false;
    setIsNarrating(true);
    setIsPaused(false);
    startSilentKeepAlive();

    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
      navigator.mediaSession.playbackState = 'playing';
    }

    if (wasStarted && useSpeechFallbackRef.current && 'speechSynthesis' in window) {
      if (window.speechSynthesis.paused) {
        window.speechSynthesis.resume();
      } else {
        speakSentenceAt(Math.max(0, activeIdxRef.current));
      }
      return;
    }

    const audio = audioElRef.current;
    if (wasStarted && audio && audio.src && !audio.ended) {
      audio.play().catch(() => {
        speakSentenceAt(Math.max(0, activeIdxRef.current));
      });
      return;
    }

    speakSentenceAt(activeIdxRef.current >= 0 ? activeIdxRef.current : 0);
  }, [speakSentenceAt, startSilentKeepAlive, stopSilentKeepAlive]);

  // Tap or click any line on the PDF overlay canvas to highlight & start reading from that sentence
  function handlePdfOverlayClick(e: React.MouseEvent<HTMLCanvasElement>) {
    const canvas = pdfOverlayCanvasRef.current;
    if (!canvas || formatRef.current !== 'pdf') return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const clickX = (e.clientX - rect.left) * scaleX;
    const clickY = (e.clientY - rect.top) * scaleY;
    const pad = 8 * pdfDprRef.current;

    const list = pdfSentencesRef.current;
    const matchedIdx = list.findIndex((s) =>
      s.rects.some(
        (r) =>
          clickX >= r.x - pad &&
          clickX <= r.x + r.width + pad &&
          clickY >= r.y - pad &&
          clickY <= r.y + r.height + pad
      )
    );

    if (matchedIdx >= 0) {
      isNarratingRef.current = true;
      isPausedRef.current = false;
      setIsNarrating(true);
      setIsPaused(false);
      startSilentKeepAlive();
      if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
        navigator.mediaSession.playbackState = 'playing';
      }
      setActiveSentenceIdx(matchedIdx);
      activeIdxRef.current = matchedIdx;
      speakSentenceAt(matchedIdx);
    }
  }

  // Configure full Media Session API for lock-screen & Bluetooth earbud controls
  useEffect(() => {
    if (
      !book ||
      typeof navigator === 'undefined' ||
      !('mediaSession' in navigator)
    ) {
      return;
    }

    navigator.mediaSession.metadata = new MediaMetadata({
      title: book.title,
      artist: book.author,
      album: currentLabel
        ? `Rick's Library • ${currentLabel}`
        : "Rick's Library",
      artwork: book.cover_url
        ? [{ src: book.cover_url, sizes: '512x512', type: 'image/jpeg' }]
        : [],
    });

    navigator.mediaSession.setActionHandler('play', () => handlePlayPause());
    navigator.mediaSession.setActionHandler('pause', () => handlePlayPause());
    navigator.mediaSession.setActionHandler('stop', () => stopAudio());
    navigator.mediaSession.setActionHandler('previoustrack', () => {
      if (isNarratingRef.current) {
        speakSentenceAt(Math.max(0, activeIdxRef.current - 1));
      }
    });
    navigator.mediaSession.setActionHandler('nexttrack', () => {
      if (isNarratingRef.current) {
        speakSentenceAt(
          Math.min(sentencesRef.current.length - 1, activeIdxRef.current + 1)
        );
      }
    });
  }, [book, currentLabel, handlePlayPause, speakSentenceAt, stopAudio]);

  // Cleanup audio & worker on unmount
  useEffect(() => {
    return () => {
      stopAudio();
      workerRef.current?.terminate();
    };
  }, [stopAudio]);

  // Bookmark toggle (ribbon bookmark button)
  const isCurrentBookmarked = useMemo(
    () => bookmarks.some((b) => b.location === currentLocation),
    [bookmarks, currentLocation]
  );

  function handleToggleBookmark() {
    if (!bookId || !currentLocation) return;
    let next: SavedBookmark[];
    if (isCurrentBookmarked) {
      next = bookmarks.filter((b) => b.location !== currentLocation);
    } else {
      next = [
        {
          id: crypto.randomUUID(),
          label: currentLabel || 'Bookmark',
          location: currentLocation,
          createdAt: new Date().toLocaleDateString(),
        },
        ...bookmarks,
      ];
    }
    setBookmarks(next);
    localStorage.setItem(`reader_bookmarks_${bookId}`, JSON.stringify(next));
  }

  function handleRemoveBookmark(id: string) {
    if (!bookId) return;
    const next = bookmarks.filter((b) => b.id !== id);
    setBookmarks(next);
    localStorage.setItem(`reader_bookmarks_${bookId}`, JSON.stringify(next));
  }

  function handleJumpTo(target: string | number) {
    if (isNarratingRef.current) stopAudio();
    if (
      format === 'epub' &&
      epubRenditionRef.current &&
      typeof target === 'string'
    ) {
      triggerPageAnim('next');
      epubRenditionRef.current.display(target);
    } else if (format === 'pdf' && typeof target === 'number') {
      triggerPageAnim(target >= pdfPage ? 'next' : 'prev');
      renderPdfPage(target);
    }
    setDrawerOpen(false);
  }

  // Handle progress slider scrub commit
  function handleScrubCommit(value: number) {
    setScrubValue(null);
    if (isNarratingRef.current) stopAudio();
    if (format === 'pdf') {
      triggerPageAnim(value >= pdfPage ? 'next' : 'prev');
      renderPdfPage(value);
    } else if (format === 'epub' && epubBookRef.current && epubRenditionRef.current) {
      const pct = value / 100;
      const cfi = epubBookRef.current.locations?.cfiFromPercentage?.(pct);
      if (cfi) {
        triggerPageAnim(value >= epubProgressPct ? 'next' : 'prev');
        epubRenditionRef.current.display(cfi);
      }
    }
  }

  const sliderMax = format === 'pdf' ? Math.max(1, pdfTotalPages) : 100;
  const sliderMin = format === 'pdf' ? 1 : 0;
  const sliderCurrent =
    scrubValue !== null
      ? scrubValue
      : format === 'pdf'
      ? pdfPage
      : epubProgressPct;
  const sliderPct =
    sliderMax > sliderMin
      ? ((sliderCurrent - sliderMin) / (sliderMax - sliderMin)) * 100
      : 0;
  const sliderText =
    format === 'pdf'
      ? `${sliderCurrent} of ${pdfTotalPages}`
      : `${sliderCurrent}%`;

  const palette = THEME_STYLES[theme];

  if (loading) {
    return (
      <div className="heritage-paper flex h-[100dvh] flex-col items-center justify-center text-[#1E1B18]">
        <Loader2 className="h-8 w-8 animate-spin text-[#7C2D12]" />
        <p className="mt-3 font-display text-lg italic">
          Opening volume from Rick&apos;s Library...
        </p>
      </div>
    );
  }

  if (error || !book) {
    return (
      <div className="heritage-paper flex h-[100dvh] flex-col items-center justify-center p-6 text-center">
        <p className="font-serif text-base font-semibold text-[#7C2D12]">
          {error || 'Book could not be loaded.'}
        </p>
        <Link
          href="/"
          className="mt-4 inline-flex items-center gap-2 rounded-lg bg-[#7C2D12] px-4 py-2 text-sm font-medium text-[#F8F4EA]"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Rick&apos;s Library</span>
        </Link>
      </div>
    );
  }

  return (
    <div
      onContextMenu={(e) => e.preventDefault()}
      className={`relative flex h-[100dvh] flex-col overflow-hidden select-none transition-colors duration-200 ${palette.bg} ${palette.text}`}
    >
      {/* Real persistent DOM <audio> elements for rock-solid background & lock-screen playback */}
      <audio
        ref={audioElRef}
        id="narrator-audio"
        playsInline
        preload="auto"
        className="hidden"
      />
      <audio
        ref={silentAudioElRef}
        id="keepalive-audio"
        src={SILENT_WAV_DATA_URI}
        loop
        playsInline
        preload="auto"
        className="hidden"
      />
      {/* Subtle heritage arch line watermark behind reader */}
      <svg
        aria-hidden="true"
        viewBox="0 0 1200 600"
        preserveAspectRatio="xMidYMid slice"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.04]"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
      >
        <path d="M-10 600 V180 C-10 90, 120 70, 175 190 V600" />
        <path d="M1210 600 V180 C1210 90, 1080 70, 1025 190 V600" />
        <rect x="1080" y="120" width="90" height="440" />
        <line x1="1080" y1="200" x2="1170" y2="200" />
        <line x1="1080" y1="280" x2="1170" y2="280" />
        <line x1="1080" y1="360" x2="1170" y2="360" />
      </svg>

      {/* Top Reader Toolbar with Hanging Gold Ribbon Bookmark */}
      <header
        className={`relative z-20 flex shrink-0 items-center justify-between border-b px-3 py-2 sm:px-5 ${palette.surface} ${palette.border}`}
      >
        <div className="flex min-w-0 items-center gap-2">
          <Link
            href="/"
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium hover:bg-black/5"
          >
            <ArrowLeft className="h-4 w-4 text-[#7C2D12]" />
            <span className="hidden sm:inline">Library</span>
          </Link>
          <div className="min-w-0">
            <h1 className="truncate font-serif text-sm font-semibold uppercase tracking-[0.04em] sm:text-base">
              {book.title}
            </h1>
            <p className={`truncate text-[11px] ${palette.muted}`}>
              {currentLabel || book.author}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 pr-11 sm:gap-2 sm:pr-14">
          {/* Theme Switcher */}
          <div className="hidden items-center gap-0.5 rounded-lg border border-[#B45309]/25 bg-black/[0.03] p-0.5 sm:flex">
            {(['light', 'sepia', 'dark'] as ReaderTheme[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTheme(t)}
                className={`rounded-md px-2.5 py-1 text-[11px] capitalize transition-colors ${
                  theme === t ? palette.pillActive : 'hover:bg-black/5'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          {/* Font size / PDF zoom */}
          <div className="flex items-center gap-1 rounded-lg border border-[#B45309]/25 px-1.5 py-0.5">
            <button
              type="button"
              onClick={() => setFontSize((s) => Math.max(14, s - 2))}
              aria-label="Decrease font size"
              className="rounded p-1 hover:bg-black/5"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <span className="w-6 text-center text-[11px] font-medium">
              {fontSize}
            </span>
            <button
              type="button"
              onClick={() => setFontSize((s) => Math.min(26, s + 2))}
              aria-label="Increase font size"
              className="rounded p-1 hover:bg-black/5"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Bookmark Drawer Button with Red Count Badge */}
          <button
            type="button"
            onClick={() => {
              setDrawerTab('bookmarks');
              setDrawerOpen(true);
            }}
            aria-label="Open saved bookmarks"
            className="relative rounded-lg border border-[#B45309]/25 p-1.5 hover:bg-black/5"
          >
            <Bookmark className="h-4 w-4 text-[#7C2D12]" />
            {bookmarks.length > 0 && (
              <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#991B1B] px-1 text-[9px] font-bold text-white shadow-sm">
                {bookmarks.length}
              </span>
            )}
          </button>

          {/* Chapters Drawer Button */}
          <button
            type="button"
            onClick={() => {
              setDrawerTab('chapters');
              setDrawerOpen(true);
            }}
            aria-label="Open chapters"
            className="rounded-lg border border-[#B45309]/25 p-1.5 hover:bg-black/5"
          >
            <List className="h-4 w-4" />
          </button>
        </div>

        {/* Hanging Ribbon Bookmark Toggle (Top-Right Edge, fills antique gold #B45309 when saved) */}
        <button
          type="button"
          onClick={handleToggleBookmark}
          title={
            isCurrentBookmarked
              ? 'Remove bookmark from this page'
              : 'Bookmark this page'
          }
          aria-label={
            isCurrentBookmarked ? 'Remove page bookmark' : 'Bookmark this page'
          }
          className={`ribbon-clip absolute right-3 top-0 z-30 flex h-14 w-8 items-start justify-center pt-2 transition-all duration-200 sm:right-5 sm:h-16 sm:w-9 ${
            isCurrentBookmarked
              ? 'bg-[#B45309] text-[#FEF3C7] shadow-md'
              : 'border-x border-[#B45309]/35 bg-[#EFE4CC]/95 text-[#7C2D12]/60 hover:bg-[#B45309]/20'
          }`}
        >
          <Bookmark
            className={`h-3.5 w-3.5 ${
              isCurrentBookmarked ? 'fill-current' : ''
            }`}
          />
        </button>
      </header>

      {/* Main 3D Perspective Book Viewport (no inner scrollbar) */}
      <div
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="reader-stage relative z-10 flex min-h-0 flex-1 items-stretch overflow-hidden"
      >
        <button
          type="button"
          onClick={handlePrevPage}
          aria-label="Previous page"
          className="z-10 hidden w-12 shrink-0 items-center justify-center opacity-45 transition-opacity hover:opacity-100 sm:flex"
        >
          <ChevronLeft className="h-6 w-6 text-[#7C2D12]" />
        </button>

        <div
          ref={pdfWrapperRef}
          className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden p-2 sm:p-3"
        >
          <div
            ref={pageFrameRef}
            className={`reader-page-frame relative flex items-center justify-center overflow-hidden rounded-lg border shadow-[0_12px_32px_rgba(30,27,24,0.14)] ${
              palette.paper
            } ${palette.border} ${
              format === 'epub' ? 'h-full w-full max-w-3xl' : 'max-h-full max-w-full'
            }`}
          >
            {format === 'epub' ? (
              <div ref={epubContainerRef} className="h-full w-full" />
            ) : (
              <div className="relative inline-block">
                <canvas
                  ref={pdfCanvasRef}
                  className={`block ${
                    theme === 'dark'
                      ? 'invert hue-rotate-180'
                      : theme === 'sepia'
                      ? 'sepia-[.32] brightness-95'
                      : ''
                  }`}
                />
                {/* Interactive overlay canvas: antique-gold highlights + tap/click any sentence to read */}
                <canvas
                  ref={pdfOverlayCanvasRef}
                  onClick={handlePdfOverlayClick}
                  title="Tap or click any sentence to start reading from there"
                  className="absolute inset-0 cursor-pointer"
                />
              </div>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={handleNextPage}
          aria-label="Next page"
          className="z-10 hidden w-12 shrink-0 items-center justify-center opacity-45 transition-opacity hover:opacity-100 sm:flex"
        >
          <ChevronRight className="h-6 w-6 text-[#7C2D12]" />
        </button>
      </div>

      {/* Permanently Visible Bottom Scrubber & AI Narration Bar */}
      <footer
        className={`relative z-20 shrink-0 border-t px-3 pb-2.5 pt-2 sm:px-6 ${palette.surface} ${palette.border}`}
      >
        <div className="mx-auto flex max-w-4xl flex-col gap-2">
          {/* Thin Gold-Knob Reading Progress Scrubber */}
          <div className="flex flex-col gap-0.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className={palette.muted}>
                {book.author}
              </span>
              <span className="font-medium tracking-wide">{sliderText}</span>
            </div>
            <input
              type="range"
              min={sliderMin}
              max={sliderMax}
              value={sliderCurrent}
              aria-label="Reading progress scrubber"
              onChange={(e) => setScrubValue(Number(e.target.value))}
              onMouseUp={(e) =>
                handleScrubCommit(Number((e.target as HTMLInputElement).value))
              }
              onTouchEnd={(e) =>
                handleScrubCommit(Number((e.target as HTMLInputElement).value))
              }
              onKeyUp={(e) =>
                handleScrubCommit(Number((e.target as HTMLInputElement).value))
              }
              style={{
                background: `linear-gradient(to right, #B45309 ${sliderPct}%, rgba(180, 83, 9, 0.22) ${sliderPct}%)`,
              }}
              className="gold-scrubber"
            />
          </div>

          {/* Model Download Progress Bar (first load only) */}
          {modelProgress !== null && !modelReady && !usingFallbackVoice && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px]">
                <span className={palette.muted}>
                  {modelStatus || 'Caching Kokoro AI model...'}
                </span>
                <span>{modelProgress}%</span>
              </div>
              <div className="h-1 w-full overflow-hidden rounded-full bg-[#B45309]/15">
                <div
                  className="h-full bg-[#B45309] transition-all duration-200"
                  style={{ width: `${modelProgress}%` }}
                />
              </div>
            </div>
          )}

          {/* Always-Visible Transport, Voice & Speed Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() =>
                  speakSentenceAt(Math.max(0, activeSentenceIdx - 1))
                }
                disabled={!isNarrating}
                aria-label="Previous line"
                className="rounded-lg p-1.5 hover:bg-black/5 disabled:opacity-35"
              >
                <SkipBack className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={handlePlayPause}
                aria-label={isNarrating && !isPaused ? 'Pause' : 'Play page'}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[#7C2D12] text-[#F8F4EA] shadow-sm transition-colors hover:bg-[#66230E]"
              >
                {isNarrating && !isPaused ? (
                  <Pause className="h-4 w-4" />
                ) : (
                  <Play className="h-4 w-4 translate-x-[1px]" />
                )}
              </button>

              <button
                type="button"
                onClick={() =>
                  speakSentenceAt(
                    Math.min(sentences.length - 1, activeSentenceIdx + 1)
                  )
                }
                disabled={!isNarrating}
                aria-label="Next line"
                className="rounded-lg p-1.5 hover:bg-black/5 disabled:opacity-35"
              >
                <SkipForward className="h-4 w-4" />
              </button>

              {isNarrating && (
                <button
                  type="button"
                  onClick={stopAudio}
                  aria-label="Stop narration"
                  className="rounded-lg p-1.5 hover:bg-black/5"
                >
                  <Square className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Voice & Speed Selectors — permanently visible before and during playback */}
            <div className="flex items-center gap-1.5 sm:gap-2">
              <select
                value={voice}
                onChange={(e) => handleVoiceChange(e.target.value)}
                aria-label="Narrator voice"
                className="max-w-[140px] rounded-md border border-[#B45309]/30 bg-transparent px-2 py-1 text-[11px] font-medium focus:border-[#7C2D12] focus:outline-none sm:max-w-none sm:text-xs"
              >
                {KOKORO_VOICES.map((v) => (
                  <option key={v.id} value={v.id} className="text-[#1E1B18]">
                    {v.label}
                  </option>
                ))}
              </select>

              <select
                value={speed}
                onChange={(e) => handleSpeedChange(Number(e.target.value))}
                aria-label="Playback speed"
                className="rounded-md border border-[#B45309]/30 bg-transparent px-2 py-1 text-[11px] font-medium focus:border-[#7C2D12] focus:outline-none sm:text-xs"
              >
                {PLAYBACK_SPEEDS.map((s) => (
                  <option key={s} value={s} className="text-[#1E1B18]">
                    {s}x
                  </option>
                ))}
              </select>

              <Volume2 className="hidden h-4 w-4 text-[#B45309] sm:block" />
            </div>
          </div>

          {/* Active Spoken Sentence Subtitle Strip */}
          {activeSentenceIdx >= 0 && sentences[activeSentenceIdx] ? (
            <div
              className={`line-clamp-3 rounded-md px-3 py-1.5 text-center text-[11px] leading-relaxed sm:text-xs ${
                theme === 'dark'
                  ? 'bg-[#EAB308]/25 text-[#FEF3C7]'
                  : 'bg-[#EAB308]/22 text-[#1E1B18]'
              }`}
            >
              {sentences[activeSentenceIdx]}
            </div>
          ) : usingFallbackVoice && modelStatus ? (
            <p className={`text-center text-[10px] ${palette.muted}`}>
              {modelStatus}
            </p>
          ) : null}
        </div>
      </footer>

      {/* Slide-out Bookmarks & Chapters Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-[#1E1B18]/50 backdrop-blur-xs">
          <div
            className={`flex h-full w-full max-w-sm flex-col border-l shadow-2xl ${palette.surface} ${palette.border}`}
          >
            <div className="flex items-center justify-between border-b border-[#B45309]/20 px-5 py-4">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setDrawerTab('bookmarks')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    drawerTab === 'bookmarks'
                      ? 'bg-[#7C2D12] text-[#F8F4EA]'
                      : 'hover:bg-black/5'
                  }`}
                >
                  Bookmarks ({bookmarks.length})
                </button>
                <button
                  type="button"
                  onClick={() => setDrawerTab('chapters')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    drawerTab === 'chapters'
                      ? 'bg-[#7C2D12] text-[#F8F4EA]'
                      : 'hover:bg-black/5'
                  }`}
                >
                  Chapters ({chapters.length})
                </button>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close drawer"
                className="rounded-lg p-1.5 hover:bg-black/5"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4">
              {drawerTab === 'chapters' ? (
                chapters.length === 0 ? (
                  <p className={`py-8 text-center text-xs ${palette.muted}`}>
                    No chapters found in this edition.
                  </p>
                ) : (
                  <ul className="space-y-1">
                    {chapters.map((ch, i) => (
                      <li key={`${ch.target}-${i}`}>
                        <button
                          type="button"
                          onClick={() => handleJumpTo(ch.target)}
                          className="w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-black/5"
                        >
                          {ch.label}
                        </button>
                      </li>
                    ))}
                  </ul>
                )
              ) : bookmarks.length === 0 ? (
                <p className={`py-8 text-center text-xs ${palette.muted}`}>
                  No bookmarks saved yet. Tap the gold ribbon in the top-right
                  corner while reading.
                </p>
              ) : (
                <ul className="space-y-2">
                  {bookmarks.map((bm) => (
                    <li
                      key={bm.id}
                      className="flex items-center justify-between rounded-xl border border-[#B45309]/25 p-3"
                    >
                      <button
                        type="button"
                        onClick={() => handleJumpTo(bm.location)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <p className="truncate text-sm font-medium">
                          {bm.label}
                        </p>
                        <p className={`text-[11px] ${palette.muted}`}>
                          Saved {bm.createdAt}
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveBookmark(bm.id)}
                        aria-label="Remove bookmark"
                        className="ml-2 rounded-lg p-1.5 text-[#991B1B] hover:bg-red-500/10"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="border-t border-[#B45309]/20 p-4">
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  setWriteModalOpen(true);
                }}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[#B45309]/50 bg-[#1E1B18] px-4 py-2.5 font-serif text-xs font-medium tracking-wide text-[#E7BE73] shadow-sm ring-1 ring-inset ring-[#B45309]/30 transition-colors hover:bg-[#2A2520]"
              >
                <Feather className="h-3.5 w-3.5" />
                <span>Write to Me</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <WriteToMeModal
        open={writeModalOpen}
        onClose={() => setWriteModalOpen(false)}
      />
    </div>
  );
}

export default function ReadPage() {
  return (
    <Suspense
      fallback={
        <div className="heritage-paper flex h-[100dvh] items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-[#7C2D12]" />
        </div>
      }
    >
      <ReaderContent />
    </Suspense>
  );
}
