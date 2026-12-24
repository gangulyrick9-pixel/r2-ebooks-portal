'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  BookOpen,
  Download,
  Feather,
  Loader2,
  Search,
  Share,
  Volume2,
  X,
} from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import {
  ReaderWelcomeGate,
  WriteToMeModal,
} from '@/components/ReaderModals';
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
 * Minimalist, low-opacity (8%) brushed antique-gold (#B45309) border art:
 * - Top horizon: faint Howrah Bridge cantilever steel lattice silhouette
 * - Outer left/right margins only: vertical heritage mansion facades with
 *   wooden louvered khorkhori shutters and a vintage streetlamp
 * - Center behind book cards: completely open, empty parchment (#F8F4EA)
 */
function RoyalKolkataBorderArt() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden text-[#B45309] opacity-[0.085]"
    >
      {/* Top Horizon: Howrah Bridge Cantilever Steel Lattice */}
      <svg
        viewBox="0 0 1440 120"
        preserveAspectRatio="xMidYMin slice"
        className="absolute inset-x-0 top-0 h-28 w-full"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.15"
      >
        {/* Main horizontal river deck & truss line */}
        <line x1="0" y1="92" x2="1440" y2="92" strokeWidth="1.5" />
        <line x1="0" y1="98" x2="1440" y2="98" strokeWidth="0.9" />

        {/* Left Main Cantilever Tower */}
        <path d="M350 92 L364 18 L390 18 L404 92" strokeWidth="1.4" />
        <line x1="358" y1="54" x2="396" y2="54" />
        <line x1="361" y1="36" x2="393" y2="36" />
        <line x1="354" y1="74" x2="400" y2="74" />
        {/* Tower cross bracing */}
        <path d="M364 18 L393 36 M390 18 L361 36 M361 36 L396 54 M393 36 L358 54 M358 54 L400 74 M396 54 L354 74" strokeWidth="0.8" />

        {/* Right Main Cantilever Tower */}
        <path d="M1036 92 L1050 18 L1076 18 L1090 92" strokeWidth="1.4" />
        <line x1="1044" y1="54" x2="1082" y2="54" />
        <line x1="1047" y1="36" x2="1079" y2="36" />
        <line x1="1040" y1="74" x2="1086" y2="74" />
        {/* Tower cross bracing */}
        <path d="M1050 18 L1079 36 M1076 18 L1047 36 M1047 36 L1082 54 M1079 36 L1044 54 M1044 54 L1086 74 M1082 54 L1040 74" strokeWidth="0.8" />

        {/* Outer anchor arm upper chords */}
        <path d="M120 92 L364 18" strokeWidth="1.25" />
        <path d="M1320 92 L1076 18" strokeWidth="1.25" />

        {/* Central suspended span arch chord */}
        <path d="M390 18 Q540 58 720 42 Q900 58 1050 18" strokeWidth="1.3" />
        {/* Lower central curve truss */}
        <path d="M390 48 Q555 70 720 58 Q885 70 1050 48" strokeWidth="0.85" />

        {/* Vertical suspenders & diagonal steel lattice across left anchor */}
        <path d="M180 74 V92 M230 59 V92 M280 44 V92 M325 30 V92" strokeWidth="0.8" />
        <path d="M180 92 L230 59 M230 92 L280 44 M280 92 L325 30 M325 92 L364 18" strokeWidth="0.7" />

        {/* Vertical suspenders & diagonal steel lattice across center span */}
        <path d="M440 31 V92 M490 41 V92 M540 46 V92 M590 47 V92 M640 45 V92 M690 43 V92 M750 43 V92 M800 45 V92 M850 47 V92 M900 46 V92 M950 41 V92 M1000 31 V92" strokeWidth="0.7" />
        <path d="M390 48 L440 92 M440 48 L490 92 M490 54 L540 92 M540 58 L590 92 M590 60 L640 92 M640 59 L690 92 M750 59 L690 92 M800 60 L750 92 M850 58 L800 92 M900 54 L850 92 M950 48 L900 92 M1000 48 L950 92 M1050 48 L1000 92" strokeWidth="0.65" />

        {/* Vertical suspenders & diagonal steel lattice across right anchor */}
        <path d="M1115 30 V92 M1160 44 V92 M1210 59 V92 M1260 74 V92" strokeWidth="0.8" />
        <path d="M1115 92 L1076 18 M1160 92 L1115 30 M1210 92 L1160 44 M1260 92 L1210 59" strokeWidth="0.7" />
      </svg>

      {/* Left Outer Margin: Heritage Mansion Facade, Khorkhori Shutters & Vintage Streetlamp */}
      <svg
        viewBox="0 0 110 720"
        className="absolute bottom-0 left-0 top-12 hidden h-[calc(100%-3rem)] w-24 lg:block xl:w-28"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.1"
      >
        {/* Outer ornate cornice & pilaster edge */}
        <line x1="0" y1="68" x2="72" y2="68" strokeWidth="1.5" />
        <line x1="0" y1="76" x2="68" y2="76" strokeWidth="0.9" />
        <line x1="66" y1="76" x2="66" y2="720" strokeWidth="1.2" />
        <line x1="58" y1="76" x2="58" y2="720" strokeWidth="0.75" />

        {/* Upper louvered khorkhori shuttered window */}
        <rect x="8" y="128" width="38" height="106" rx="2" strokeWidth="1.1" />
        <path d="M8 128 C8 106, 46 106, 46 128" strokeWidth="1.1" />
        <line x1="27" y1="112" x2="27" y2="234" strokeWidth="0.85" />
        {/* Louver slats */}
        <path d="M11 142 H24 M11 154 H24 M11 166 H24 M11 178 H24 M11 190 H24 M11 202 H24 M11 214 H24 M11 226 H24" strokeWidth="0.65" />
        <path d="M30 142 H43 M30 154 H43 M30 166 H43 M30 178 H43 M30 190 H43 M30 202 H43 M30 214 H43 M30 226 H43" strokeWidth="0.65" />

        {/* Balcony belt molding */}
        <line x1="0" y1="262" x2="72" y2="262" strokeWidth="1.3" />
        <line x1="0" y1="274" x2="70" y2="274" strokeWidth="0.85" />
        <path d="M8 262 V274 M20 262 V274 M32 262 V274 M44 262 V274 M56 262 V274" strokeWidth="0.65" />

        {/* Middle louvered khorkhori shuttered window */}
        <rect x="8" y="330" width="38" height="118" rx="2" strokeWidth="1.1" />
        <path d="M8 330 C8 308, 46 308, 46 330" strokeWidth="1.1" />
        <line x1="27" y1="314" x2="27" y2="448" strokeWidth="0.85" />
        <path d="M11 344 H24 M11 356 H24 M11 368 H24 M11 380 H24 M11 392 H24 M11 404 H24 M11 416 H24 M11 428 H24 M11 440 H24" strokeWidth="0.65" />
        <path d="M30 344 H43 M30 356 H43 M30 368 H43 M30 380 H43 M30 392 H43 M30 404 H43 M30 416 H43 M30 428 H43 M30 440 H43" strokeWidth="0.65" />

        {/* Vintage cast-iron streetlamp */}
        <line x1="88" y1="448" x2="88" y2="720" strokeWidth="1.3" />
        <path d="M80 720 L82 678 L94 678 L96 720" strokeWidth="1" />
        <path d="M80 448 L96 448 L100 422 L76 422 Z" strokeWidth="1.05" />
        <path d="M74 422 L88 408 L102 422" strokeWidth="1.05" />
        <line x1="88" y1="408" x2="88" y2="401" strokeWidth="1" />
        <circle cx="88" cy="435" r="4" strokeWidth="0.8" />
      </svg>

      {/* Right Outer Margin: Mirrored Heritage Mansion Facade, Khorkhori Shutters & Vintage Streetlamp */}
      <svg
        viewBox="0 0 110 720"
        className="absolute bottom-0 right-0 top-12 hidden h-[calc(100%-3rem)] w-24 -scale-x-100 lg:block xl:w-28"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.1"
      >
        {/* Outer ornate cornice & pilaster edge */}
        <line x1="0" y1="68" x2="72" y2="68" strokeWidth="1.5" />
        <line x1="0" y1="76" x2="68" y2="76" strokeWidth="0.9" />
        <line x1="66" y1="76" x2="66" y2="720" strokeWidth="1.2" />
        <line x1="58" y1="76" x2="58" y2="720" strokeWidth="0.75" />

        {/* Upper louvered khorkhori shuttered window */}
        <rect x="8" y="128" width="38" height="106" rx="2" strokeWidth="1.1" />
        <path d="M8 128 C8 106, 46 106, 46 128" strokeWidth="1.1" />
        <line x1="27" y1="112" x2="27" y2="234" strokeWidth="0.85" />
        <path d="M11 142 H24 M11 154 H24 M11 166 H24 M11 178 H24 M11 190 H24 M11 202 H24 M11 214 H24 M11 226 H24" strokeWidth="0.65" />
        <path d="M30 142 H43 M30 154 H43 M30 166 H43 M30 178 H43 M30 190 H43 M30 202 H43 M30 214 H43 M30 226 H43" strokeWidth="0.65" />

        {/* Balcony belt molding */}
        <line x1="0" y1="262" x2="72" y2="262" strokeWidth="1.3" />
        <line x1="0" y1="274" x2="70" y2="274" strokeWidth="0.85" />
        <path d="M8 262 V274 M20 262 V274 M32 262 V274 M44 262 V274 M56 262 V274" strokeWidth="0.65" />

        {/* Middle louvered khorkhori shuttered window */}
        <rect x="8" y="330" width="38" height="118" rx="2" strokeWidth="1.1" />
        <path d="M8 330 C8 308, 46 308, 46 330" strokeWidth="1.1" />
        <line x1="27" y1="314" x2="27" y2="448" strokeWidth="0.85" />
        <path d="M11 344 H24 M11 356 H24 M11 368 H24 M11 380 H24 M11 392 H24 M11 404 H24 M11 416 H24 M11 428 H24 M11 440 H24" strokeWidth="0.65" />
        <path d="M30 344 H43 M30 356 H43 M30 368 H43 M30 380 H43 M30 392 H43 M30 404 H43 M30 416 H43 M30 428 H43 M30 440 H43" strokeWidth="0.65" />

        {/* Vintage cast-iron streetlamp */}
        <line x1="88" y1="448" x2="88" y2="720" strokeWidth="1.3" />
        <path d="M80 720 L82 678 L94 678 L96 720" strokeWidth="1" />
        <path d="M80 448 L96 448 L100 422 L76 422 Z" strokeWidth="1.05" />
        <path d="M74 422 L88 408 L102 422" strokeWidth="1.05" />
        <line x1="88" y1="408" x2="88" y2="401" strokeWidth="1" />
        <circle cx="88" cy="435" r="4" strokeWidth="0.8" />
      </svg>
    </div>
  );
}

const BOOKS_CACHE_KEY = 'ricks_library_books_cache';

function extractErrorMessage(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'object' && err !== null) {
    const e = err as { message?: unknown; details?: unknown; hint?: unknown };
    if (typeof e.message === 'string' && e.message) {
      return typeof e.details === 'string' && e.details
        ? `${e.message} (${e.details})`
        : e.message;
    }
    if (typeof e.details === 'string' && e.details) return e.details;
    if (typeof e.hint === 'string' && e.hint) return e.hint;
  }
  try {
    return JSON.stringify(err);
  } catch {
    return String(err);
  }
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
  const [writeModalOpen, setWriteModalOpen] = useState(false);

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

    // 1. Immediately hydrate from localStorage cache so readers never see a blank screen
    let hasCachedBooks = false;
    try {
      const cachedRaw = localStorage.getItem(BOOKS_CACHE_KEY);
      if (cachedRaw) {
        const parsed = JSON.parse(cachedRaw) as Book[];
        if (Array.isArray(parsed) && parsed.length > 0 && mounted) {
          setBooks(parsed);
          setLoading(false);
          hasCachedBooks = true;
        }
      }
    } catch {
      // Ignore malformed cache
    }

    async function loadBooksWithRetry() {
      if (!isSupabaseConfigured) {
        if (mounted) {
          setError(
            'Library is not configured yet. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.'
          );
          setLoading(false);
        }
        return;
      }

      const supabase = getSupabaseClient();
      const maxAttempts = 3; // initial attempt + 2 automatic retries
      let lastError: unknown = null;

      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          const { data, error: fetchError } = await supabase
            .from('books')
            .select('*')
            .order('created_at', { ascending: false });

          if (fetchError) throw fetchError;

          const freshBooks = (data as Book[]) || [];
          if (mounted) {
            setBooks(freshBooks);
            setError(null);
            setLoading(false);
          }
          try {
            localStorage.setItem(BOOKS_CACHE_KEY, JSON.stringify(freshBooks));
          } catch {
            // Ignore storage quota errors
          }
          return;
        } catch (err) {
          lastError = err;
          if (attempt < maxAttempts) {
            await new Promise((resolve) => setTimeout(resolve, attempt * 600));
          }
        }
      }

      if (mounted) {
        const exactReason = extractErrorMessage(lastError);
        // Only show blocking error if no cached books are available
        if (!hasCachedBooks) {
          setError(exactReason);
        }
        setLoading(false);
      }
    }

    loadBooksWithRetry();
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
      {/* Clean Header with Bookmark "R" Logo (No admin links, no tagline) */}
      <header className="sticky top-0 z-30 border-b border-[#B45309]/20 bg-[#F8F4EA]/92 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <div className="flex items-center justify-between gap-3">
            <Link href="/" className="flex items-center gap-3">
              <BrandLogo size={38} className="shadow-sm" />
              <span className="font-serif text-lg font-semibold tracking-[0.14em] text-[#1E1B18] sm:text-xl">
                RICK&apos;S LIBRARY
              </span>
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
                placeholder="Search books"
                aria-label="Search books"
                className="w-full rounded-full border border-[#B45309]/30 bg-[#FFFDF8] py-2 pl-10 pr-4 text-sm text-[#1E1B18] placeholder:text-[#1E1B18]/45 focus:border-[#7C2D12] focus:outline-none focus:ring-2 focus:ring-[#B45309]/20"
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

      {/* Main Books Grid with Open Parchment Center & Option A Border Art */}
      <main className="relative flex-1 overflow-hidden">
        <RoyalKolkataBorderArt />

        <div className="relative z-10 mx-auto w-full max-w-6xl px-4 pb-12 pt-10 sm:px-8 lg:px-14">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-24 text-[#1E1B18]/70">
              <Loader2 className="h-8 w-8 animate-spin text-[#7C2D12]" />
              <p className="mt-3 font-display text-base italic">
                Loading books...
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
                {searchQuery ? 'No matching books found' : 'No books yet'}
              </h2>
              <p className="mt-2 text-sm text-[#1E1B18]/65">
                {searchQuery
                  ? 'Try a different keyword.'
                  : 'Check back soon for new additions.'}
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
                    <div className="pointer-events-none absolute inset-y-0 left-0 w-3 bg-gradient-to-r from-black/25 via-black/5 to-transparent" />
                  </div>

                  <div className="mt-5 flex w-full flex-1 flex-col items-center justify-between">
                    <div>
                      <h2 className="line-clamp-2 font-serif text-lg font-semibold uppercase tracking-[0.04em] text-[#1E1B18]">
                        {book.title}
                      </h2>
                      <p className="mt-1 line-clamp-1 font-display text-base italic text-[#1E1B18]/70">
                        {book.author}
                      </p>

                      <div className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[#EFE4CC]/85 px-3 py-1 text-[11px] font-medium text-[#7C2D12]">
                        <Volume2 className="h-3 w-3 text-[#B45309]" />
                        <span>AI Audio Available</span>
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
        </div>
      </main>

      <footer className="border-t border-[#B45309]/20 bg-[#F3ECE0]/70 py-6 text-center text-xs tracking-wide text-[#1E1B18]/65">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-4 sm:flex-row sm:px-8 lg:px-14">
          <span className="font-serif font-semibold text-[#1E1B18]">
            Rick&apos;s Library
          </span>
          <button
            type="button"
            onClick={() => setWriteModalOpen(true)}
            className="inline-flex items-center gap-2 rounded-full border border-[#B45309]/45 bg-[#FFFDF8] px-4 py-1.5 font-serif text-xs font-semibold text-[#7C2D12] shadow-xs transition-colors hover:border-[#B45309] hover:bg-[#EFE4CC]"
          >
            <Feather className="h-3.5 w-3.5 text-[#B45309]" />
            <span>Write to Me</span>
          </button>
        </div>
      </footer>

      <ReaderWelcomeGate />
      <WriteToMeModal
        open={writeModalOpen}
        onClose={() => setWriteModalOpen(false)}
      />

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
