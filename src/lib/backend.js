// The only file that talks to Supabase. Loaded on demand (see useAccount.js),
// and only when config.js holds a project URL and anon key.
// Every function throws on failure; callers fall back to localStorage.
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL, SUPABASE_ANON_KEY, TAXONOMY_VERSION } from "./config.js";

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

function unwrap({ data, error }) {
  if (error) throw error;
  return data;
}

// Public: best verified run per player for the current taxonomy version.
export async function fetchLeaderboard(limit = 10) {
  const rows = unwrap(await supabase
    .from("leaderboard")
    .select("display_name, score, played_at")
    .eq("taxonomy_version", TAXONOMY_VERSION)
    .order("score", { ascending: false })
    .order("played_at", { ascending: true })
    .limit(limit));
  return rows.map(r => ({ name: r.display_name, score: r.score }));
}

// Calls back with the signed-in user (or null) now and on every change.
export function onAuthChange(callback) {
  const { data } = supabase.auth.onAuthStateChange((_event, session) => callback(session?.user ?? null));
  return () => data.subscription.unsubscribe();
}

export async function signInWithGitHub() {
  unwrap(await supabase.auth.signInWithOAuth({
    provider: "github",
    options: { redirectTo: window.location.origin },
  }));
}

export async function signOut() {
  unwrap(await supabase.auth.signOut());
}

export async function fetchProfile(userId) {
  return unwrap(await supabase.from("profiles").select("id, display_name").eq("id", userId).maybeSingle());
}

export async function saveProfile(userId, displayName) {
  return unwrap(await supabase
    .from("profiles")
    .upsert({ id: userId, display_name: displayName })
    .select("id, display_name")
    .single());
}

// user_id is filled in by the database from the session (default auth.uid()).
export async function insertRuns(rows) {
  if (rows.length === 0) return;
  unwrap(await supabase.from("runs").insert(rows));
}

export async function fetchMyRuns(limit = 10) {
  return unwrap(await supabase
    .from("runs")
    .select("id, score, played_at, verified, taxonomy_version")
    .order("played_at", { ascending: false })
    .limit(limit));
}

// Removes the sign-in record, the display name and every run, then clears the
// local session.
export async function deleteAccount() {
  unwrap(await supabase.rpc("delete_my_account"));
  await supabase.auth.signOut({ scope: "local" });
}
