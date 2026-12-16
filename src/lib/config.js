// Shared-leaderboard backend. Both values are public by design: the anon key
// only grants what the row-level security policies in
// supabase/migrations/0001_shared_leaderboard.sql allow.
//
// Leave both empty and the game runs exactly as before: browser only, local
// leaderboard, no sign-in link, no network requests.
const env = import.meta.env ?? {};

export const SUPABASE_URL = env.VITE_SUPABASE_URL || "";
export const SUPABASE_ANON_KEY = env.VITE_SUPABASE_ANON_KEY || "";

export const backendConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

// Stamped on every run. Bump it whenever categories, severities or scoring
// change, because scores across versions are not comparable.
//   1 = five MQM categories (before July 2026)
//   2 = Accuracy / Language
export const TAXONOMY_VERSION = "2";
