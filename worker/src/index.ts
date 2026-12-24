import { Communicate } from 'edge-tts-universal/webworker';

export interface Env {
  EBOOKS_BUCKET: R2Bucket;
  PUBLIC_R2_URL: string;
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY?: string;
  ADMIN_EMAIL?: string;
  ALLOWED_ORIGIN?: string;
}

interface SupabaseUser {
  id: string;
  email?: string;
  role?: string;
}

const ALLOWED_COVER_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
]);

const ALLOWED_BOOK_TYPES = new Set([
  'application/pdf',
  'application/epub+zip',
]);

const GRADIO_SPACE_BASE = 'https://tonyassi-voice-clone.hf.space';
const RICK_REF_CANDIDATES: Array<{ key: string; mime: string }> = [
  { key: 'rick-voice.wav', mime: 'audio/wav' },
  { key: 'rick-voice.mp3', mime: 'audio/mpeg' },
  { key: 'rick-voice.m4a', mime: 'audio/mp4' },
];

function getCorsHeaders(request: Request, env: Env): HeadersInit {
  const origin = request.headers.get('Origin') || '*';
  const allowedOrigin = env.ALLOWED_ORIGIN || origin;

  return {
    'Access-Control-Allow-Origin': allowedOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Expose-Headers': 'X-Cache',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function getTtsCorsHeaders(): HeadersInit {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Expose-Headers': 'X-Cache',
    'Access-Control-Max-Age': '86400',
  };
}

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  corsHeaders: HeadersInit
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...corsHeaders,
    },
  });
}

function sanitizeFilename(name: string, fallback: string): string {
  const cleaned = name
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return cleaned || fallback;
}

function isFormFile(entry: unknown): entry is File {
  return (
    entry !== null &&
    typeof entry === 'object' &&
    'arrayBuffer' in entry &&
    typeof (entry as File).arrayBuffer === 'function'
  );
}

function isAllowedCover(file: File): boolean {
  if (ALLOWED_COVER_TYPES.has(file.type)) return true;
  return /\.(jpe?g|png|webp|avif)$/i.test(file.name);
}

function isAllowedBook(file: File): boolean {
  if (ALLOWED_BOOK_TYPES.has(file.type)) return true;
  return /\.(pdf|epub)$/i.test(file.name);
}

function inferBookContentType(file: File): string {
  if (file.type) return file.type;
  if (/\.epub$/i.test(file.name)) return 'application/epub+zip';
  return 'application/pdf';
}

function inferCoverContentType(file: File): string {
  if (file.type) return file.type;
  if (/\.png$/i.test(file.name)) return 'image/png';
  if (/\.webp$/i.test(file.name)) return 'image/webp';
  if (/\.avif$/i.test(file.name)) return 'image/avif';
  return 'image/jpeg';
}

async function verifySupabaseJwt(
  token: string,
  env: Env
): Promise<{ user: SupabaseUser | null; error?: string }> {
  const supabaseUrl = env.SUPABASE_URL?.replace(/\/+$/, '');
  if (!supabaseUrl) {
    return { user: null, error: 'SUPABASE_URL is not configured on the worker' };
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
  };
  if (env.SUPABASE_ANON_KEY) {
    headers['apikey'] = env.SUPABASE_ANON_KEY;
  }

  const authRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
    method: 'GET',
    headers,
  });

  if (!authRes.ok) {
    return { user: null, error: 'Invalid or expired Supabase session token' };
  }

  const user = (await authRes.json()) as SupabaseUser;
  if (!user?.id) {
    return { user: null, error: 'Unable to verify Supabase user' };
  }

  if (
    env.ADMIN_EMAIL &&
    user.email?.toLowerCase() !== env.ADMIN_EMAIL.toLowerCase()
  ) {
    return { user: null, error: 'Forbidden: account is not authorized as admin' };
  }

  return { user };
}

const ALLOWED_TTS_VOICES = new Set([
  'rick-author',
  'en-IN-NeerjaNeural',
  'en-IN-PrabhatNeural',
  'en-IN-KavyaNeural',
]);

function normalizeTtsRate(rate: unknown): string {
  if (typeof rate === 'string' && /^[+-]\d{1,3}%$/.test(rate.trim())) {
    return rate.trim();
  }
  if (typeof rate === 'number' && Number.isFinite(rate)) {
    const pct = Math.max(-50, Math.min(100, Math.round((rate - 1) * 100)));
    return `${pct >= 0 ? '+' : ''}${pct}%`;
  }
  return '+0%';
}

