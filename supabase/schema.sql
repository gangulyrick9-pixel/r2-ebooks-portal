-- Run this in your Supabase SQL Editor

create table if not exists public.books (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  author text not null,
  cover_url text not null,
  book_url text not null,
  storage_provider text not null default 'r2-primary',
  created_at timestamptz not null default now()
);

alter table public.books enable row level security;

-- Public read access for the homepage
create policy "Public can view books"
  on public.books
  for select
  to anon, authenticated
  using (true);

-- Authenticated admin access for inserting books
create policy "Authenticated users can insert books"
  on public.books
  for insert
  to authenticated
  with check (true);

-- Authenticated admin access for deleting books
create policy "Authenticated users can delete books"
  on public.books
  for delete
  to authenticated
  using (true);
