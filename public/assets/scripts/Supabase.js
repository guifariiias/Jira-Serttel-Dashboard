const SUPABASE_URL = 'https://fwgfwwifvbsiqnsvnesa.supabase.co',
  SUPABASE_ANON_KEY =
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZ3Z2Z3d2lmdmJzaXFuc3ZuZXNhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODkwMzg0MDQsImV4cCI6MjEwNDYxNDQwNH0.ofwbvF4wAseis-5toKlvQQhioqYOYnfyT2q_Qyv-ce8';
let supabaseClient = null;

function isSupabaseConfigured() {
  if (!/^https:\/\/[a-z0-9]+\.supabase\.co\/?$/.test(SUPABASE_URL)) {
    console.warn('[Supabase] URL inválida.');
    return false;
  }

  return Boolean(
    SUPABASE_ANON_KEY &&
    !SUPABASE_ANON_KEY.includes('SUA-CHAVE') &&
    !SUPABASE_URL.includes('SEU-PROJETO')
  );
}

function getSupabaseClient() {
  if (!isSupabaseConfigured() || typeof supabase === 'undefined') {
    return null;
  }

  if (!supabaseClient) {
    supabaseClient = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        autoRefreshToken: true,
        persistSession: true
      }
    });
  }

  return supabaseClient;
}
