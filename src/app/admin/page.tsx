'use client';

import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import {
  BookOpen,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Loader2,
  Lock,
  LogOut,
  Mail,
  MessageSquare,
  Pause,
  Play,
  Square,
  Trash2,
  UploadCloud,
  Users,
  Volume2,
} from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import { extractPdfPageSentences } from '@/lib/pdfSentences';
import {
  type Book,
  type FeedbackMessage,
  getSupabaseClient,
  isSupabaseConfigured,
  type ReaderProfile,
} from '@/lib/supabase';

type AdminTab = 'books' | 'readers' | 'messages';

interface PrecacheState {
  bookId: string;
  bookTitle: string;
  status: 'loading_pdf' | 'running' | 'paused' | 'completed';
  currentPage: number;
  totalPages: number;
  cachedCount: number;
  hitCount: number;
  missCount: number;
  totalSentences: number;
  errorMessage?: string;
}

function getWorkerBaseUrl(): string {
  const configured =
    process.env.NEXT_PUBLIC_UPLOAD_WORKER_URL ||
    'https://ebooks-r2-uploader.gangulyrick9.workers.dev';
  return configured.trim().replace(/\/+$/, '');
}

function buildUploadEndpoint(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  return trimmed.endsWith('/upload') ? trimmed : `${trimmed}/upload`;
}

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'object' && err !== null && 'message' in err) {
    const msg = (err as { message?: unknown }).message;
    const details = (err as { details?: unknown }).details;
    if (typeof msg === 'string' && msg) {
      return typeof details === 'string' && details
        ? `${msg} (${details})`
        : msg;
    }
  }
  return fallback;
}

function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  return `"${str.replace(/"/g, '""')}"`;
}