async function sha256Hex(input: string): Promise<string> {
  const encoded = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function synthesizeEdgeTts(
  text: string,
  voice: string,
  rate: string,
  corsHeaders: HeadersInit,
  xCacheHeader?: string
): Promise<Response> {
  const communicate = new Communicate(text, { voice, rate });
  const chunks: Uint8Array[] = [];
  let totalLength = 0;

  for await (const chunk of communicate.stream()) {
    if (chunk.type === 'audio' && chunk.data) {
      chunks.push(chunk.data);
      totalLength += chunk.data.byteLength;
    }
  }

  if (totalLength === 0) {
    return jsonResponse(
      { error: 'No audio returned from Edge TTS service' },
      502,
      corsHeaders
    );
  }

  const combined = new Uint8Array(totalLength);
  let offset = 0;
  for (const part of chunks) {
    combined.set(part, offset);
    offset += part.byteLength;
  }

  const headers: Record<string, string> = {
    'Content-Type': 'audio/mpeg',
    'Cache-Control': 'public, max-age=86400',
    ...(corsHeaders as Record<string, string>),
  };
  if (xCacheHeader) {
    headers['X-Cache'] = xCacheHeader;
  }

  return new Response(combined, {
    status: 200,
    headers,
  });
}

async function loadRickReferenceAudio(
  env: Env
): Promise<{ bytes: ArrayBuffer; key: string; mime: string } | null> {
  for (const candidate of RICK_REF_CANDIDATES) {
    const obj = await env.EBOOKS_BUCKET.get(candidate.key);
    if (obj) {
      return {
        bytes: await obj.arrayBuffer(),
        key: candidate.key,
        mime: obj.httpMetadata?.contentType || candidate.mime,
      };
    }
  }
  return null;
}

async function cloneWithGradioSpace(
  text: string,
  refAudio: { bytes: ArrayBuffer; key: string; mime: string },
  timeoutMs = 15000
): Promise<{ bytes: ArrayBuffer; contentType: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    // 1. Upload reference audio file to Gradio Space
    const formData = new FormData();
    formData.append(
      'files',
      new File([refAudio.bytes], refAudio.key, { type: refAudio.mime })
    );

    let uploadRes = await fetch(`${GRADIO_SPACE_BASE}/gradio_api/upload`, {
      method: 'POST',
      body: formData,
      signal: controller.signal,
    });
    if (uploadRes.status === 404) {
      uploadRes = await fetch(`${GRADIO_SPACE_BASE}/upload`, {
        method: 'POST',
        body: formData,
        signal: controller.signal,
      });
    }
    if (!uploadRes.ok) {
      throw new Error(`Gradio upload failed (${uploadRes.status})`);
    }

    const uploadedPaths = (await uploadRes.json()) as string[];
    const serverPath = uploadedPaths?.[0];
    if (!serverPath) {
      throw new Error('Gradio upload returned no file path');
    }

    // 2. Enqueue prediction on /gradio_api/call/clone (fallback to /gradio_api/call/predict or /call/predict)
    const callPayload = JSON.stringify({
      data: [
        text,
        {
          path: serverPath,
          orig_name: refAudio.key,
          mime_type: refAudio.mime,
          meta: { _type: 'gradio.FileData' },
        },
      ],
    });

    const callCandidates = [
      `${GRADIO_SPACE_BASE}/gradio_api/call/clone`,
      `${GRADIO_SPACE_BASE}/call/clone`,
      `${GRADIO_SPACE_BASE}/gradio_api/call/predict`,
      `${GRADIO_SPACE_BASE}/call/predict`,
    ];

    let callUrlUsed = '';
    let eventId = '';
    for (const candidateUrl of callCandidates) {
      const res = await fetch(candidateUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: callPayload,
        signal: controller.signal,
      });
      if (res.status === 404) continue;
      if (!res.ok) {
        throw new Error(`Gradio call failed (${res.status})`);
      }
      const parsed = (await res.json()) as { event_id?: string };
      if (!parsed?.event_id) {
        throw new Error('Gradio call returned no event_id');
      }
      callUrlUsed = candidateUrl;
      eventId = parsed.event_id;
      break;
    }

    if (!eventId || !callUrlUsed) {
      throw new Error('Gradio Space predict endpoint unavailable');
    }

    // 3. Stream SSE result from /call/<endpoint>/<event_id>
    const sseRes = await fetch(`${callUrlUsed}/${eventId}`, {
      method: 'GET',
      signal: controller.signal,
    });
    if (!sseRes.ok) {
      throw new Error(`Gradio SSE failed (${sseRes.status})`);
    }

    const sseText = await sseRes.text();
    const lines = sseText.split(/\r?\n/);
    let currentEvent = '';
    let completeDataRaw: string | null = null;
    let errorDataRaw: string | null = null;

    for (const line of lines) {
      if (line.startsWith('event:')) {
        currentEvent = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        const payload = line.slice(5).trim();
        if (currentEvent === 'complete') {
          completeDataRaw = payload;
        } else if (currentEvent === 'error') {
          errorDataRaw = payload;
        }
      }
    }

    if (errorDataRaw) {
      throw new Error(`Gradio Space error: ${errorDataRaw}`);
    }
    if (!completeDataRaw) {
      throw new Error('Gradio Space did not return complete event');
    }

    const completeArr = JSON.parse(completeDataRaw) as Array<
      | string
      | {
          url?: string;
          path?: string;
          mime_type?: string;
        }
    >;
    const firstOutput = completeArr?.[0];
    if (!firstOutput) {
      throw new Error('Gradio Space returned empty output');
    }

    let outputUrl = '';
    let outputMime = 'audio/wav';
    if (typeof firstOutput === 'string') {
      outputUrl = firstOutput.startsWith('http')
        ? firstOutput
        : `${GRADIO_SPACE_BASE}/gradio_api/file=${firstOutput}`;
    } else {
      outputMime = firstOutput.mime_type || 'audio/wav';
      if (firstOutput.url) {
        outputUrl = firstOutput.url.startsWith('http')
          ? firstOutput.url
          : `${GRADIO_SPACE_BASE}${firstOutput.url}`;
      } else if (firstOutput.path) {
        outputUrl = `${GRADIO_SPACE_BASE}/gradio_api/file=${firstOutput.path}`;
      }
    }

    if (!outputUrl) {
      throw new Error('Gradio output missing audio URL');
    }

    // 4. Download cloned audio bytes
    const audioRes = await fetch(outputUrl, { signal: controller.signal });
    if (!audioRes.ok) {
      throw new Error(`Failed to fetch cloned audio (${audioRes.status})`);
    }

    const contentType =
      audioRes.headers.get('Content-Type') || outputMime || 'audio/wav';
    const bytes = await audioRes.arrayBuffer();
    if (bytes.byteLength === 0) {
      throw new Error('Gradio returned empty audio file');
    }

    return { bytes, contentType };
  } finally {
    clearTimeout(timer);
  }
}

