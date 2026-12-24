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

-- Registered Readers (Welcome Gate)
create table if not exists public.readers (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  age integer not null check (age >= 5 and age <= 120),
  email text not null unique,
  phone text not null,
  welcome_note text,
  created_at timestamptz not null default now()
);

alter table public.readers enable row level security;

create policy "Anyone can register as reader"
  on public.readers
  for insert
  to anon, authenticated
  with check (true);

create policy "Authenticated admin can view readers"
  on public.readers
  for select
  to authenticated
  using (true);

create policy "Authenticated admin can delete readers"
  on public.readers
  for delete
  to authenticated
  using (true);

-- Reader Feedback Messages ("Write to Me")
create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null,
  message text not null,
  created_at timestamptz not null default now()
);

alter table public.feedback enable row level security;

create policy "Anyone can submit feedback"
  on public.feedback
  for insert
  to anon, authenticated
  with check (true);

create policy "Authenticated admin can view feedback"
  on public.feedback
  for select
  to authenticated
  using (true);

create policy "Authenticated admin can delete feedback"
  on public.feedback
  for delete
  to authenticated
  using (true);
