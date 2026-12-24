'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Check, Loader2, Mail, Send, X } from 'lucide-react';
import {
  getSupabaseClient,
  isSupabaseConfigured,
  type ReaderProfile,
} from '@/lib/supabase';

export const READER_PROFILE_STORAGE_KEY = 'ricks_library_reader_profile';

export const COUNTRY_CODES = [
  { code: '+91', label: 'India', digits: 10, placeholder: '98765 43210' },
  { code: '+971', label: 'UAE', digits: 9, placeholder: '50 123 4567' },
  { code: '+1', label: 'US / Canada', digits: 10, placeholder: '415 555 0198' },
  { code: '+44', label: 'UK', digits: 10, placeholder: '7700 900123' },
  { code: '+966', label: 'Saudi Arabia', digits: 9, placeholder: '50 123 4567' },
  { code: '+65', label: 'Singapore', digits: 8, placeholder: '8123 4567' },
  { code: '+61', label: 'Australia', digits: 9, placeholder: '412 345 678' },
  { code: '+880', label: 'Bangladesh', digits: 10, placeholder: '1712 345678' },
] as const;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function CornerFlourish({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
      className={`pointer-events-none h-7 w-7 text-[#B45309]/55 ${className}`}
    >
      <path
        d="M3 33V12C3 7.03 7.03 3 12 3H33"
        stroke="currentColor"
        strokeWidth="1.2"
      />
      <path
        d="M7 22C7 14 11 9 19 8"
        stroke="currentColor"
        strokeWidth="0.9"
      />
      <path
        d="M7 12C10 12 12 10 12 7"
        stroke="currentColor"
        strokeWidth="0.9"
      />
      <circle cx="9.5" cy="9.5" r="1.3" fill="currentColor" />
    </svg>
  );
}

function GoldDivider() {
  return (
    <div className="my-3.5 flex items-center justify-center gap-2.5" aria-hidden="true">
      <span className="h-[1px] w-20 bg-gradient-to-r from-transparent to-[#B45309]/60" />
      <span className="h-1.5 w-1.5 rotate-45 bg-[#B45309]/75" />
      <span className="h-2 w-2 rotate-45 border border-[#B45309]/80 bg-[#F8F4EA]" />
      <span className="h-1.5 w-1.5 rotate-45 bg-[#B45309]/75" />
      <span className="h-[1px] w-20 bg-gradient-to-l from-transparent to-[#B45309]/60" />
    </div>
  );
}

export function getStoredReaderProfile(): ReaderProfile | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(READER_PROFILE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ReaderProfile;
    if (parsed && parsed.full_name && parsed.email) {
      return parsed;
    }
  } catch {
    // Ignore malformed localStorage data
  }
  return null;
}

