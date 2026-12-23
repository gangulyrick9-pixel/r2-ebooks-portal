'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import {
  BookOpen,
  CheckCircle2,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Loader2,
  Lock,
  LogOut,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import {
  type Book,
  getSupabaseClient,
  isSupabaseConfigured,
} from '@/lib/supabase';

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

export default function AdminPortalPage() {
  const [session, setSession] = useState<Session | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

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
  const [deletingId, setDeletingId] = useState<string | null>(null);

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
          fetchBooks();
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
        fetchBooks();
      } else {
        setBooks([]);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [fetchBooks]);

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

  async function handleDelete(book: Book) {
    const confirmed = window.confirm(
      `Delete "${book.title}" by ${book.author}? This removes the entry from Supabase.`
    );
    if (!confirmed) return;

    setDeletingId(book.id);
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
      setDeletingId(null);
    }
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
      <div className="flex min-h-screen items-center justify-center px-4 py-12">
        <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-8 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-amber-300">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-serif text-2xl font-semibold text-slate-900">
                Admin Portal
              </h1>
              <p className="text-xs text-slate-500">
                Sign in with your administrator credentials
              </p>
            </div>
          </div>

          <form onSubmit={handleLogin} className="mt-7 space-y-4">
            <div>
              <label
                htmlFor="admin-email"
                className="block text-sm font-medium text-slate-700"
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
                className="mt-1.5 w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
              />
            </div>

            <div>
              <label
                htmlFor="admin-password"
                className="block text-sm font-medium text-slate-700"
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
                className="mt-1.5 w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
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
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-60"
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
            <div className="flex h-9 w-9 items-center justify-center rounded-full border border-[#B45309]/60 bg-[#F8F4EA] text-[#B45309]">
              <BookOpen className="h-4 w-4" />
            </div>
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
      </header>

      <main className="mx-auto grid max-w-6xl gap-8 px-4 py-8 sm:px-6 lg:grid-cols-12 lg:px-8">
        <section className="lg:col-span-5">
          <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
            <h2 className="font-serif text-xl font-semibold text-slate-900">
              Upload New Book
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Files upload directly to Cloudflare R2 via your authenticated
              worker.
            </p>

            <form onSubmit={handleUpload} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="book-title"
                  className="block text-sm font-medium text-slate-700"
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
                  className="mt-1.5 w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                />
              </div>

              <div>
                <label
                  htmlFor="book-author"
                  className="block text-sm font-medium text-slate-700"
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
                  className="mt-1.5 w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                />
              </div>

              <div>
                <label
                  htmlFor="cover-file"
                  className="block text-sm font-medium text-slate-700"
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
                  onChange={(e) => setCoverFile(e.target.files?.[0] || null)}
                  className="sr-only"
                />
              </div>

              <div>
                <label
                  htmlFor="book-file"
                  className="block text-sm font-medium text-slate-700"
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
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-60"
              >
                {uploading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Uploading to R2...</span>
                  </>
                ) : (
                  <>
                    <UploadCloud className="h-4 w-4 text-amber-300" />
                    <span>Upload &amp; Publish Book</span>
                  </>
                )}
              </button>
            </form>
          </div>
        </section>

        <section className="lg:col-span-7">
          <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-serif text-xl font-semibold text-slate-900">
                  Published Books
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  {books.length} {books.length === 1 ? 'book' : 'books'} in
                  catalog
                </p>
              </div>
            </div>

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
                {books.map((book) => (
                  <li
                    key={book.id}
                    className="flex items-center justify-between gap-4 py-4 first:pt-0 last:pb-0"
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

                    <button
                      type="button"
                      onClick={() => handleDelete(book)}
                      disabled={deletingId === book.id}
                      aria-label={`Delete ${book.title}`}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 transition-colors hover:bg-red-100 disabled:opacity-50"
                    >
                      {deletingId === book.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                      <span>Delete</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
