'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  BookOpen,
  Download,
  Loader2,
  Search,
  Share,
  Volume2,
  X,
} from 'lucide-react';
import {
  type Book,
  getSupabaseClient,
  isSupabaseConfigured,
} from '@/lib/supabase';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/**
 * Subtle 5% opacity architectural ink-sketch watermark inspired by
 * old North Kolkata heritage library arches, fluted columns, lanterns & shelves.
 */
function CalcuttaArchWatermark() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 1200 420"
      preserveAspectRatio="xMidYMid slice"
      className="pointer-events-none absolute inset-0 h-full w-full text-[#1E1B18] opacity-[0.055]"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.2"
    >
      {/* Left perspective arcade arches */}
      <path d="M-20 420 V110 C-20 35, 95 20, 140 120 V420" />
      <path d="M2 420 V120 C2 55, 82 42, 120 128 V420" strokeWidth="0.9" />
      <path d="M140 420 V135 C140 72, 235 60, 270 142 V420" />
      <path d="M156 420 V142 C156 90, 224 78, 254 148 V420" strokeWidth="0.9" />
      <path d="M270 420 V158 C270 110, 340 100, 368 164 V420" />

      {/* Left fluted columns & capitals */}
      <rect x="126" y="138" width="28" height="12" rx="1" />
      <line x1="132" y1="150" x2="132" y2="420" strokeWidth="0.7" />
      <line x1="140" y1="150" x2="140" y2="420" strokeWidth="0.7" />
      <line x1="148" y1="150" x2="148" y2="420" strokeWidth="0.7" />
      <rect x="258" y="156" width="24" height="10" rx="1" />
      <line x1="264" y1="166" x2="264" y2="420" strokeWidth="0.7" />
      <line x1="276" y1="166" x2="276" y2="420" strokeWidth="0.7" />

      {/* Left hanging lantern */}
      <line x1="72" y1="54" x2="72" y2="112" strokeWidth="0.9" />
      <path d="M62 122 L72 112 L82 122 L79 144 L65 144 Z" />
      <line x1="65" y1="132" x2="79" y2="132" strokeWidth="0.7" />

      {/* Left vintage arched window */}
      <path d="M24 340 V215 C24 180, 96 180, 96 215 V340 Z" strokeWidth="0.9" />
      <line x1="60" y1="186" x2="60" y2="340" strokeWidth="0.7" />
      <line x1="24" y1="245" x2="96" y2="245" strokeWidth="0.7" />
      <line x1="24" y1="292" x2="96" y2="292" strokeWidth="0.7" />

      {/* Right perspective arcade arches */}
      <path d="M1220 420 V110 C1220 35, 1105 20, 1060 120 V420" />
      <path d="M1198 420 V120 C1198 55, 1118 42, 1080 128 V420" strokeWidth="0.9" />
      <path d="M1060 420 V135 C1060 72, 965 60, 930 142 V420" />
      <path d="M1044 420 V142 C1044 90, 976 78, 946 148 V420" strokeWidth="0.9" />
      <path d="M930 420 V158 C930 110, 860 100, 832 164 V420" />

      {/* Right fluted columns & capitals */}
      <rect x="1046" y="138" width="28" height="12" rx="1" />
      <line x1="1052" y1="150" x2="1052" y2="420" strokeWidth="0.7" />
      <line x1="1060" y1="150" x2="1060" y2="420" strokeWidth="0.7" />
      <line x1="1068" y1="150" x2="1068" y2="420" strokeWidth="0.7" />
      <rect x="918" y="156" width="24" height="10" rx="1" />
      <line x1="924" y1="166" x2="924" y2="420" strokeWidth="0.7" />
      <line x1="936" y1="166" x2="936" y2="420" strokeWidth="0.7" />

      {/* Right hanging lantern */}
      <line x1="1128" y1="54" x2="1128" y2="112" strokeWidth="0.9" />
      <path d="M1118 122 L1128 112 L1138 122 L1135 144 L1121 144 Z" />
      <line x1="1121" y1="132" x2="1135" y2="132" strokeWidth="0.7" />

      {/* Right tall vintage bookshelf */}
      <rect x="1086" y="185" width="94" height="215" strokeWidth="1" />
      <line x1="1086" y1="228" x2="1180" y2="228" strokeWidth="0.8" />
      <line x1="1086" y1="270" x2="1180" y2="270" strokeWidth="0.8" />
      <line x1="1086" y1="312" x2="1180" y2="312" strokeWidth="0.8" />
      <line x1="1086" y1="354" x2="1180" y2="354" strokeWidth="0.8" />
      {/* Book spines */}
      <path d="M1094 228 V198 M1102 228 V194 M1110 228 V200 M1120 228 V195 M1130 228 V202 M1142 228 V196 M1154 228 V199 M1166 228 V194" strokeWidth="0.7" />
      <path d="M1096 270 V240 M1106 270 V236 M1118 270 V242 M1128 270 V238 M1140 270 V244 M1152 270 V237 M1164 270 V241 M1172 270 V238" strokeWidth="0.7" />
      <path d="M1095 312 V282 M1105 312 V279 M1116 312 V284 M1126 312 V280 M1138 312 V286 M1150 312 V281 M1162 312 V285 M1172 312 V280" strokeWidth="0.7" />
      <path d="M1096 354 V324 M1108 354 V321 M1119 354 V326 M1131 354 V322 M1144 354 V328 M1156 354 V323 M1168 354 V327" strokeWidth="0.7" />

      {/* Floor perspective lines */}
      <line x1="0" y1="402" x2="1200" y2="402" strokeWidth="0.8" />
      <line x1="140" y1="402" x2="40" y2="420" strokeWidth="0.6" />
      <line x1="1060" y1="402" x2="1160" y2="420" strokeWidth="0.6" />
    </svg>
  );
}