export function ReaderWelcomeGate({
  onUnlocked,
}: {
  onUnlocked?: (profile: ReaderProfile) => void;
}) {
  const [checkedStorage, setCheckedStorage] = useState(false);
  const [unlocked, setUnlocked] = useState(false);

  const [fullName, setFullName] = useState('');
  const [age, setAge] = useState('');
  const [email, setEmail] = useState('');
  const [countryCode, setCountryCode] = useState<string>('+91');
  const [phoneDigits, setPhoneDigits] = useState('');
  const [welcomeNote, setWelcomeNote] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    const existing = getStoredReaderProfile();
    if (existing) {
      setUnlocked(true);
      onUnlocked?.(existing);
    }
    setCheckedStorage(true);
  }, [onUnlocked]);

  const selectedCountry = useMemo(
    () =>
      COUNTRY_CODES.find((c) => c.code === countryCode) || COUNTRY_CODES[0],
    [countryCode]
  );

  const isPhoneValid = phoneDigits.length === selectedCountry.digits;

  function handlePhoneChange(raw: string) {
    const digitsOnly = raw.replace(/\D/g, '').slice(0, selectedCountry.digits);
    setPhoneDigits(digitsOnly);
  }

  function handleCountryChange(nextCode: string) {
    setCountryCode(nextCode);
    const nextCountry =
      COUNTRY_CODES.find((c) => c.code === nextCode) || COUNTRY_CODES[0];
    setPhoneDigits((prev) => prev.slice(0, nextCountry.digits));
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);

    const trimmedName = fullName.trim();
    const numericAge = Number(age);
    const normalizedEmail = email.trim().toLowerCase();

    if (!trimmedName) {
      setFormError('Please enter your full name.');
      return;
    }

    if (!Number.isInteger(numericAge) || numericAge < 5 || numericAge > 120) {
      setFormError('Please enter a valid age between 5 and 120.');
      return;
    }

    if (!EMAIL_REGEX.test(normalizedEmail)) {
      setFormError('Please enter a valid email address.');
      return;
    }

    if (!isPhoneValid) {
      setFormError(
        `Please enter a valid ${selectedCountry.digits}-digit phone number for ${selectedCountry.label} (${selectedCountry.code}).`
      );
      return;
    }

    const formattedPhone = `${countryCode} ${phoneDigits}`;
    const profilePayload: ReaderProfile = {
      full_name: trimmedName,
      age: numericAge,
      email: normalizedEmail,
      phone: formattedPhone,
      welcome_note: welcomeNote.trim() || null,
    };

    setSubmitting(true);
    try {
      if (isSupabaseConfigured) {
        const supabase = getSupabaseClient();
        const { error } = await supabase.from('readers').insert(profilePayload);

        // Treat duplicate email (23505) smoothly as a returning reader
        if (error && error.code !== '23505') {
          throw new Error(error.message || 'Could not save reader details.');
        }
      }

      try {
        localStorage.setItem(
          READER_PROFILE_STORAGE_KEY,
          JSON.stringify(profilePayload)
        );
      } catch {
        // Ignore storage quota issues
      }

      setUnlocked(true);
      onUnlocked?.(profilePayload);
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : 'Unable to submit right now. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (!checkedStorage || unlocked) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#1E1B18]/55 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-gate-title"
    >
      <div className="relative my-auto w-full max-w-[460px] rounded-lg border border-[#B45309]/45 bg-[#F8F4EA] p-2 shadow-[0_24px_60px_rgba(30,27,24,0.38)]">
        {/* Inner antique-gold double border frame */}
        <div className="relative rounded-md border border-[#B45309]/45 px-6 pb-6 pt-7 sm:px-8 sm:pb-7 sm:pt-8">
          <CornerFlourish className="absolute left-1.5 top-1.5" />
          <CornerFlourish className="absolute right-1.5 top-1.5 rotate-90" />
          <CornerFlourish className="absolute bottom-1.5 left-1.5 -rotate-90" />
          <CornerFlourish className="absolute bottom-1.5 right-1.5 rotate-180" />

          {/* Centered classical serif heading (NO logo/icon at top) */}
          <h2
            id="welcome-gate-title"
            className="text-center font-serif text-2xl font-semibold tracking-tight text-[#1E1B18] sm:text-[26px]"
          >
            Help Me to Know You Better
          </h2>

          <GoldDivider />

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {/* Full Name + Compact Age */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
              <div className="sm:col-span-8">
                <label
                  htmlFor="reader-full-name"
                  className="block text-xs font-semibold tracking-wide text-[#1E1B18]"
                >
                  Full Name
                </label>
                <input
                  id="reader-full-name"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Enter your full name"
                  className="mt-1.5 w-full rounded-md border border-[#B45309]/35 bg-[#FFFDF8] px-3 py-2 text-sm text-[#1E1B18] placeholder:text-[#1E1B18]/40 focus:border-[#B45309] focus:outline-none focus:ring-2 focus:ring-[#B45309]/20"
                />
              </div>

              <div className="sm:col-span-4">
                <label
                  htmlFor="reader-age"
                  className="block text-xs font-semibold tracking-wide text-[#1E1B18]"
                >
                  Age
                </label>
                <input
                  id="reader-age"
                  type="number"
                  required
                  min={5}
                  max={120}
                  inputMode="numeric"
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                  placeholder="e.g. 24"
                  className="mt-1.5 w-full rounded-md border border-[#B45309]/35 bg-[#FFFDF8] px-3 py-2 text-sm text-[#1E1B18] placeholder:text-[#1E1B18]/40 focus:border-[#B45309] focus:outline-none focus:ring-2 focus:ring-[#B45309]/20"
                />
              </div>
            </div>

            {/* Email Address */}
            <div>
              <label
                htmlFor="reader-email"
                className="block text-xs font-semibold tracking-wide text-[#1E1B18]"
              >
                Email Address
              </label>
              <input
                id="reader-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="your.email@example.com"
                className="mt-1.5 w-full rounded-md border border-[#B45309]/35 bg-[#FFFDF8] px-3 py-2 text-sm text-[#1E1B18] placeholder:text-[#1E1B18]/40 focus:border-[#B45309] focus:outline-none focus:ring-2 focus:ring-[#B45309]/20"
              />
            </div>

            {/* Split Phone Number */}
            <div>
              <label
                htmlFor="reader-phone"
                className="block text-xs font-semibold tracking-wide text-[#1E1B18]"
              >
                Phone Number
              </label>
              <div className="mt-1.5 flex overflow-hidden rounded-md border border-[#B45309]/35 bg-[#FFFDF8] focus-within:border-[#B45309] focus-within:ring-2 focus-within:ring-[#B45309]/20">
                <select
                  aria-label="Country code"
                  value={countryCode}
                  onChange={(e) => handleCountryChange(e.target.value)}
                  className="border-r border-[#B45309]/25 bg-[#F3ECE0]/60 px-2.5 py-2 text-sm font-medium text-[#1E1B18] focus:outline-none"
                >
                  {COUNTRY_CODES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} ({c.label})
                    </option>
                  ))}
                </select>
                <div className="relative flex flex-1 items-center">
                  <input
                    id="reader-phone"
                    type="tel"
                    required
                    inputMode="numeric"
                    value={phoneDigits}
                    onChange={(e) => handlePhoneChange(e.target.value)}
                    placeholder={selectedCountry.placeholder}
                    className="w-full bg-transparent px-3 py-2 pr-9 text-sm text-[#1E1B18] placeholder:text-[#1E1B18]/40 focus:outline-none"
                  />
                  {isPhoneValid && (
                    <span
                      title="Valid phone number"
                      className="pointer-events-none absolute right-2.5 flex items-center text-emerald-700"
                    >
                      <Check className="h-4 w-4 stroke-[2.5]" />
                    </span>
                  )}
                </div>
              </div>
              <p className="mt-1 text-[11px] text-[#1E1B18]/55">
                {selectedCountry.digits} digits required for{' '}
                {selectedCountry.label} ({phoneDigits.length}/
                {selectedCountry.digits})
              </p>
            </div>

            {/* Optional Note */}
            <div>
              <label
                htmlFor="reader-welcome-note"
                className="block text-xs font-semibold tracking-wide text-[#1E1B18]"
              >
                Any note you want to share with me (Optional)
              </label>
              <textarea
                id="reader-welcome-note"
                rows={2}
                value={welcomeNote}
                onChange={(e) => setWelcomeNote(e.target.value)}
                placeholder="Share a message, thought, or reading preference..."
                className="mt-1.5 w-full resize-none rounded-md border border-[#B45309]/35 bg-[#FFFDF8] px-3 py-2 text-sm text-[#1E1B18] placeholder:text-[#1E1B18]/40 focus:border-[#B45309] focus:outline-none focus:ring-2 focus:ring-[#B45309]/20"
              />
            </div>

            {formError && (
              <div className="rounded-md border border-[#991B1B]/30 bg-[#FFF1F0] px-3 py-2 text-xs text-[#991B1B]">
                {formError}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-md border border-[#B45309]/70 bg-[#1E1B18] px-4 py-3 font-serif text-sm font-medium tracking-wide text-[#E7BE73] shadow-sm ring-1 ring-inset ring-[#B45309]/35 transition-colors hover:bg-[#2A2520] disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin text-[#E7BE73]" />
                  <span>Entering Library...</span>
                </>
              ) : (
                <span>Submit and Access to Library</span>
              )}
            </button>

            <p className="text-center text-[11px] text-[#1E1B18]/55">
              Your details help keep our library personal and secure.
            </p>
          </form>
        </div>
      </div>
    </div>
  );
}