function formatDate(iso?: string): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export default function AdminPortalPage() {
  const [session, setSession] = useState<Session | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<AdminTab>('books');

  // Login form state (strictly sign-in only, no sign-up)
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  // Upload form state
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [bookFile, setBookFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null);

  // Books management state
  const [books, setBooks] = useState<Book[]>([]);
  const [booksLoading, setBooksLoading] = useState(false);
  const [deletingBookId, setDeletingBookId] = useState<string | null>(null);

  // Registered Readers state
  const [readers, setReaders] = useState<ReaderProfile[]>([]);
  const [readersLoading, setReadersLoading] = useState(false);
  const [readersError, setReadersError] = useState<string | null>(null);
  const [deletingReaderId, setDeletingReaderId] = useState<string | null>(null);

  // Reader Messages state
  const [messages, setMessages] = useState<FeedbackMessage[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [messagesError, setMessagesError] = useState<string | null>(null);
  const [deletingMessageId, setDeletingMessageId] = useState<string | null>(
    null
  );

  // Pre-Cache Rick's Voice generator state
  const [precache, setPrecache] = useState<PrecacheState | null>(null);
  const precachePagesRef = useRef<string[][]>([]);
  const precacheCursorRef = useRef<{ pageIdx: number; sentenceIdx: number }>({
    pageIdx: 0,
    sentenceIdx: 0,
  });
  const precachePauseRef = useRef(false);
  const precacheStopRef = useRef(false);

  const fetchBooks = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    setBooksLoading(true);
    try {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('books')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw error;
      setBooks((data as Book[]) || []);
    } catch (err) {
      setUploadError(getErrorMessage(err, 'Failed to load books.'));
    } finally {
      setBooksLoading(false);
    }
  }, []);

  const fetchReaders = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    setReadersLoading(true);
    setReadersError(null);
    try {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('readers')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw error;

      // Deduplicate by normalized email in case legacy duplicates exist
      const seen = new Set<string>();
      const uniqueReaders: ReaderProfile[] = [];
      for (const row of (data as ReaderProfile[]) || []) {
        const key = (row.email || row.id || '').toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          uniqueReaders.push(row);
        }
      }
      setReaders(uniqueReaders);
    } catch (err) {
      setReadersError(
        getErrorMessage(err, 'Failed to load registered readers.')
      );
    } finally {
      setReadersLoading(false);
    }
  }, []);

  const fetchMessages = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    setMessagesLoading(true);
    setMessagesError(null);
    try {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('feedback')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw error;
      setMessages((data as FeedbackMessage[]) || []);
    } catch (err) {
      setMessagesError(
        getErrorMessage(err, 'Failed to load reader messages.')
      );
    } finally {
      setMessagesLoading(false);
    }
  }, []);

  const fetchAllAdminData = useCallback(() => {
    fetchBooks();
    fetchReaders();
    fetchMessages();
  }, [fetchBooks, fetchReaders, fetchMessages]);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setAuthLoading(false);
      return;
    }

    let mounted = true;
    const supabase = getSupabaseClient();

    async function initSession() {
      try {
        const { data, error } = await supabase.auth.getSession();
        if (error) throw error;
        if (!mounted) return;
        setSession(data.session);
        if (data.session) {
          fetchAllAdminData();
        }
      } catch (err) {
        if (mounted) {
          setLoginError(
            err instanceof Error
              ? err.message
              : 'Failed to connect to Supabase authentication.'
          );
        }
      } finally {
        if (mounted) {
          setAuthLoading(false);
        }
      }
    }

    initSession();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      if (nextSession) {
        fetchAllAdminData();
      } else {
        setBooks([]);
        setReaders([]);
        setMessages([]);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [fetchAllAdminData]);

  async function handleLogin(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoginError(null);
    setLoginLoading(true);

    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) throw error;
      setPassword('');
    } catch (err) {
      setLoginError(
        err instanceof Error ? err.message : 'Invalid login credentials.'
      );
    } finally {
      setLoginLoading(false);
    }
  }

  async function handleSignOut() {
    const supabase = getSupabaseClient();
    await supabase.auth.signOut();
  }

  async function handleUpload(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setUploadError(null);
    setUploadSuccess(null);

    if (!coverFile || !bookFile) {
      setUploadError('Please select both a cover image and a PDF/EPUB file.');
      return;
    }

    const workerBaseUrl = process.env.NEXT_PUBLIC_UPLOAD_WORKER_URL || '';
    if (!workerBaseUrl) {
      setUploadError(
        'Missing NEXT_PUBLIC_UPLOAD_WORKER_URL environment variable.'
      );
      return;
    }

    setUploading(true);
    try {
      const supabase = getSupabaseClient();
      const {
        data: { session: currentSession },
      } = await supabase.auth.getSession();

      if (!currentSession?.access_token) {
        throw new Error('Your session has expired. Please sign in again.');
      }

      const formData = new FormData();
      formData.append('cover', coverFile);
      formData.append('book', bookFile);

      const uploadResponse = await fetch(buildUploadEndpoint(workerBaseUrl), {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${currentSession.access_token}`,
        },
        body: formData,
      });

      const uploadPayload = (await uploadResponse.json()) as {
        coverUrl?: string;
        bookUrl?: string;
        error?: string;
      };

      if (!uploadResponse.ok || !uploadPayload.coverUrl || !uploadPayload.bookUrl) {
        throw new Error(
          uploadPayload.error || `Worker upload failed (${uploadResponse.status})`
        );
      }

      const { error: insertError } = await supabase.from('books').insert({
        title: title.trim(),
        author: author.trim(),
        cover_url: uploadPayload.coverUrl,
        book_url: uploadPayload.bookUrl,
        storage_provider: 'r2-primary',
      });

      if (insertError) throw insertError;

      setUploadSuccess(`"${title.trim()}" uploaded to R2 and saved.`);
      setTitle('');
      setAuthor('');
      setCoverFile(null);
      setBookFile(null);
      (e.target as HTMLFormElement).reset();
      await fetchBooks();
    } catch (err) {
      setUploadError(getErrorMessage(err, 'Upload failed. Please try again.'));
    } finally {
      setUploading(false);
    }
  }

  async function handleDeleteBook(book: Book) {
    const confirmed = window.confirm(
      `Delete "${book.title}" by ${book.author}? This removes the entry from Supabase.`
    );
    if (!confirmed) return;

    setDeletingBookId(book.id);
    setUploadError(null);

    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase
        .from('books')
        .delete()
        .eq('id', book.id);

      if (error) throw error;
      setBooks((prev) => prev.filter((item) => item.id !== book.id));
    } catch (err) {
      setUploadError(getErrorMessage(err, 'Failed to delete book.'));
    } finally {
      setDeletingBookId(null);
    }
  }

  async function handleDeleteReader(reader: ReaderProfile) {
    if (!reader.id) return;
    const confirmed = window.confirm(
      `Remove registered reader "${reader.full_name}" (${reader.email})?`
    );
    if (!confirmed) return;

    setDeletingReaderId(reader.id);
    setReadersError(null);

    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase
        .from('readers')
        .delete()
        .eq('id', reader.id);

      if (error) throw error;
      setReaders((prev) => prev.filter((r) => r.id !== reader.id));
    } catch (err) {
      setReadersError(getErrorMessage(err, 'Failed to delete reader.'));
    } finally {
      setDeletingReaderId(null);
    }
  }

  async function handleDeleteMessage(msg: FeedbackMessage) {
    const sender = msg.sender_name || msg.name || 'this reader';
    const confirmed = window.confirm(`Delete message from ${sender}?`);
    if (!confirmed) return;

    setDeletingMessageId(msg.id);
    setMessagesError(null);

    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase
        .from('feedback')
        .delete()
        .eq('id', msg.id);

      if (error) throw error;
      setMessages((prev) => prev.filter((m) => m.id !== msg.id));
    } catch (err) {
      setMessagesError(getErrorMessage(err, 'Failed to delete message.'));
    } finally {
      setDeletingMessageId(null);
    }
  }

  function handleExportReadersCsv() {
    const headers = [
      'Name',
      'Age',
      'Email',
      'Phone',
      'Welcome Note',
      'Date Joined',
    ];
    const rows = readers.map((r) => [
      escapeCsvCell(r.full_name),
      escapeCsvCell(r.age),
      escapeCsvCell(r.email),
      escapeCsvCell(r.phone),
      escapeCsvCell(r.welcome_note || ''),
      escapeCsvCell(r.created_at || ''),
    ]);

    const csvContent = [
      headers.map(escapeCsvCell).join(','),
      ...rows.map((r) => r.join(',')),
    ].join('\r\n');

    const blob = new Blob(['\uFEFF' + csvContent], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ricks-library-readers-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  const runPrecacheLoop = useCallback(async () => {
    const workerBase = getWorkerBaseUrl();
    const pages = precachePagesRef.current;

    for (
      let p = precacheCursorRef.current.pageIdx;
      p < pages.length;
      p++
    ) {
      const pageSentences = pages[p];
      const startSentence =
        p === precacheCursorRef.current.pageIdx
          ? precacheCursorRef.current.sentenceIdx
          : 0;

      for (let s = startSentence; s < pageSentences.length; s++) {
        if (precacheStopRef.current) {
          setPrecache(null);
          return;
        }
        if (precachePauseRef.current) {
          precacheCursorRef.current = { pageIdx: p, sentenceIdx: s };
          setPrecache((prev) =>
            prev ? { ...prev, status: 'paused', currentPage: p + 1 } : null
          );
          return;
        }

        const sentenceText = pageSentences[s];
        setPrecache((prev) =>
          prev
            ? {
                ...prev,
                status: 'running',
                currentPage: p + 1,
                errorMessage: undefined,
              }
            : null
        );

        try {
          const res = await fetch(`${workerBase}/tts`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              text: sentenceText,
              voice: 'rick-author',
              skipFallback: true,
            }),
          });

          if (!res.ok) {
            let errMsg = `TTS returned HTTP ${res.status}`;
            try {
              const errJson = (await res.json()) as { error?: string };
              if (errJson?.error) errMsg = errJson.error;
            } catch {
              // Ignore non-JSON error body
            }
            precacheCursorRef.current = { pageIdx: p, sentenceIdx: s };
            setPrecache((prev) =>
              prev
                ? {
                    ...prev,
                    status: 'paused',
                    currentPage: p + 1,
                    errorMessage: `${errMsg}. Click Resume to continue from Page ${
                      p + 1
                    }.`,
                  }
                : null
            );
            return;
          }

          const xCache = (res.headers.get('X-Cache') || '').toUpperCase();
          await res.arrayBuffer();

          const isHit = xCache === 'HIT';
          setPrecache((prev) =>
            prev
              ? {
                  ...prev,
                  currentPage: p + 1,
                  cachedCount: prev.cachedCount + 1,
                  hitCount: prev.hitCount + (isHit ? 1 : 0),
                  missCount: prev.missCount + (isHit ? 0 : 1),
                }
              : null
          );

          // Advance cursor past completed sentence
          if (s + 1 < pageSentences.length) {
            precacheCursorRef.current = { pageIdx: p, sentenceIdx: s + 1 };
          } else {
            precacheCursorRef.current = { pageIdx: p + 1, sentenceIdx: 0 };
          }

          // 600ms rate-limit guard between uncached Hugging Face ZeroGPU calls
          if (!isHit && !precachePauseRef.current && !precacheStopRef.current) {
            await new Promise((resolve) => setTimeout(resolve, 600));
          }
        } catch (err) {
          precacheCursorRef.current = { pageIdx: p, sentenceIdx: s };
          setPrecache((prev) =>
            prev
              ? {
                  ...prev,
                  status: 'paused',
                  currentPage: p + 1,
                  errorMessage: `${getErrorMessage(
                    err,
                    'Network error'
                  )}. Click Resume to continue.`,
                }
              : null
          );
          return;
        }
      }

      if (pageSentences.length === 0) {
        precacheCursorRef.current = { pageIdx: p + 1, sentenceIdx: 0 };
      }
    }

    setPrecache((prev) =>
      prev
        ? {
            ...prev,
            status: 'completed',
            currentPage: pages.length,
          }
        : null
    );
  }, []);

  async function handleStartPrecache(book: Book) {
    if (!/\.pdf(\?.*)?$/i.test(book.book_url)) {
      setUploadError(
        'Pre-Cache Rick\'s Voice currently supports PDF books.'
      );
      return;
    }

    precacheStopRef.current = false;
    precachePauseRef.current = false;
    precacheCursorRef.current = { pageIdx: 0, sentenceIdx: 0 };
    precachePagesRef.current = [];
    setUploadError(null);

    setPrecache({
      bookId: book.id,
      bookTitle: book.title,
      status: 'loading_pdf',
      currentPage: 0,
      totalPages: 0,
      cachedCount: 0,
      hitCount: 0,
      missCount: 0,
      totalSentences: 0,
    });

    try {
      const workerBase = getWorkerBaseUrl();
      const fileUrl = `${workerBase}/file?url=${encodeURIComponent(
        book.book_url
      )}`;
      const pdfRes = await fetch(fileUrl);
      if (!pdfRes.ok) {
        throw new Error(`Failed to fetch PDF (${pdfRes.status})`);
      }
      const arrayBuffer = await pdfRes.arrayBuffer();

      const pdfjsLib = await import('pdfjs-dist');
      pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';

      const pdfDoc = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
      const allPages: string[][] = [];
      let totalSentences = 0;

      for (let i = 1; i <= pdfDoc.numPages; i++) {
        if (precacheStopRef.current) {
          setPrecache(null);
          return;
        }
        const page = await pdfDoc.getPage(i);
        const extracted = await extractPdfPageSentences(
          page,
          pdfjsLib,
          page.getViewport({ scale: 1.35 }),
          1
        );
        const texts = extracted.map((s) => s.text);
        allPages.push(texts);
        totalSentences += texts.length;
      }

      precachePagesRef.current = allPages;
      setPrecache({
        bookId: book.id,
        bookTitle: book.title,
        status: 'running',
        currentPage: 1,
        totalPages: pdfDoc.numPages,
        cachedCount: 0,
        hitCount: 0,
        missCount: 0,
        totalSentences,
      });

      await runPrecacheLoop();
    } catch (err) {
      setPrecache((prev) =>
        prev
          ? {
              ...prev,
              status: 'paused',
              errorMessage: getErrorMessage(err, 'Failed to load PDF pages.'),
            }
          : null
      );
    }
  }

  function handlePausePrecache() {
    precachePauseRef.current = true;
  }

  function handleResumePrecache() {
    if (!precache) return;
    precachePauseRef.current = false;
    precacheStopRef.current = false;
    runPrecacheLoop();
  }

  function handleStopPrecache() {
    precacheStopRef.current = true;
    precachePauseRef.current = false;
    setPrecache(null);
  }

  if (!isSupabaseConfigured) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="max-w-md rounded-2xl border border-red-200 bg-red-50 p-6 text-center text-sm text-red-800">
          <p className="font-semibold">Configuration Required</p>
          <p className="mt-1">
            Set <code>NEXT_PUBLIC_SUPABASE_URL</code>,{' '}
            <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>, and{' '}
            <code>NEXT_PUBLIC_UPLOAD_WORKER_URL</code> in your environment.
          </p>
        </div>
      </div>
    );
  }

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-slate-700" />
      </div>
    );
  }

  if (!session) {
    return (
      <div className="heritage-paper flex min-h-screen items-center justify-center px-4 py-12">
        <div className="w-full max-w-md rounded-2xl border border-[#B45309]/30 bg-[#FFFDF8] p-8 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1E1B18] text-[#E7BE73]">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold text-[#1E1B18]">
                Admin Portal
              </h1>
              <p className="text-xs text-[#1E1B18]/60">
                Sign in with your administrator credentials
              </p>
            </div>
          </div>

          <form onSubmit={handleLogin} className="mt-7 space-y-4">
            <div>
              <label
                htmlFor="admin-email"
                className="block text-sm font-medium text-[#1E1B18]"
              >
                Email
              </label>
              <input
                id="admin-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@example.com"
                className="mt-1.5 w-full rounded-xl border border-[#B45309]/30 bg-white px-3.5 py-2.5 text-sm text-[#1E1B18] focus:border-[#7C2D12] focus:outline-none focus:ring-2 focus:ring-[#B45309]/20"
              />
            </div>

            <div>
              <label
                htmlFor="admin-password"
                className="block text-sm font-medium text-[#1E1B18]"
              >
                Password
              </label>
              <input
                id="admin-password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="mt-1.5 w-full rounded-xl border border-[#B45309]/30 bg-white px-3.5 py-2.5 text-sm text-[#1E1B18] focus:border-[#7C2D12] focus:outline-none focus:ring-2 focus:ring-[#B45309]/20"
              />
            </div>

            {loginError && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                {loginError}
              </div>
            )}

            <button
              type="submit"
              disabled={loginLoading}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#1E1B18] px-4 py-2.5 text-sm font-medium text-[#E7BE73] transition-colors hover:bg-[#2C2722] disabled:opacity-60"
            >
              {loginLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Signing in...</span>
                </>
              ) : (
                <span>Sign In</span>
              )}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="heritage-paper min-h-screen text-[#1E1B18]">
      <header className="border-b border-[#B45309]/25 bg-[#FFFDF8]">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <BrandLogo size={36} className="shadow-sm" />
            <div>
              <h1 className="font-serif text-xl font-semibold text-[#1E1B18]">
                Rick&apos;s Library Admin
              </h1>
              <p className="text-xs text-[#7C2D12]/80">{session.user.email}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#B45309]/35 bg-[#F8F4EA] px-3.5 py-2 text-xs font-medium text-[#1E1B18] hover:bg-[#EFE4CC]"
          >
            <LogOut className="h-3.5 w-3.5 text-[#7C2D12]" />
            <span>Sign Out</span>
          </button>
        </div>

        {/* Admin Navigation Tabs */}
        <div className="mx-auto flex max-w-6xl gap-2 overflow-x-auto px-4 pb-3 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => setActiveTab('books')}
            className={`inline-flex shrink-0 items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
              activeTab === 'books'
                ? 'bg-[#1E1B18] text-[#E7BE73] shadow-xs'
                : 'border border-[#B45309]/25 bg-[#F8F4EA] text-[#1E1B18]/80 hover:bg-[#EFE4CC]'
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" />
            <span>Books ({books.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('readers')}
            className={`inline-flex shrink-0 items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
              activeTab === 'readers'
                ? 'bg-[#1E1B18] text-[#E7BE73] shadow-xs'
                : 'border border-[#B45309]/25 bg-[#F8F4EA] text-[#1E1B18]/80 hover:bg-[#EFE4CC]'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            <span>Registered Readers ({readers.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('messages')}
            className={`inline-flex shrink-0 items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
              activeTab === 'messages'
                ? 'bg-[#1E1B18] text-[#E7BE73] shadow-xs'
                : 'border border-[#B45309]/25 bg-[#F8F4EA] text-[#1E1B18]/80 hover:bg-[#EFE4CC]'
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            <span>Reader Messages ({messages.length})</span>
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        {activeTab === 'books' && (
          <div className="grid gap-8 lg:grid-cols-12">
            <section className="lg:col-span-5">
              <div className="rounded-2xl border border-[#B45309]/25 bg-[#FFFDF8] p-6 shadow-sm">
                <h2 className="font-serif text-xl font-semibold text-[#1E1B18]">
                  Upload New Book
                </h2>
                <p className="mt-1 text-xs text-[#1E1B18]/60">
                  Files upload directly to Cloudflare R2 via your authenticated
                  worker.
                </p>

                <form onSubmit={handleUpload} className="mt-6 space-y-4">
                  <div>
                    <label
                      htmlFor="book-title"
                      className="block text-sm font-medium text-[#1E1B18]"
                    >
                      Title
                    </label>
                    <input
                      id="book-title"
                      type="text"
                      required
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="Enter book title"
                      className="mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#7C2D12] focus:outline-none focus:ring-2 focus:ring-[#B45309]/15"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="book-author"
                      className="block text-sm font-medium text-[#1E1B18]"
                    >
                      Author
                    </label>
                    <input
                      id="book-author"
                      type="text"
                      required
                      value={author}
                      onChange={(e) => setAuthor(e.target.value)}
                      placeholder="Enter author name"
                      className="mt-1.5 w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#7C2D12] focus:outline-none focus:ring-2 focus:ring-[#B45309]/15"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="cover-file"
                      className="block text-sm font-medium text-[#1E1B18]"
                    >
                      Cover Image (JPG, PNG, WebP)
                    </label>
                    <label
                      htmlFor="cover-file"
                      className="mt-1.5 flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-stone-300 bg-stone-50 px-4 py-3 text-sm text-slate-600 hover:border-slate-400 hover:bg-stone-100/70"
                    >
                      <ImageIcon className="h-5 w-5 shrink-0 text-slate-400" />
                      <span className="truncate">
                        {coverFile ? coverFile.name : 'Choose cover image...'}
                      </span>
                    </label>
                    <input
                      id="cover-file"
                      type="file"
                      required
                      accept="image/jpeg,image/png,image/webp,image/avif"
                      onChange={(e) =>
                        setCoverFile(e.target.files?.[0] || null)
                      }
                      className="sr-only"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="book-file"
                      className="block text-sm font-medium text-[#1E1B18]"
                    >
                      Book File (PDF or EPUB)
                    </label>
                    <label
                      htmlFor="book-file"
                      className="mt-1.5 flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-stone-300 bg-stone-50 px-4 py-3 text-sm text-slate-600 hover:border-slate-400 hover:bg-stone-100/70"
                    >
                      <FileText className="h-5 w-5 shrink-0 text-slate-400" />
                      <span className="truncate">
                        {bookFile ? bookFile.name : 'Choose PDF or EPUB...'}
                      </span>
                    </label>
                    <input
                      id="book-file"
                      type="file"
                      required
                      accept=".pdf,.epub,application/pdf,application/epub+zip"
                      onChange={(e) => setBookFile(e.target.files?.[0] || null)}
                      className="sr-only"
                    />
                  </div>

                  {uploadError && (
                    <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                      {uploadError}
                    </div>
                  )}

                  {uploadSuccess && (
                    <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      <span>{uploadSuccess}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={uploading}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#1E1B18] px-4 py-2.5 text-sm font-medium text-[#E7BE73] transition-colors hover:bg-[#2C2722] disabled:opacity-60"
                  >
                    {uploading ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Uploading to R2...</span>
                      </>
                    ) : (
                      <>
                        <UploadCloud className="h-4 w-4" />
                        <span>Upload &amp; Publish Book</span>
                      </>
                    )}
                  </button>
                </form>
              </div>
            </section>

            <section className="lg:col-span-7">
              <div className="rounded-2xl border border-[#B45309]/25 bg-[#FFFDF8] p-6 shadow-sm">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="font-serif text-xl font-semibold text-[#1E1B18]">
                      Published Books
                    </h2>
                    <p className="mt-1 text-xs text-[#1E1B18]/60">
                      {books.length} {books.length === 1 ? 'book' : 'books'} in
                      catalog
                    </p>
                  </div>
                </div>

                {precache && (
                  <div className="mt-5 rounded-xl border border-[#B45309]/35 bg-[#F8F4EA] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-serif text-sm font-semibold text-[#1E1B18]">
                          Pre-Caching Rick&apos;s Voice: {precache.bookTitle}
                        </p>
                        <p className="mt-0.5 text-xs text-[#7C2D12]">
                          {precache.status === 'loading_pdf'
                            ? 'Extracting sentences from PDF...'
                            : `Page ${precache.currentPage} / ${precache.totalPages} — ${precache.cachedCount} / ${precache.totalSentences} sentences cached in R2 (${precache.hitCount} HIT, ${precache.missCount} new)`}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {precache.status === 'running' && (
                          <button
                            type="button"
                            onClick={handlePausePrecache}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#B45309]/40 bg-white px-2.5 py-1.5 text-xs font-medium text-[#1E1B18] hover:bg-[#EFE4CC]"
                          >
                            <Pause className="h-3.5 w-3.5" />
                            <span>Pause</span>
                          </button>
                        )}
                        {precache.status === 'paused' && (
                          <button
                            type="button"
                            onClick={handleResumePrecache}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#1E1B18] px-2.5 py-1.5 text-xs font-medium text-[#E7BE73] hover:bg-[#2C2722]"
                          >
                            <Play className="h-3.5 w-3.5" />
                            <span>Resume</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={handleStopPrecache}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100"
                        >
                          <Square className="h-3 w-3" />
                          <span>Close</span>
                        </button>
                      </div>
                    </div>

                    {precache.totalSentences > 0 && (
                      <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[#B45309]/15">
                        <div
                          className="h-full bg-[#B45309] transition-all duration-300"
                          style={{
                            width: `${Math.min(
                              100,
                              Math.round(
                                (precache.cachedCount /
                                  precache.totalSentences) *
                                  100
                              )
                            )}%`,
                          }}
                        />
                      </div>
                    )}

                    {precache.status === 'completed' && (
                      <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-emerald-800">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>
                          All {precache.cachedCount} sentences are permanently
                          cached in Cloudflare R2!
                        </span>
                      </p>
                    )}

                    {precache.errorMessage && (
                      <p className="mt-2 text-xs text-red-700">
                        {precache.errorMessage}
                      </p>
                    )}
                  </div>
                )}

                {booksLoading ? (
                  <div className="flex items-center justify-center py-16 text-slate-500">
                    <Loader2 className="h-6 w-6 animate-spin" />
                  </div>
                ) : books.length === 0 ? (
                  <div className="mt-6 rounded-xl border border-dashed border-stone-200 py-12 text-center text-sm text-slate-500">
                    No books uploaded yet.
                  </div>
                ) : (
                  <ul className="mt-6 divide-y divide-stone-200">
                    {books.map((book) => {
                      const isPdfBook = /\.pdf(\?.*)?$/i.test(book.book_url);
                      const isThisPrecaching =
                        precache?.bookId === book.id &&
                        (precache.status === 'loading_pdf' ||
                          precache.status === 'running');
                      return (
                        <li
                          key={book.id}
                          className="flex flex-col justify-between gap-4 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center"
                        >
                          <div className="flex min-w-0 items-center gap-4">
                            <img
                              src={book.cover_url}
                              alt={book.title}
                              className="h-16 w-12 shrink-0 rounded-lg border border-stone-200 object-cover"
                            />
                            <div className="min-w-0">
                              <p className="truncate font-serif text-base font-semibold text-slate-900">
                                {book.title}
                              </p>
                              <p className="truncate text-xs text-slate-500">
                                by {book.author}
                              </p>
                              <div className="mt-1.5 flex items-center gap-2">
                                <span className="inline-flex items-center rounded-md bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                                  {book.storage_provider}
                                </span>
                                <a
                                  href={book.book_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-slate-900"
                                >
                                  <span>View file</span>
                                  <ExternalLink className="h-3 w-3" />
                                </a>
                              </div>
                            </div>
                          </div>

                          <div className="flex shrink-0 flex-wrap items-center gap-2">
                            {isPdfBook && (
                              <button
                                type="button"
                                onClick={() => handleStartPrecache(book)}
                                disabled={
                                  precache?.status === 'running' ||
                                  precache?.status === 'loading_pdf'
                                }
                                className="inline-flex items-center gap-1.5 rounded-xl border border-[#B45309]/45 bg-[#F8F4EA] px-3 py-2 text-xs font-medium text-[#7C2D12] transition-colors hover:bg-[#EFE4CC] disabled:opacity-50"
                              >
                                {isThisPrecaching ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Volume2 className="h-3.5 w-3.5 text-[#B45309]" />
                                )}
                                <span>Pre-Cache Rick&apos;s Voice</span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => handleDeleteBook(book)}
                              disabled={deletingBookId === book.id}
                              aria-label={`Delete ${book.title}`}
                              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 transition-colors hover:bg-red-100 disabled:opacity-50"
                            >
                              {deletingBookId === book.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Trash2 className="h-3.5 w-3.5" />
                              )}
                              <span>Delete</span>
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </section>
          </div>
        )}

        {activeTab === 'readers' && (
          <section className="rounded-2xl border border-[#B45309]/25 bg-[#FFFDF8] p-6 shadow-sm">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-serif text-xl font-semibold text-[#1E1B18]">
                  Registered Readers
                </h2>
                <p className="mt-1 text-xs text-[#1E1B18]/60">
                  {readers.length} unique{' '}
                  {readers.length === 1 ? 'reader' : 'readers'} registered via
                  the welcome gate
                </p>
              </div>

              <button
                type="button"
                onClick={handleExportReadersCsv}
                disabled={readers.length === 0}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#B45309]/50 bg-[#1E1B18] px-4 py-2 text-xs font-medium text-[#E7BE73] shadow-xs transition-colors hover:bg-[#2C2722] disabled:opacity-45"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export CSV</span>
              </button>
            </div>

            {readersError && (
              <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                {readersError}
              </div>
            )}

            {readersLoading ? (
              <div className="flex items-center justify-center py-16 text-slate-500">
                <Loader2 className="h-6 w-6 animate-spin" />
              </div>
            ) : readers.length === 0 ? (
              <div className="mt-6 rounded-xl border border-dashed border-stone-200 py-12 text-center text-sm text-slate-500">
                No registered readers yet.
              </div>
            ) : (
              <div className="mt-6 overflow-x-auto">
                <table className="w-full min-w-[720px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#B45309]/25 text-xs font-semibold uppercase tracking-wider text-[#7C2D12]">
                      <th className="py-3 pr-4">Name</th>
                      <th className="px-3 py-3">Age</th>
                      <th className="px-3 py-3">Email</th>
                      <th className="px-3 py-3">Phone</th>
                      <th className="px-3 py-3">Welcome Note</th>
                      <th className="px-3 py-3">Date Joined</th>
                      <th className="py-3 pl-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-200/80">
                    {readers.map((reader) => (
                      <tr
                        key={reader.id || reader.email}
                        className="align-top hover:bg-[#F8F4EA]/60"
                      >
                        <td className="py-3.5 pr-4 font-medium text-[#1E1B18]">
                          {reader.full_name}
                        </td>
                        <td className="px-3 py-3.5 text-[#1E1B18]/80">
                          {reader.age}
                        </td>
                        <td className="px-3 py-3.5 text-[#1E1B18]/80">
                          <a
                            href={`mailto:${reader.email}`}
                            className="underline decoration-[#B45309]/40 underline-offset-2 hover:text-[#7C2D12]"
                          >
                            {reader.email}
                          </a>
                        </td>
                        <td className="whitespace-nowrap px-3 py-3.5 text-[#1E1B18]/80">
                          {reader.phone}
                        </td>
                        <td className="max-w-xs px-3 py-3.5 text-xs leading-relaxed text-[#1E1B18]/75">
                          {reader.welcome_note || (
                            <span className="italic text-[#1E1B18]/40">
                              —
                            </span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3.5 text-xs text-[#1E1B18]/65">
                          {formatDate(reader.created_at)}
                        </td>
                        <td className="py-3.5 pl-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleDeleteReader(reader)}
                            disabled={
                              !reader.id || deletingReaderId === reader.id
                            }
                            aria-label={`Delete ${reader.full_name}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 disabled:opacity-50"
                          >
                            {deletingReaderId === reader.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="h-3.5 w-3.5" />
                            )}
                            <span>Delete</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {activeTab === 'messages' && (
          <section className="rounded-2xl border border-[#B45309]/25 bg-[#FFFDF8] p-6 shadow-sm">
            <div>
              <h2 className="font-serif text-xl font-semibold text-[#1E1B18]">
                Reader Messages
              </h2>
              <p className="mt-1 text-xs text-[#1E1B18]/60">
                {messages.length}{' '}
                {messages.length === 1 ? 'message' : 'messages'} submitted via
                Write to Me
              </p>
            </div>

            {messagesError && (
              <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                {messagesError}
              </div>
            )}

            {messagesLoading ? (
              <div className="flex items-center justify-center py-16 text-slate-500">
                <Loader2 className="h-6 w-6 animate-spin" />
              </div>
            ) : messages.length === 0 ? (
              <div className="mt-6 rounded-xl border border-dashed border-stone-200 py-12 text-center text-sm text-slate-500">
                No reader messages yet.
              </div>
            ) : (
              <div className="mt-6 space-y-4">
                {messages.map((msg) => {
                  const senderName = msg.sender_name || msg.name || 'Reader';
                  const senderEmail = msg.sender_email || msg.email || '';
                  return (
                    <article
                      key={msg.id}
                      className="rounded-xl border border-[#B45309]/20 bg-[#F8F4EA]/55 p-4"
                    >
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                            <h3 className="font-serif text-base font-semibold text-[#1E1B18]">
                              {senderName}
                            </h3>
                            {senderEmail && (
                              <span className="text-xs text-[#7C2D12]">
                                {senderEmail}
                              </span>
                            )}
                            <span className="text-xs text-[#1E1B18]/50">
                              {formatDate(msg.created_at)}
                            </span>
                          </div>
                          <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-[#1E1B18]/85">
                            {msg.message}
                          </p>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          {senderEmail && (
                            <a
                              href={`mailto:${senderEmail}?subject=${encodeURIComponent(
                                "Re: Your note on Rick's Library"
                              )}`}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[#B45309]/45 bg-[#1E1B18] px-3 py-1.5 text-xs font-medium text-[#E7BE73] hover:bg-[#2C2722]"
                            >
                              <Mail className="h-3.5 w-3.5" />
                              <span>Reply via Email</span>
                            </a>
                          )}

                          <button
                            type="button"
                            onClick={() => handleDeleteMessage(msg)}
                            disabled={deletingMessageId === msg.id}
                            aria-label={`Delete message from ${senderName}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 disabled:opacity-50"
                          >
                            {deletingMessageId === msg.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="h-3.5 w-3.5" />
                            )}
                            <span>Delete</span>
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