/**
 * Heritage circular brass-gold crest with serif monogram "R"
 */
function RicksCrest() {
  return (
    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-[#B45309]/60 bg-[#F8F4EA] shadow-sm ring-1 ring-[#B45309]/25">
      <span className="font-display text-2xl font-bold leading-none text-[#B45309]">
        R
      </span>
    </div>
  );
}

export default function HomePage() {
  const [books, setBooks] = useState<Book[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const [installPrompt, setInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isIos, setIsIos] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [showIosGuide, setShowIosGuide] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone ===
        true;
    setIsStandalone(standalone);

    const ua = window.navigator.userAgent;
    const iosDevice =
      /iPad|iPhone|iPod/.test(ua) &&
      !(window as Window & { MSStream?: unknown }).MSStream;
    setIsIos(iosDevice);

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setInstallPrompt(null);
      setIsStandalone(true);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  useEffect(() => {
    let mounted = true;

    async function loadBooks() {
      if (!isSupabaseConfigured) {
        if (mounted) {
          setError(
            'Library is not configured yet. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.'
          );
          setLoading(false);
        }
        return;
      }

      try {
        const supabase = getSupabaseClient();
        const { data, error: fetchError } = await supabase
          .from('books')
          .select('*')
          .order('created_at', { ascending: false });

        if (fetchError) throw fetchError;
        if (mounted) {
          setBooks((data as Book[]) || []);
        }
      } catch (err) {
        if (mounted) {
          setError(
            err instanceof Error ? err.message : 'Failed to load books.'
          );
        }
      } finally {
        if (mounted) setLoading(false);
      }
    }

    loadBooks();
    return () => {
      mounted = false;
    };
  }, []);

  const filteredBooks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return books;
    return books.filter(
      (b) =>
        b.title.toLowerCase().includes(q) ||
        b.author.toLowerCase().includes(q)
    );
  }, [books, searchQuery]);

  async function handleInstallClick() {
    if (installPrompt) {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setInstallPrompt(null);
      }
      return;
    }
    if (isIos) {
      setShowIosGuide(true);
    }
  }

  const showInstallButton = !isStandalone && (Boolean(installPrompt) || isIos);

  return (
    <div className="heritage-paper flex min-h-screen flex-col text-[#1E1B18]">
      {/* Heritage Header (No admin links) */}
      <header className="sticky top-0 z-30 border-b border-[#B45309]/20 bg-[#F8F4EA]/92 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <div className="flex items-center justify-between gap-3">
            <Link href="/" className="flex items-center gap-3">
              <RicksCrest />
              <div>
                <p className="font-serif text-lg font-semibold tracking-[0.14em] text-[#1E1B18] sm:text-xl">
                  RICK&apos;S LIBRARY
                </p>
                <p className="text-[11px] tracking-wide text-[#7C2D12]/80">
                  The Heritage Digital Collection &bull; Calcutta
                </p>
              </div>
            </Link>

            {showInstallButton && (
              <button
                type="button"
                onClick={handleInstallClick}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#B45309]/50 bg-[#EFE4CC] px-3.5 py-1.5 text-xs font-medium text-[#1E1B18] shadow-sm transition-colors hover:bg-[#E7D7B7] sm:hidden"
              >
                <Download className="h-3.5 w-3.5 text-[#7C2D12]" />
                <span>Install App</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-3">
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7C2D12]/60" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search title or author..."
                aria-label="Search books by title or author"
                className="w-full rounded-full border border-[#B45309]/30 bg-[#FFFDF8] py-2 pl-10 pr-4 text-sm text-[#1E1B18] placeholder:text-[#1E1B18]/40 focus:border-[#7C2D12] focus:outline-none focus:ring-2 focus:ring-[#B45309]/20"
              />
            </div>

            {showInstallButton && (
              <button
                type="button"
                onClick={handleInstallClick}
                className="hidden shrink-0 items-center gap-1.5 rounded-full border border-[#B45309]/50 bg-[#EFE4CC] px-4 py-2 text-xs font-medium text-[#1E1B18] shadow-sm transition-colors hover:bg-[#E7D7B7] sm:inline-flex"
              >
                <Download className="h-3.5 w-3.5 text-[#7C2D12]" />
                <span>Install App</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Royal Vintage Calcutta Hero Section with Subtle Ink-Sketch Watermark */}
      <section className="relative overflow-hidden border-b border-[#B45309]/15 px-4 py-14 sm:py-20">
        <CalcuttaArchWatermark />

        <div className="relative mx-auto max-w-3xl text-center">
          <p className="font-display text-sm italic tracking-[0.16em] text-[#7C2D12] sm:text-base">
            Est. 2026 &bull; Curated Heritage Reading
          </p>
          <h1 className="mt-3 font-serif text-5xl font-bold tracking-tight text-[#1E1B18] sm:text-6xl">
            Rick&apos;s Library
          </h1>
          <p className="mx-auto mt-4 max-w-xl font-display text-lg leading-relaxed text-[#1E1B18]/80 sm:text-xl">
            Timeless stories and audiobooks from the city of literature, brought
            to life with AI voice narration.
          </p>

          {/* Delicate Brass-Gold Ornamental Divider */}
          <div className="mx-auto mt-7 flex max-w-[220px] items-center justify-center gap-3 text-[#B45309]">
            <span className="h-px flex-1 bg-gradient-to-r from-transparent to-[#B45309]/60" />
            <span className="text-sm leading-none">&#10086;</span>
            <span className="h-px flex-1 bg-gradient-to-l from-transparent to-[#B45309]/60" />
          </div>
        </div>
      </section>

      {/* Bookshelf Collection Grid */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-12 sm:px-6 lg:px-8">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-24 text-[#1E1B18]/70">
            <Loader2 className="h-8 w-8 animate-spin text-[#7C2D12]" />
            <p className="mt-3 font-display text-base italic">
              Opening the heritage catalog...
            </p>
          </div>
        ) : error ? (
          <div className="mx-auto max-w-lg rounded-2xl border border-[#7C2D12]/30 bg-[#FFF5F0] p-6 text-center text-sm text-[#7C2D12]">
            <p className="font-serif font-semibold">Unable to load books</p>
            <p className="mt-1">{error}</p>
          </div>
        ) : filteredBooks.length === 0 ? (
          <div className="mx-auto max-w-md rounded-2xl border border-[#B45309]/25 bg-[#FFFDF8] p-10 text-center shadow-sm">
            <BookOpen className="mx-auto h-10 w-10 text-[#B45309]/60" />
            <h2 className="mt-4 font-serif text-xl font-semibold text-[#1E1B18]">
              {searchQuery ? 'No matching volumes found' : 'Shelves are being prepared'}
            </h2>
            <p className="mt-2 text-sm text-[#1E1B18]/65">
              {searchQuery
                ? 'Try a different title or author keyword.'
                : 'Return shortly for new additions to the collection.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filteredBooks.map((book) => (
              <article
                key={book.id}
                className="group flex flex-col items-center rounded-xl border border-[#B45309]/20 bg-[#FFFDF8] p-5 text-center shadow-[0_8px_24px_rgba(30,27,24,0.06)] transition-all duration-300 hover:-translate-y-1.5 hover:border-[#B45309]/45 hover:shadow-[0_16px_34px_rgba(30,27,24,0.12)]"
              >
                {/* Hardcover Edition Frame */}
                <div className="relative aspect-[2/3] w-full overflow-hidden rounded-md bg-[#EDE5D4] shadow-[4px_8px_20px_rgba(30,27,24,0.18)] ring-1 ring-[#1E1B18]/10">
                  <img
                    src={book.cover_url}
                    alt={`Cover of ${book.title}`}
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                  />
                  {/* Subtle book spine crease */}
                  <div className="pointer-events-none absolute inset-y-0 left-0 w-3 bg-gradient-to-r from-black/25 via-black/5 to-transparent" />
                </div>

                <div className="mt-5 flex flex-1 flex-col items-center justify-between w-full">
                  <div>
                    <h2 className="line-clamp-2 font-serif text-lg font-semibold uppercase tracking-[0.04em] text-[#1E1B18]">
                      {book.title}
                    </h2>
                    <p className="mt-1 line-clamp-1 font-display text-base italic text-[#1E1B18]/70">
                      {book.author}
                    </p>

                    <div className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[#EFE4CC]/85 px-3 py-1 text-[11px] font-medium text-[#7C2D12]">
                      <Volume2 className="h-3 w-3 text-[#B45309]" />
                      <span>Kokoro AI Audio Available</span>
                    </div>
                  </div>

                  <Link
                    href={`/read?id=${encodeURIComponent(book.id)}`}
                    className="mt-5 inline-flex w-full items-center justify-center rounded-lg bg-[#7C2D12] px-4 py-2.5 text-sm font-medium tracking-wide text-[#F8F4EA] shadow-sm transition-colors hover:bg-[#66230E] focus:outline-none focus:ring-2 focus:ring-[#B45309] focus:ring-offset-2 focus:ring-offset-[#FFFDF8]"
                  >
                    Read &amp; Listen
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </main>

      <footer className="border-t border-[#B45309]/20 bg-[#F3ECE0]/70 py-6 text-center text-xs tracking-wide text-[#1E1B18]/65">
        <span className="font-serif font-semibold text-[#1E1B18]">
          Rick&apos;s Library
        </span>{' '}
        &mdash; The Heritage Digital Collection &bull; Calcutta
      </footer>

      {showIosGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E1B18]/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-install-title"
        >
          <div className="w-full max-w-sm rounded-2xl border border-[#B45309]/30 bg-[#F8F4EA] p-6 shadow-2xl">
            <div className="flex items-start justify-between">
              <h3
                id="ios-install-title"
                className="font-serif text-lg font-semibold text-[#1E1B18]"
              >
                Install Rick&apos;s Library
              </h3>
              <button
                type="button"
                onClick={() => setShowIosGuide(false)}
                aria-label="Close install instructions"
                className="rounded-lg p-1 text-[#1E1B18]/50 hover:bg-[#1E1B18]/5 hover:text-[#1E1B18]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <ol className="mt-4 space-y-3 text-sm text-[#1E1B18]/80">
              <li className="flex items-center gap-2">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#7C2D12] text-xs font-semibold text-[#F8F4EA]">
                  1
                </span>
                <span>
                  Tap the <Share className="inline h-4 w-4 text-[#7C2D12]" />{' '}
                  <strong>Share</strong> button in Safari&apos;s toolbar.
                </span>
              </li>
              <li className="flex items-center gap-2">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#7C2D12] text-xs font-semibold text-[#F8F4EA]">
                  2
                </span>
                <span>
                  Scroll down and tap <strong>Add to Home Screen</strong>.
                </span>
              </li>
              <li className="flex items-center gap-2">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#7C2D12] text-xs font-semibold text-[#F8F4EA]">
                  3
                </span>
                <span>
                  Tap <strong>Add</strong> in the top-right corner.
                </span>
              </li>
            </ol>
          </div>
        </div>
      )}
    </div>
  );
}
