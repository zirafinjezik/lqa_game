import { describe, it, expect, beforeEach } from "vitest";
import {
  buildRun, loadLocalRuns, appendLocalRun, clearLocalRuns, migrationRows, verifiedRow,
  isLeaderboardEligible, sanitizeDisplayName, displayNameFallback, importNotice,
  LOCAL_RUNS_KEY, LOCAL_RUNS_CAP, NAME_MAX,
} from "./runs.js";
import { TAXONOMY_VERSION } from "./config.js";

function fakeStorage() {
  const data = new Map();
  return {
    getItem: k => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => { data.set(k, String(v)); },
    removeItem: k => { data.delete(k); },
  };
}

const history = [
  { seg: { hasError: true, category: "Accuracy", severity: "Critical" }, answer: { verdict: "error", category: "Accuracy", severity: "Critical" }, points: 110, timedOut: false },
  { seg: { hasError: false }, answer: { verdict: "pass" }, points: 90, timedOut: false },
];
const run = (over = {}) => ({ ...buildRun({ score: 200, history, durationSeconds: 61.4, playedAt: new Date("2026-12-16T10:00:00Z") }), ...over });

describe("buildRun", () => {
  it("stamps the taxonomy version and rounds the duration", () => {
    const r = run();
    expect(r.taxonomy_version).toBe(TAXONOMY_VERSION);
    expect(r.duration_seconds).toBe(61);
    expect(r.played_at).toBe("2026-12-16T10:00:00.000Z");
  });

  it("carries the per-category counts", () => {
    expect(run().category_stats).toEqual({
      categories: { Accuracy: { total: 1, caught: 1, catRight: 1, sevRight: 1 } },
      clean: { total: 1, passed: 1, overFlagged: 0 },
    });
  });
});

describe("local run history", () => {
  let storage;
  beforeEach(() => { storage = fakeStorage(); });

  it("appends and reloads runs", () => {
    appendLocalRun(storage, run({ score: 100 }));
    appendLocalRun(storage, run({ score: 300 }));
    expect(loadLocalRuns(storage).map(r => r.score)).toEqual([100, 300]);
  });

  it("keeps only the most recent runs", () => {
    for (let i = 0; i < LOCAL_RUNS_CAP + 5; i++) appendLocalRun(storage, run({ score: i }));
    const runs = loadLocalRuns(storage);
    expect(runs).toHaveLength(LOCAL_RUNS_CAP);
    expect(runs.at(-1).score).toBe(LOCAL_RUNS_CAP + 4);
  });

  it("survives corrupt or non-array data", () => {
    storage.setItem(LOCAL_RUNS_KEY, "{not json");
    expect(loadLocalRuns(storage)).toEqual([]);
    storage.setItem(LOCAL_RUNS_KEY, '{"score":1}');
    expect(loadLocalRuns(storage)).toEqual([]);
  });

  it("clears", () => {
    appendLocalRun(storage, run());
    clearLocalRuns(storage);
    expect(loadLocalRuns(storage)).toEqual([]);
  });
});

describe("migration of local runs into an account", () => {
  it("imports every local run as unverified", () => {
    const rows = migrationRows([run({ score: 100 }), run({ score: 300 })]);
    expect(rows.map(r => r.score)).toEqual([100, 300]);
    expect(rows.every(r => r.verified === false)).toBe(true);
  });

  it("ignores a verified flag planted in localStorage", () => {
    expect(migrationRows([run({ verified: true })])[0].verified).toBe(false);
  });

  it("keeps the taxonomy version the run was played under", () => {
    expect(migrationRows([run({ taxonomy_version: "1" })])[0].taxonomy_version).toBe("1");
  });

  it("drops records the database would reject", () => {
    const rows = migrationRows([
      run({ score: 99999 }), run({ score: -1 }), run({ score: 12.5 }), run({ taxonomy_version: "" }),
      run({ played_at: "yesterday-ish" }), null, "junk", run({ score: 250 }),
    ]);
    expect(rows.map(r => r.score)).toEqual([250]);
  });

  it("never sends a user id or extra fields", () => {
    const [row] = migrationRows([run({ user_id: "someone-else", id: "x" })]);
    expect(Object.keys(row).sort()).toEqual(["category_stats", "duration_seconds", "played_at", "score", "taxonomy_version", "verified"]);
  });
});

describe("leaderboard eligibility", () => {
  it("a run played signed in is verified", () => {
    expect(verifiedRow(run()).verified).toBe(true);
  });

  it("an implausibly fast run is stored unverified", () => {
    expect(verifiedRow(run({ duration_seconds: 4 })).verified).toBe(false);
  });

  it("only verified runs of the current taxonomy are eligible", () => {
    expect(isLeaderboardEligible(verifiedRow(run()))).toBe(true);
    expect(isLeaderboardEligible(migrationRows([run()])[0])).toBe(false);
    expect(isLeaderboardEligible(verifiedRow(run({ taxonomy_version: "1" })))).toBe(false);
    expect(isLeaderboardEligible(null)).toBe(false);
  });
});

describe("display names", () => {
  it("prefills with the GitHub handle", () => {
    expect(displayNameFallback({ user_metadata: { user_name: "zirafinjezik", name: "Natalija Marić" } })).toBe("zirafinjezik");
  });

  it("falls back to the profile name, then to a neutral default", () => {
    expect(displayNameFallback({ user_metadata: { name: "Natalija Marić" } })).toBe("Natalija Marić");
    expect(displayNameFallback({ user_metadata: {} })).toBe("Player");
    expect(displayNameFallback(null)).toBe("Player");
  });

  it("never falls back to an email address", () => {
    expect(displayNameFallback({ email: "a@b.hr", user_metadata: { user_name: "a@b.hr", name: "  " } })).toBe("Player");
  });

  it("trims, collapses whitespace and caps the length", () => {
    expect(sanitizeDisplayName("  Ana \n  K.  ")).toBe("Ana K.");
    expect(sanitizeDisplayName("x".repeat(60))).toHaveLength(NAME_MAX);
    expect(sanitizeDisplayName(undefined)).toBe("");
  });
});

describe("importNotice", () => {
  it("says how many runs were imported", () => {
    expect(importNotice(0)).toBe("");
    expect(importNotice(1)).toContain("1 earlier run ");
    expect(importNotice(3)).toContain("3 earlier runs ");
  });
});
