// Pure run-record logic: building a run, the local (anonymous) run history,
// the import into an account, display names, leaderboard eligibility.
// No network and no React in here, so all of it is unit-tested.
import { summarize } from "./summary.js";
import { MAX_SCORE } from "./scoring.js";
import { TAXONOMY_VERSION } from "./config.js";

export const LOCAL_RUNS_KEY = "lqa_runs";
export const LOCAL_RUNS_CAP = 50;
export const NAME_MAX = 24;
export const MIN_VERIFIED_SECONDS = 10;

// One finished game as a storable record. Field names match the runs table.
export function buildRun({ score, history, durationSeconds, playedAt = new Date() }) {
  return {
    score,
    duration_seconds: Math.max(0, Math.round(durationSeconds)),
    category_stats: summarize(history),
    taxonomy_version: TAXONOMY_VERSION,
    played_at: playedAt.toISOString(),
  };
}

function isStorableRun(r) {
  return Boolean(r)
    && Number.isInteger(r.score) && r.score >= 0 && r.score <= MAX_SCORE
    && typeof r.taxonomy_version === "string" && r.taxonomy_version.length > 0 && r.taxonomy_version.length <= 32
    && typeof r.played_at === "string" && !Number.isNaN(Date.parse(r.played_at));
}

export function loadLocalRuns(storage) {
  try {
    const parsed = JSON.parse(storage.getItem(LOCAL_RUNS_KEY) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    console.warn("Could not read local runs:", e);
    return [];
  }
}

export function appendLocalRun(storage, run) {
  const runs = [...loadLocalRuns(storage), run].slice(-LOCAL_RUNS_CAP);
  try {
    storage.setItem(LOCAL_RUNS_KEY, JSON.stringify(runs));
  } catch (e) {
    console.warn("Could not save local run:", e);
  }
  return runs;
}

export function clearLocalRuns(storage) {
  try {
    storage.removeItem(LOCAL_RUNS_KEY);
  } catch (e) {
    console.warn("Could not clear local runs:", e);
  }
}

// Local runs become account history. They were played without a session, so
// they are always imported unverified, whatever the stored record claims.
export function migrationRows(localRuns) {
  return localRuns.filter(isStorableRun).map(r => ({
    score: r.score,
    duration_seconds: Number.isInteger(r.duration_seconds) && r.duration_seconds >= 0 ? r.duration_seconds : null,
    category_stats: r.category_stats && typeof r.category_stats === "object" ? r.category_stats : {},
    taxonomy_version: r.taxonomy_version,
    played_at: r.played_at,
    verified: false,
  }));
}

// A run played while signed in. Too-fast runs are stored but not verified,
// which mirrors the database constraint instead of tripping it.
export function verifiedRow(run) {
  return { ...run, verified: run.duration_seconds >= MIN_VERIFIED_SECONDS };
}

export function isLeaderboardEligible(run, taxonomyVersion = TAXONOMY_VERSION) {
  return Boolean(run) && run.verified === true && run.taxonomy_version === taxonomyVersion;
}

export function sanitizeDisplayName(input) {
  return String(input ?? "").replace(/\s+/g, " ").trim().slice(0, NAME_MAX).trim();
}

// Prefill for the display-name prompt: the GitHub handle, then the profile
// name. Never the email address.
export function displayNameFallback(user) {
  const meta = user?.user_metadata ?? {};
  for (const candidate of [meta.user_name, meta.preferred_username, meta.name, meta.full_name]) {
    const clean = sanitizeDisplayName(candidate);
    if (clean && !clean.includes("@")) return clean;
  }
  return "Player";
}

export function importNotice(count) {
  if (count <= 0) return "";
  const runs = count === 1 ? "1 earlier run" : `${count} earlier runs`;
  return `Imported ${runs} from this browser into your history. Only runs played while signed in count for the leaderboard.`;
}
