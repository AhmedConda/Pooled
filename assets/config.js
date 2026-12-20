// Pooled accounts: your Supabase project. Leave the URL empty to turn accounts off.
//
// Both values are meant to be public: they are in every visitor's browser. What protects each user's
// analyses is the row-level security in supabase/schema.sql, not secrecy of this key.
// Use the "Publishable" key (sb_publishable_…) or the legacy "anon" key, from
// Supabase › Project Settings › API Keys. NEVER put the "Secret" or "service_role" key here.
export const SUPABASE_URL = 'https://oymkrqhxyznjfiyuolie.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_2FttLdWjQfxNe2DguoeyWQ_90jlC00L';

// Show "Continue with Google" only after Google is set up under Supabase › Authentication › Sign In / Providers.
export const GOOGLE_SIGN_IN = true;
