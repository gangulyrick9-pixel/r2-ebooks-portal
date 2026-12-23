import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export interface Book {
  id: string;
  title: string;
  author: string;
  cover_url: string;
  book_url: string;
  storage_provider: string;
  created_at: string;
}

const DEFAULT_SUPABASE_URL = 'https://fwymgfdnlffhafgprmfi.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY =
  'sb_publishable_4KzMzl_scLzFLZ2XWUKL3A_iOlpr_kH';

const supabaseUrl =
  process.env.NEXT_PUBLIC_SUPABASE_URL || DEFAULT_SUPABASE_URL;
const supabaseAnonKey =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || DEFAULT_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

let client: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient {
  if (!client) {
    client = createClient(supabaseUrl, supabaseAnonKey);
  }
  return client;
}
