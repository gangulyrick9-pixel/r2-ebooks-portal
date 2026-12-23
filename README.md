# Meridian Library — Next.js Static Export + Cloudflare R2 + Supabase

A static-exported Next.js (App Router) + Tailwind CSS digital library with a Cloudflare Worker upload backend for Cloudflare R2 and Supabase Auth/Database.

## Project Structure

- `src/app/page.tsx` — Public homepage (`/`) displaying books from Supabase with a **Read & Listen** modal (no admin links).
- `src/app/admin/page.tsx` — Private admin portal (`/admin`) with Email/Password login (no sign-up), R2 upload form, and book deletion.
- `src/lib/supabase.ts` — Typed Supabase browser client and `Book` interface.
- `next.config.mjs` — Configured with `output: 'export'` and `images: { unoptimized: true }`.
- `supabase/schema.sql` — `books` table and Row Level Security (RLS) policies.
- `worker/` — Cloudflare Worker (`wrangler.toml` + `src/index.ts`) with `/upload` `POST` endpoint bound to `EBOOKS_BUCKET`.

## 1. Supabase Setup

1. Run `supabase/schema.sql` in your Supabase SQL Editor.
2. Create your admin user in **Authentication → Users** (sign-up is disabled in the UI).

## 2. Cloudflare Worker (`/worker`)

1. Create an R2 bucket named `ebooks-bucket` and enable public access (or connect a custom domain) to get your `PUBLIC_R2_URL`.
2. Update `worker/wrangler.toml` with your `PUBLIC_R2_URL` and `SUPABASE_URL`.
3. Set your Supabase anon key secret:
   ```bash
   cd worker
   npm install
   npx wrangler secret put SUPABASE_ANON_KEY
   npx wrangler deploy
   ```

## 3. Next.js Static App

1. Copy `.env.local.example` to `.env.local` and fill in:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `NEXT_PUBLIC_UPLOAD_WORKER_URL`
2. Install dependencies and build the static export (`out/`):
   ```bash
   npm install
   npm run build
   ```