async function handleTtsRequest(request: Request, env: Env): Promise<Response> {
  const ttsCors = getTtsCorsHeaders();

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: ttsCors });
  }

  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405, ttsCors);
  }

  let body: {
    text?: unknown;
    voice?: unknown;
    rate?: unknown;
    skipFallback?: unknown;
  };
  try {
    body = (await request.json()) as {
      text?: unknown;
      voice?: unknown;
      rate?: unknown;
      skipFallback?: unknown;
    };
  } catch {
    return jsonResponse({ error: 'Invalid JSON body' }, 400, ttsCors);
  }

  const normalizedText =
    typeof body.text === 'string' ? body.text.replace(/\s+/g, ' ').trim() : '';
  if (!normalizedText) {
    return jsonResponse(
      { error: 'Non-empty "text" field is required' },
      400,
      ttsCors
    );
  }
  if (normalizedText.length > 2500) {
    return jsonResponse(
      { error: '"text" exceeds 2500 character limit' },
      400,
      ttsCors
    );
  }

  const requestedVoice =
    typeof body.voice === 'string' ? body.voice.trim() : 'en-IN-NeerjaNeural';
  const voice = ALLOWED_TTS_VOICES.has(requestedVoice)
    ? requestedVoice
    : 'en-IN-NeerjaNeural';
  const rate = normalizeTtsRate(body.rate);
  const skipFallback = body.skipFallback === true;

  if (voice === 'rick-author') {
    const hash = await sha256Hex(normalizedText);
    const cacheKey = `tts-cache/rick/${hash}.wav`;

    // 1. Check permanent R2 cache first
    const cached = await env.EBOOKS_BUCKET.get(cacheKey);
    if (cached) {
      return new Response(cached.body, {
        status: 200,
        headers: {
          'Content-Type': cached.httpMetadata?.contentType || 'audio/wav',
          'Cache-Control': 'public, max-age=31536000, immutable',
          'X-Cache': 'HIT',
          ...ttsCors,
        },
      });
    }

    // 2. Clone via tonyassi/voice-clone Gradio Space using R2 reference audio
    try {
      const refAudio = await loadRickReferenceAudio(env);
      if (!refAudio) {
        throw new Error(
          'Reference audio (rick-voice.wav / .mp3 / .m4a) not found in R2'
        );
      }

      const cloned = await cloneWithGradioSpace(normalizedText, refAudio, 15000);

      // Persist permanently in R2
      await env.EBOOKS_BUCKET.put(cacheKey, cloned.bytes, {
        httpMetadata: {
          contentType: cloned.contentType,
          cacheControl: 'public, max-age=31536000, immutable',
        },
      });

      return new Response(cloned.bytes, {
        status: 200,
        headers: {
          'Content-Type': cloned.contentType,
          'Cache-Control': 'public, max-age=31536000, immutable',
          'X-Cache': 'MISS',
          ...ttsCors,
        },
      });
    } catch (err) {
      const reason =
        err instanceof Error ? err.message : 'Voice cloning service failed';
      if (skipFallback) {
        return jsonResponse({ error: reason }, 502, ttsCors);
      }
      // Graceful fallback to Edge-TTS en-IN-PrabhatNeural
      try {
        return await synthesizeEdgeTts(
          normalizedText,
          'en-IN-PrabhatNeural',
          rate,
          ttsCors,
          'FALLBACK'
        );
      } catch (fallbackErr) {
        return jsonResponse(
          {
            error:
              fallbackErr instanceof Error
                ? `Fallback TTS failed: ${fallbackErr.message}`
                : reason,
          },
          502,
          ttsCors
        );
      }
    }
  }

  try {
    return await synthesizeEdgeTts(normalizedText, voice, rate, ttsCors);
  } catch (err) {
    return jsonResponse(
      {
        error:
          err instanceof Error
            ? `Edge TTS synthesis failed: ${err.message}`
            : 'Edge TTS synthesis failed',
      },
      502,
      ttsCors
    );
  }
}

