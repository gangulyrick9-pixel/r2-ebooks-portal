'use client';

import {
  Suspense,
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
  BookmarkCheck,
  ChevronLeft,
  ChevronRight,
  Headphones,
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
  X,
} from 'lucide-react';
import {
  type Book,
  getSupabaseClient,
  isSupabaseConfigured,
} from '@/lib/supabase';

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

const KOKORO_VOICES = [
  { id: 'af_heart', label: 'Heart (US Female)' },
  { id: 'af_bella', label: 'Bella (US Female)' },
  { id: 'af_nicole', label: 'Nicole (US Female)' },
  { id: 'af_sarah', label: 'Sarah (US Female)' },
  { id: 'am_adam', label: 'Adam (US Male)' },
  { id: 'am_michael', label: 'Michael (US Male)' },
  { id: 'bf_emma', label: 'Emma (UK Female)' },
  { id: 'bm_george', label: 'George (UK Male)' },
];

const PLAYBACK_SPEEDS = [0.8, 0.9, 1.0, 1.1, 1.25, 1.5];

const THEME_STYLES: Record<
  ReaderTheme,
  { bg: string; surface: string; text: string; border: string; muted: string }
> = {
  light: {
    bg: 'bg-[#faf8f5]',
    surface: 'bg-white',
    text: 'text-slate-900',
    border: 'border-stone-200',
    muted: 'text-slate-500',
  },
  sepia: {
    bg: 'bg-[#f4ecd8]',
    surface: 'bg-[#fbf5e6]',
    text: 'text-[#433422]',
    border: 'border-[#dfd2b5]',
    muted: 'text-[#7c6951]',
  },
  dark: {
    bg: 'bg-[#111318]',
    surface: 'bg-[#1a1d24]',
    text: 'text-slate-100',
    border: 'border-slate-800',
    muted: 'text-slate-400',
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
  const [drawerTab, setDrawerTab] = useState<'chapters' | 'bookmarks'>('chapters');

  // Navigation & position
  const [chapters, setChapters] = useState<ChapterItem[]>([]);
  const [bookmarks, setBookmarks] = useState<SavedBookmark[]>([]);
  const [currentLabel, setCurrentLabel] = useState('');
  const [currentLocation, setCurrentLocation] = useState<string | number>('');
  const [pdfPage, setPdfPage] = useState(1);
  const [pdfTotalPages, setPdfTotalPages] = useState(0);

  // Sentences & AI Narration (Kokoro Web Worker)
  const [sentences, setSentences] = useState<string[]>([]);
  const [activeSentenceIdx, setActiveSentenceIdx] = useState<number>(-1);
  const [isNarrating, setIsNarrating] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [voice, setVoice] = useState('af_heart');
  const [speed, setSpeed] = useState(1.0);
  const [modelProgress, setModelProgress] = useState<number | null>(null);
  const [modelStatus, setModelStatus] = useState('');
  const [modelReady, setModelReady] = useState(false);
  const [audioPanelOpen, setAudioPanelOpen] = useState(false);

  // Refs for EPUB / PDF / Audio
  const epubContainerRef = useRef<HTMLDivElement | null>(null);
  const epubRenditionRef = useRef<any>(null);
  const epubBookRef = useRef<any>(null);
  const pdfCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pdfDocRef = useRef<any>(null);
  const workerRef = useRef<Worker | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const activeSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const requestCounterRef = useRef(0);
  const isNarratingRef = useRef(false);
  const sentencesRef = useRef<string[]>([]);
  const activeIdxRef = useRef(-1);
  const voiceRef = useRef(voice);
  const speedRef = useRef(speed);

  useEffect(() => {
    isNarratingRef.current = isNarrating;
  }, [isNarrating]);

  useEffect(() => {
    sentencesRef.current = sentences;
  }, [sentences]);

  useEffect(() => {
    activeIdxRef.current = activeSentenceIdx;
  }, [activeSentenceIdx]);

  useEffect(() => {
    voiceRef.current = voice;
  }, [voice]);

  useEffect(() => {
    speedRef.current = speed;
  }, [speed]);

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

  // Persist position helper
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
            mark.style.backgroundColor = '#fde68a';
            mark.style.color = '#0f172a';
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

  // Render PDF page onto canvas + extract sentences
  const renderPdfPage = useCallback(
    async (pageNum: number) => {
      const pdfDoc = pdfDocRef.current;
      const canvas = pdfCanvasRef.current;
      if (!pdfDoc || !canvas) return;

      const clamped = Math.max(1, Math.min(pageNum, pdfDoc.numPages));
      setPdfPage(clamped);

      const page = await pdfDoc.getPage(clamped);
      const baseScale = (fontSize / 18) * 1.35;
      const viewport = page.getViewport({ scale: baseScale });

      const context = canvas.getContext('2d');
      if (!context) return;

      canvas.height = viewport.height;
      canvas.width = viewport.width;

      await page.render({ canvasContext: context, viewport }).promise;

      const textContent = await page.getTextContent();
      const pageText = (textContent.items as Array<{ str?: string }>)
        .map((item) => item.str || '')
        .join(' ');
      setSentences(splitIntoSentences(pageText));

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
        const { data, error: fetchError } = await supabase
          .from('books')
          .select('*')
          .eq('id', bookId)
          .single();

        if (fetchError || !data) {
          throw new Error(fetchError?.message || 'Book not found.');
        }

        if (cancelled) return;
        const loadedBook = data as Book;
        setBook(loadedBook);

        const response = await fetch(loadedBook.book_url);
        if (!response.ok) {
          throw new Error(`Failed to stream book from R2 (${response.status})`);
        }
        const arrayBuffer = await response.arrayBuffer();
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

          const pdfDoc = await pdfjsLib.getDocument({ data: arrayBuffer })
            .promise;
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
          const epubBook = ePub(arrayBuffer);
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
                background: '#ffffff',
                color: '#0f172a',
                'line-height': '1.7',
              },
            });
            rendition.themes.register('sepia', {
              body: {
                background: '#fbf5e6',
                color: '#433422',
                'line-height': '1.7',
              },
            });
            rendition.themes.register('dark', {
              body: {
                background: '#1a1d24',
                color: '#e2e8f0',
                'line-height': '1.7',
              },
            });
            rendition.themes.select(theme);
            rendition.themes.fontSize(`${fontSize}px`);

            rendition.on('relocated', (location: { start?: { cfi?: string; displayed?: { page?: number; total?: number } } }) => {
              const cfi = location?.start?.cfi;
              const page = location?.start?.displayed?.page;
              const total = location?.start?.displayed?.total;
              if (cfi) {
                const label =
                  page && total ? `Page ${page} of ${total}` : 'Reading';
                savePosition(cfi, label);
              }
              extractEpubSentences();
            });

            const nav = await epubBook.loaded.navigation;
            if (nav?.toc) {
              setChapters(
                nav.toc.map((item: { label: string; href: string }) => ({
                  label: item.label.trim(),
                  target: item.href,
                }))
              );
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

  // Navigation handlers
  const handlePrevPage = useCallback(() => {
    if (format === 'epub' && epubRenditionRef.current) {
      epubRenditionRef.current.prev();
    } else if (format === 'pdf' && pdfPage > 1) {
      renderPdfPage(pdfPage - 1);
    }
  }, [format, pdfPage, renderPdfPage]);

  const handleNextPage = useCallback(() => {
    if (format === 'epub' && epubRenditionRef.current) {
      epubRenditionRef.current.next();
    } else if (format === 'pdf' && pdfPage < pdfTotalPages) {
      renderPdfPage(pdfPage + 1);
    }
  }, [format, pdfPage, pdfTotalPages, renderPdfPage]);

  // Stop audio playback cleanly
  const stopAudio = useCallback(() => {
    isNarratingRef.current = false;
    setIsNarrating(false);
    setIsPaused(false);
    setActiveSentenceIdx(-1);
    requestCounterRef.current += 1;
    if (activeSourceRef.current) {
      try {
        activeSourceRef.current.onended = null;
        activeSourceRef.current.stop();
      } catch {
        // Ignore already stopped source
      }
      activeSourceRef.current = null;
    }
    if ('mediaSession' in navigator) {
      navigator.mediaSession.playbackState = 'none';
    }
  }, []);

  // Request a specific sentence from the Kokoro Web Worker
  const speakSentenceAt = useCallback((idx: number) => {
    const list = sentencesRef.current;
    if (idx < 0 || idx >= list.length) {
      stopAudio();
      return;
    }

    if (!workerRef.current) {
      const worker = new Worker(
        new URL('../../workers/kokoro.worker.ts', import.meta.url),
        { type: 'module' }
      );
      workerRef.current = worker;

      worker.onmessage = async (event: MessageEvent) => {
        const msg = event.data as
          | { type: 'progress'; progress: number; status: string; file: string }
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
          setModelStatus(msg.file ? `Caching ${msg.file}...` : msg.status);
        } else if (msg.type === 'ready') {
          setModelReady(true);
          setModelProgress(null);
          setModelStatus('');
        } else if (msg.type === 'error') {
          setModelStatus(msg.error);
          stopAudio();
        } else if (msg.type === 'audio') {
          if (
            msg.id !== requestCounterRef.current ||
            !isNarratingRef.current
          ) {
            return;
          }

          if (!audioCtxRef.current) {
            audioCtxRef.current = new AudioContext();
          }
          const ctx = audioCtxRef.current;
          if (ctx.state === 'suspended') {
            await ctx.resume();
          }

          const buffer = ctx.createBuffer(1, msg.samples.length, msg.sampleRate);
          buffer.copyToChannel(new Float32Array(msg.samples), 0);

          const source = ctx.createBufferSource();
          source.buffer = buffer;
          source.connect(ctx.destination);
          activeSourceRef.current = source;

          source.onended = () => {
            if (!isNarratingRef.current) return;
            const nextIdx = activeIdxRef.current + 1;
            if (nextIdx < sentencesRef.current.length) {
              speakSentenceAt(nextIdx);
            } else {
              stopAudio();
            }
          };

          source.start();
        }
      };
    }

    setActiveSentenceIdx(idx);
    activeIdxRef.current = idx;
    const reqId = ++requestCounterRef.current;
    workerRef.current.postMessage({
      type: 'speak',
      id: reqId,
      text: list[idx],
      voice: voiceRef.current,
      speed: speedRef.current,
    });
  }, [stopAudio]);

  const handlePlayPause = useCallback(async () => {
    setAudioPanelOpen(true);
    if (!isNarrating) {
      if (sentencesRef.current.length === 0) return;
      isNarratingRef.current = true;
      setIsNarrating(true);
      setIsPaused(false);
      if ('mediaSession' in navigator) {
        navigator.mediaSession.playbackState = 'playing';
      }
      speakSentenceAt(activeIdxRef.current >= 0 ? activeIdxRef.current : 0);
      return;
    }

    if (audioCtxRef.current) {
      if (isPaused) {
        await audioCtxRef.current.resume();
        setIsPaused(false);
        if ('mediaSession' in navigator) {
          navigator.mediaSession.playbackState = 'playing';
        }
      } else {
        await audioCtxRef.current.suspend();
        setIsPaused(true);
        if ('mediaSession' in navigator) {
          navigator.mediaSession.playbackState = 'paused';
        }
      }
    }
  }, [isNarrating, isPaused, speakSentenceAt]);

  // Configure Media Session API for lock-screen controls
  useEffect(() => {
    if (!book || typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
      return;
    }

    navigator.mediaSession.metadata = new MediaMetadata({
      title: book.title,
      artist: book.author,
      album: 'Meridian Library',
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
  }, [book, handlePlayPause, speakSentenceAt, stopAudio]);

  // Cleanup audio & worker on unmount
  useEffect(() => {
    return () => {
      stopAudio();
      workerRef.current?.terminate();
      audioCtxRef.current?.close().catch(() => undefined);
    };
  }, [stopAudio]);

  // Bookmark handlers
  const isCurrentBookmarked = useMemo(
    () => bookmarks.some((b) => b.location === currentLocation),
    [bookmarks, currentLocation]
  );

  function handleAddBookmark() {
    if (!bookId || !currentLocation) return;
    if (isCurrentBookmarked) return;

    const next: SavedBookmark[] = [
      {
        id: crypto.randomUUID(),
        label: currentLabel || `Bookmark`,
        location: currentLocation,
        createdAt: new Date().toLocaleDateString(),
      },
      ...bookmarks,
    ];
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
    if (format === 'epub' && epubRenditionRef.current && typeof target === 'string') {
      epubRenditionRef.current.display(target);
    } else if (format === 'pdf' && typeof target === 'number') {
      renderPdfPage(target);
    }
    setDrawerOpen(false);
  }

  const palette = THEME_STYLES[theme];

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#faf8f5] text-slate-700">
        <Loader2 className="h-8 w-8 animate-spin" />
        <p className="mt-3 text-sm font-medium">Streaming book from R2...</p>
      </div>
    );
  }

  if (error || !book) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#faf8f5] p-6 text-center">
        <p className="text-base font-semibold text-red-700">
          {error || 'Book could not be loaded.'}
        </p>
        <Link
          href="/"
          className="mt-4 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Library</span>
        </Link>
      </div>
    );
  }

  return (
    <div
      onContextMenu={(e) => e.preventDefault()}
      className={`flex h-screen flex-col select-none transition-colors duration-200 ${palette.bg} ${palette.text}`}
    >
      {/* Top Reader Toolbar */}
      <header
        className={`flex items-center justify-between border-b px-3 py-2.5 sm:px-5 ${palette.surface} ${palette.border}`}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <Link
            href="/"
            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium hover:bg-black/5"
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="hidden sm:inline">Library</span>
          </Link>
          <div className="min-w-0">
            <h1 className="truncate font-serif text-sm font-semibold sm:text-base">
              {book.title}
            </h1>
            <p className={`truncate text-[11px] ${palette.muted}`}>
              {currentLabel || book.author}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* Theme switcher */}
          <div className="hidden items-center gap-1 rounded-lg border border-black/10 p-0.5 sm:flex">
            {(['light', 'sepia', 'dark'] as ReaderTheme[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTheme(t)}
                className={`rounded-md px-2 py-1 text-[11px] font-medium capitalize ${
                  theme === t
                    ? 'bg-slate-900 text-white'
                    : 'hover:bg-black/5'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          {/* Font size */}
          <div className="flex items-center gap-1 rounded-lg border border-black/10 px-1.5 py-0.5">
            <button
              type="button"
              onClick={() => setFontSize((s) => Math.max(14, s - 2))}
              aria-label="Decrease font size"
              className="rounded p-1 hover:bg-black/5"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <span className="w-7 text-center text-[11px] font-medium">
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

          {/* Bookmark Page */}
          <button
            type="button"
            onClick={handleAddBookmark}
            aria-label="Bookmark current page"
            className="inline-flex items-center gap-1 rounded-lg border border-black/10 px-2.5 py-1.5 text-xs font-medium hover:bg-black/5"
          >
            {isCurrentBookmarked ? (
              <BookmarkCheck className="h-4 w-4 text-amber-500" />
            ) : (
              <Bookmark className="h-4 w-4" />
            )}
            <span className="hidden md:inline">Bookmark</span>
          </button>

          {/* AI Narration Toggle */}
          <button
            type="button"
            onClick={() => setAudioPanelOpen((o) => !o)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
              isNarrating || audioPanelOpen
                ? 'bg-amber-400 text-slate-950'
                : 'bg-slate-900 text-white'
            }`}
          >
            <Headphones className="h-4 w-4" />
            <span className="hidden sm:inline">AI Listen</span>
          </button>

          {/* Chapters & Bookmarks Drawer */}
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open chapters and bookmarks"
            className="rounded-lg border border-black/10 p-1.5 hover:bg-black/5"
          >
            <List className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Main Reader Viewport */}
      <div className="relative flex flex-1 overflow-hidden">
        <button
          type="button"
          onClick={handlePrevPage}
          aria-label="Previous page"
          className="z-10 flex w-10 shrink-0 items-center justify-center opacity-50 transition-opacity hover:opacity-100 sm:w-14"
        >
          <ChevronLeft className="h-6 w-6" />
        </button>

        <div className="relative flex flex-1 items-center justify-center overflow-auto py-4">
          {format === 'epub' ? (
            <div
              ref={epubContainerRef}
              className={`h-full w-full max-w-3xl overflow-hidden rounded-xl border shadow-sm ${palette.surface} ${palette.border}`}
            />
          ) : (
            <div className="flex max-h-full max-w-full items-start justify-center overflow-auto p-2">
              <canvas
                ref={pdfCanvasRef}
                className={`rounded-lg shadow-md ${
                  theme === 'dark'
                    ? 'invert hue-rotate-180'
                    : theme === 'sepia'
                    ? 'sepia-[.35] brightness-95'
                    : ''
                }`}
              />
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={handleNextPage}
          aria-label="Next page"
          className="z-10 flex w-10 shrink-0 items-center justify-center opacity-50 transition-opacity hover:opacity-100 sm:w-14"
        >
          <ChevronRight className="h-6 w-6" />
        </button>
      </div>

      {/* Kokoro AI Audiobook Narration Bar */}
      {audioPanelOpen && (
        <div
          className={`border-t px-4 py-3 ${palette.surface} ${palette.border}`}
        >
          <div className="mx-auto flex max-w-5xl flex-col gap-3">
            {/* Model Download Progress Bar */}
            {modelProgress !== null && !modelReady && (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span>{modelStatus || 'Loading Kokoro AI voice model...'}</span>
                  <span>{modelProgress}%</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/10">
                  <div
                    className="h-full bg-amber-500 transition-all duration-200"
                    style={{ width: `${modelProgress}%` }}
                  />
                </div>
              </div>
            )}

            {/* Active Sentence Highlight Strip */}
            {activeSentenceIdx >= 0 && sentences[activeSentenceIdx] && (
              <div className="rounded-lg bg-amber-100/90 px-3 py-2 text-xs leading-relaxed text-slate-900">
                <span className="mr-2 font-semibold uppercase tracking-wider text-amber-800">
                  Speaking:
                </span>
                {sentences[activeSentenceIdx]}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    speakSentenceAt(Math.max(0, activeSentenceIdx - 1))
                  }
                  disabled={!isNarrating}
                  aria-label="Previous sentence"
                  className="rounded-lg border border-black/10 p-2 hover:bg-black/5 disabled:opacity-40"
                >
                  <SkipBack className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={handlePlayPause}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
                >
                  {isNarrating && !isPaused ? (
                    <>
                      <Pause className="h-4 w-4 text-amber-300" />
                      <span>Pause</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-4 w-4 text-amber-300" />
                      <span>{isPaused ? 'Resume' : 'Play Page'}</span>
                    </>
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
                  aria-label="Next sentence"
                  className="rounded-lg border border-black/10 p-2 hover:bg-black/5 disabled:opacity-40"
                >
                  <SkipForward className="h-4 w-4" />
                </button>

                {isNarrating && (
                  <button
                    type="button"
                    onClick={stopAudio}
                    aria-label="Stop narration"
                    className="rounded-lg border border-black/10 p-2 hover:bg-black/5"
                  >
                    <Square className="h-4 w-4" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={voice}
                  onChange={(e) => setVoice(e.target.value)}
                  aria-label="Narrator voice"
                  className="rounded-lg border border-black/15 bg-transparent px-2.5 py-1.5 text-xs"
                >
                  {KOKORO_VOICES.map((v) => (
                    <option key={v.id} value={v.id} className="text-slate-900">
                      {v.label}
                    </option>
                  ))}
                </select>

                <select
                  value={speed}
                  onChange={(e) => setSpeed(Number(e.target.value))}
                  aria-label="Playback speed"
                  className="rounded-lg border border-black/15 bg-transparent px-2.5 py-1.5 text-xs"
                >
                  {PLAYBACK_SPEEDS.map((s) => (
                    <option key={s} value={s} className="text-slate-900">
                      {s}x
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Slide-out Bookmarks & Chapters Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-xs">
          <div
            className={`flex h-full w-full max-w-sm flex-col border-l shadow-2xl ${palette.surface} ${palette.border}`}
          >
            <div className="flex items-center justify-between border-b border-black/10 px-5 py-4">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setDrawerTab('chapters')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    drawerTab === 'chapters'
                      ? 'bg-slate-900 text-white'
                      : 'hover:bg-black/5'
                  }`}
                >
                  Chapters ({chapters.length})
                </button>
                <button
                  type="button"
                  onClick={() => setDrawerTab('bookmarks')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    drawerTab === 'bookmarks'
                      ? 'bg-slate-900 text-white'
                      : 'hover:bg-black/5'
                  }`}
                >
                  Bookmarks ({bookmarks.length})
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
                  No bookmarks saved yet. Tap Bookmark while reading.
                </p>
              ) : (
                <ul className="space-y-2">
                  {bookmarks.map((bm) => (
                    <li
                      key={bm.id}
                      className="flex items-center justify-between rounded-xl border border-black/10 p-3"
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
                        className="ml-2 rounded-lg p-1.5 text-red-500 hover:bg-red-500/10"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ReadPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#faf8f5]">
          <Loader2 className="h-8 w-8 animate-spin text-slate-700" />
        </div>
      }
    >
      <ReaderContent />
    </Suspense>
  );
}