export function WriteToMeModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSent(false);
    const stored = getStoredReaderProfile();
    if (stored) {
      setName((prev) => prev || stored.full_name);
      setEmail((prev) => prev || stored.email);
    }
  }, [open]);

  if (!open) return null;

  async function handleSendFeedback(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    const trimmedName = name.trim();
    const normalizedEmail = email.trim().toLowerCase();
    const trimmedMessage = message.trim();

    if (!trimmedName) {
      setError('Please enter your name.');
      return;
    }
    if (!EMAIL_REGEX.test(normalizedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!trimmedMessage) {
      setError('Please write a message before sending.');
      return;
    }

    setSending(true);
    try {
      const supabase = getSupabaseClient();
      const { error: insertError } = await supabase.from('feedback').insert({
        name: trimmedName,
        email: normalizedEmail,
        message: trimmedMessage,
      });

      if (insertError) throw insertError;
      setMessage('');
      setSent(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to send your note right now.'
      );
    } finally {
      setSending(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#1E1B18]/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="write-to-me-title"
    >
      <div className="relative my-auto w-full max-w-[460px] rounded-lg border border-[#B45309]/45 bg-[#F8F4EA] p-2 shadow-[0_24px_60px_rgba(30,27,24,0.38)]">
        <div className="relative rounded-md border border-[#B45309]/45 px-6 pb-6 pt-7 sm:px-8">
          <CornerFlourish className="absolute left-1.5 top-1.5" />
          <CornerFlourish className="absolute right-1.5 top-1.5 rotate-90" />
          <CornerFlourish className="absolute bottom-1.5 left-1.5 -rotate-90" />
          <CornerFlourish className="absolute bottom-1.5 right-1.5 rotate-180" />

          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="absolute right-4 top-4 rounded-md p-1.5 text-[#1E1B18]/55 transition-colors hover:bg-[#1E1B18]/5 hover:text-[#1E1B18]"
          >
            <X className="h-4 w-4" />
          </button>

          <h2
            id="write-to-me-title"
            className="text-center font-serif text-2xl font-semibold tracking-tight text-[#1E1B18]"
          >
            Write to Me
          </h2>
          <GoldDivider />

          {/* Option 1: Write via Email App */}
          <div className="mt-4">
            <a
              href="mailto:gangulyrick9@gmail.com?subject=Note%20from%20Rick's%20Library"
              className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-[#B45309]/70 bg-[#1E1B18] px-4 py-2.5 font-serif text-sm font-medium tracking-wide text-[#E7BE73] shadow-sm ring-1 ring-inset ring-[#B45309]/35 transition-colors hover:bg-[#2A2520]"
            >
              <Mail className="h-4 w-4" />
              <span>Write via Email App (gangulyrick9@gmail.com)</span>
            </a>
          </div>

          <div className="my-4 flex items-center gap-3 text-[11px] uppercase tracking-[0.14em] text-[#7C2D12]/70">
            <span className="h-[1px] flex-1 bg-[#B45309]/25" />
            <span>or send quick note directly</span>
            <span className="h-[1px] flex-1 bg-[#B45309]/25" />
          </div>

          {/* Option 2: Send Quick Note Directly */}
          {sent ? (
            <div className="rounded-md border border-[#B45309]/35 bg-[#FFFDF8] p-5 text-center">
              <p className="font-serif text-base font-semibold text-[#1E1B18]">
                Thank you for your note!
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-[#1E1B18]/70">
                Your message has been delivered directly to Rick&apos;s Library.
                I truly appreciate hearing your thoughts.
              </p>
              <div className="mt-4 flex justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setSent(false)}
                  className="rounded-md border border-[#B45309]/40 bg-[#EFE4CC] px-3.5 py-1.5 text-xs font-medium text-[#1E1B18] hover:bg-[#E7D7B7]"
                >
                  Send Another Note
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-md bg-[#1E1B18] px-3.5 py-1.5 text-xs font-medium text-[#E7BE73]"
                >
                  Close
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSendFeedback} className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="feedback-name"
                    className="block text-xs font-semibold text-[#1E1B18]"
                  >
                    Your Name
                  </label>
                  <input
                    id="feedback-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your name"
                    className="mt-1 w-full rounded-md border border-[#B45309]/35 bg-[#FFFDF8] px-3 py-2 text-sm text-[#1E1B18] placeholder:text-[#1E1B18]/40 focus:border-[#B45309] focus:outline-none focus:ring-2 focus:ring-[#B45309]/20"
                  />
                </div>
                <div>
                  <label
                    htmlFor="feedback-email"
                    className="block text-xs font-semibold text-[#1E1B18]"
                  >
                    Email Address
                  </label>
                  <input
                    id="feedback-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="mt-1 w-full rounded-md border border-[#B45309]/35 bg-[#FFFDF8] px-3 py-2 text-sm text-[#1E1B18] placeholder:text-[#1E1B18]/40 focus:border-[#B45309] focus:outline-none focus:ring-2 focus:ring-[#B45309]/20"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="feedback-message"
                  className="block text-xs font-semibold text-[#1E1B18]"
                >
                  Your Message
                </label>
                <textarea
                  id="feedback-message"
                  required
                  rows={3}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Share feedback, a book request, or a personal note..."
                  className="mt-1 w-full resize-none rounded-md border border-[#B45309]/35 bg-[#FFFDF8] px-3 py-2 text-sm text-[#1E1B18] placeholder:text-[#1E1B18]/40 focus:border-[#B45309] focus:outline-none focus:ring-2 focus:ring-[#B45309]/20"
                />
              </div>

              {error && (
                <div className="rounded-md border border-[#991B1B]/30 bg-[#FFF1F0] px-3 py-2 text-xs text-[#991B1B]">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={sending}
                className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-[#B45309]/50 bg-[#7C2D12] px-4 py-2.5 text-sm font-medium text-[#F8F4EA] shadow-sm transition-colors hover:bg-[#66230E] disabled:opacity-60"
              >
                {sending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Sending Note...</span>
                  </>
                ) : (
                  <>
                    <Send className="h-3.5 w-3.5" />
                    <span>Send Quick Note</span>
                  </>
                )}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