function extractObjectKey(url: URL): string | null {
  const keyParam = url.searchParams.get('key');
  if (keyParam) {
    const cleaned = decodeURIComponent(keyParam).replace(/^\/+/, '').trim();
    if (!cleaned || cleaned.includes('..')) return null;
    return cleaned;
  }

  const fullUrlParam = url.searchParams.get('url');
  if (fullUrlParam) {
    try {
      const parsed = new URL(fullUrlParam);
      const cleaned = decodeURIComponent(parsed.pathname)
        .replace(/^\/+/, '')
        .trim();
      if (!cleaned || cleaned.includes('..')) return null;
      return cleaned;
    } catch {
      return null;
    }
  }

  return null;
}

function inferStreamContentType(key: string, stored?: string): string {
  if (stored) return stored;
  if (/\.epub$/i.test(key)) return 'application/epub+zip';
  if (/\.pdf$/i.test(key)) return 'application/pdf';
  if (/\.png$/i.test(key)) return 'image/png';
  if (/\.webp$/i.test(key)) return 'image/webp';
  if (/\.avif$/i.test(key)) return 'image/avif';
  if (/\.jpe?g$/i.test(key)) return 'image/jpeg';
  return 'application/octet-stream';
}

async function handleFileStreamRequest(
  request: Request,
  url: URL,
  env: Env
): Promise<Response> {
  const publicCors: HeadersInit = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Range, Content-Type',
    'Access-Control-Max-Age': '86400',
  };

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: publicCors });
  }

  if (request.method !== 'GET') {
    return jsonResponse({ error: 'Method not allowed' }, 405, publicCors);
  }

  const key = extractObjectKey(url);
  if (!key) {
    return jsonResponse(
      { error: 'Missing or invalid "key" or "url" query parameter' },
      400,
      publicCors
    );
  }

  const obj = await env.EBOOKS_BUCKET.get(key);
  if (!obj) {
    return jsonResponse({ error: 'File not found in R2' }, 404, publicCors);
  }

  const contentType = inferStreamContentType(
    key,
    obj.httpMetadata?.contentType
  );

  return new Response(obj.body, {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Cache-Control': 'public, max-age=86400',
      ETag: obj.httpEtag,
      ...publicCors,
    },
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const corsHeaders = getCorsHeaders(request, env);
    const url = new URL(request.url);

    if (url.pathname === '/file') {
      return handleFileStreamRequest(request, url, env);
    }

    if (url.pathname === '/tts') {
      return handleTtsRequest(request, env);
    }

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    if (url.pathname !== '/upload') {
      return jsonResponse({ error: 'Not found' }, 404, corsHeaders);
    }

    if (request.method !== 'POST') {
      return jsonResponse({ error: 'Method not allowed' }, 405, corsHeaders);
    }

    const authHeader = request.headers.get('Authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return jsonResponse(
        { error: 'Missing or malformed Authorization header' },
        401,
        corsHeaders
      );
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      return jsonResponse({ error: 'Empty bearer token' }, 401, corsHeaders);
    }

    const { user, error: authError } = await verifySupabaseJwt(token, env);
    if (!user) {
      const status = authError?.startsWith('Forbidden') ? 403 : 401;
      return jsonResponse({ error: authError || 'Unauthorized' }, status, corsHeaders);
    }

    const contentType = request.headers.get('Content-Type') || '';
    if (!contentType.includes('multipart/form-data')) {
      return jsonResponse(
        { error: 'Expected multipart/form-data request body' },
        400,
        corsHeaders
      );
    }

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return jsonResponse({ error: 'Invalid multipart form data' }, 400, corsHeaders);
    }

    const coverEntry = formData.get('cover');
    const bookEntry = formData.get('book');

    if (!isFormFile(coverEntry) || coverEntry.size === 0) {
      return jsonResponse(
        { error: 'A non-empty "cover" image file is required' },
        400,
        corsHeaders
      );
    }

    if (!isFormFile(bookEntry) || bookEntry.size === 0) {
      return jsonResponse(
        { error: 'A non-empty "book" PDF/EPUB file is required' },
        400,
        corsHeaders
      );
    }

    if (!isAllowedCover(coverEntry)) {
      return jsonResponse(
        { error: 'Cover must be a JPEG, PNG, WebP, or AVIF image' },
        400,
        corsHeaders
      );
    }

    if (!isAllowedBook(bookEntry)) {
      return jsonResponse(
        { error: 'Book file must be a PDF or EPUB' },
        400,
        corsHeaders
      );
    }

    const publicBaseUrl = env.PUBLIC_R2_URL?.replace(/\/+$/, '');
    if (!publicBaseUrl) {
      return jsonResponse(
        { error: 'PUBLIC_R2_URL is not configured on the worker' },
        500,
        corsHeaders
      );
    }

    const coverKey = `covers/${crypto.randomUUID()}-${sanitizeFilename(
      coverEntry.name,
      'cover.jpg'
    )}`;
    const bookKey = `books/${crypto.randomUUID()}-${sanitizeFilename(
      bookEntry.name,
      'ebook.pdf'
    )}`;

    await Promise.all([
      env.EBOOKS_BUCKET.put(coverKey, await coverEntry.arrayBuffer(), {
        httpMetadata: {
          contentType: inferCoverContentType(coverEntry),
          cacheControl: 'public, max-age=31536000, immutable',
        },
        customMetadata: {
          uploadedBy: user.id,
        },
      }),
      env.EBOOKS_BUCKET.put(bookKey, await bookEntry.arrayBuffer(), {
        httpMetadata: {
          contentType: inferBookContentType(bookEntry),
          cacheControl: 'public, max-age=31536000, immutable',
        },
        customMetadata: {
          uploadedBy: user.id,
        },
      }),
    ]);

    return jsonResponse(
      {
        coverUrl: `${publicBaseUrl}/${coverKey}`,
        bookUrl: `${publicBaseUrl}/${bookKey}`,
        coverKey,
        bookKey,
      },
      200,
      corsHeaders
    );
  },
};
