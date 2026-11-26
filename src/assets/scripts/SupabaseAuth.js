const SUPABASE_URL = 'https://fwgfwwifvbsiqnsvnesa.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZ3Z2Z3d2lmdmJzaXFuc3ZuZXNhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODkwMzg0MDQsImV4cCI6MjEwNDYxNDQwNH0.ofwbvF4wAseis-5toKlvQQhioqYOYnfyT2q_Qyv-ce8';

let supabaseClient = null;

function isSupabaseConfigured() {
    if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return false;
    if (SUPABASE_URL.includes('SEU-PROJETO') || SUPABASE_ANON_KEY.includes('SUA-CHAVE')) return false;
    if (!/^https:\/\/[a-z0-9]+\.supabase\.co\/?$/.test(SUPABASE_URL)) {
        console.warn('[Supabase] SUPABASE_URL inválida. Esperado: https://<ref>.supabase.co');
        return false;
    }
    return true;
}

function getSupabaseClient() {
    if (!isSupabaseConfigured()) return null;
    if (!supabaseClient) {
        supabaseClient = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    }
    return supabaseClient;
}
