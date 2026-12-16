# LQA Challenge

A gamified Localization Quality Assurance training tool for EN→HR game localization. Players review translation segments under time pressure, identify errors, classify them by MQM category and severity, and compete on a shared leaderboard. Playing needs no account; signing in with GitHub is optional.

**Live demo:** [game.zirafinjezik.hr](https://game.zirafinjezik.hr)

**Repository:** [github.com/zirafinjezik/lqa_game](https://github.com/zirafinjezik/lqa_game)

---

## Screenshot

<img width="1405" height="751" alt="LQA Challenge screenshot" src="https://github.com/user-attachments/assets/61382e56-c6f4-4062-859e-cbbd2e164658" />

---

## What It Does

- **10 timed rounds** per session: each round presents a source (EN) and target (HR) game UI segment
- **Error detection**: decide whether the translation contains an error or passes quality checks
- **Error classification**: if an error is found, classify it by MQM category (Accuracy, Language) and severity (Minor, Major, Critical)
- **Scoring system**: points awarded based on correct identification, accurate classification, and speed (time bonus)
- **Skill ranking**: final scores translate to titles (LQA Expert, Senior Reviewer, Junior Tester)
- **Shared leaderboard**: each signed-in player's best run, under a display name they choose
- **Run history**: every finished run is kept, in your account if you sign in with GitHub, otherwise in your browser

---

## Use Cases

**Junior linguist onboarding**
A new reviewer joins a localization team with no prior LQA experience. Instead of static documentation, they work through the challenge to build pattern recognition for common error types – number changes, register mismatches, missing diacritics – in a low-stakes, interactive environment.

**LQA reviewer self-assessment**
An experienced linguist uses the tool to benchmark their error detection speed and accuracy across MQM categories, identifying personal weak spots before taking on a high-stakes project.

**Team calibration exercise**
A localization PM runs the challenge with the full review team to check alignment on error classification. Disagreements in category or severity scoring surface during debrief and become the basis for team-wide guidelines.

**Training module for game localization courses**
An educator incorporates the tool into a game localization curriculum as a practical exercise in MQM-based quality evaluation, using real EN→HR game UI examples.

---

## Why This Exists

LQA reviewers are typically trained on the job or through static documentation. This tool turns MQM error detection into an interactive exercise, making it useful for onboarding new linguists, self-assessment, or as a training module within localization teams.

All 20 segments are real-world game localization examples (EN→HR) covering common error types found in game UI strings: number errors, missing diacritics, punctuation issues, glossary violations, register mismatches, omissions, and more.

---

## Error Types Covered

| Category | Example errors in the game |
|---|---|
| Accuracy | Number changes (500→5000), omissions, additions |
| Language | Missing diacritics (č, ć, š, ž), double spaces, punctuation |

---

## Scoring

| Outcome | Points |
|---|---|
| Correct PASS (no error) | 80 + time bonus |
| Perfect match (category + severity) | Full severity points × 4 + time bonus |
| Correct category, wrong severity | Severity points × 2 |
| Wrong category | Partial credit |
| Missed error or false positive | 0 |

Time bonus = remaining seconds × 0.5

---

## Tech Stack

- React 19 with Hooks
- Vite
- Supabase (Postgres, row-level security, GitHub OAuth) for the shared leaderboard and run history
- localStorage for anonymous play and as the offline fallback
- Vitest; the database access rules are tested against an in-memory Postgres (PGlite)
- Deployed on Vercel

---

## Getting Started

```bash
git clone https://github.com/zirafinjezik/lqa_game.git
cd lqa_game
npm install
npm run dev
```

Open `http://localhost:5173` in your browser.

Without a Supabase project configured, the game runs browser-only with a local leaderboard. `npm test` runs the unit tests and the database access-rule tests; neither needs a Supabase project.

---

## Shared Leaderboard and Accounts

**How it behaves**

- Anonymous play is the default. There is no sign-in gate and nothing about accounts on the start screen.
- The results screen offers "Sign in with GitHub to keep your run history". First sign-in asks for a display name, prefilled with the GitHub handle and editable later. The leaderboard shows that name only.
- Runs played while signed in are stored as verified and count for the leaderboard. Runs played earlier in the same browser are imported into the account as history, marked unverified, and never count.
- Every run carries a `taxonomy_version`. The leaderboard only compares runs from the same version, because the category set has changed before.
- If Supabase can't be reached, the game falls back to localStorage and keeps working.

**Data model** (`supabase/migrations/0001_shared_leaderboard.sql`)

| Object | Purpose | Access |
|---|---|---|
| `profiles` | Display name per user | Owner reads and writes their own row |
| `runs` | One row per finished game | Owner reads and inserts their own rows; no updates, no deletes |
| `leaderboard` (view) | Best verified run per user and taxonomy version | Readable by everyone; exposes display name and score only |
| `delete_my_account()` | Removes the caller's sign-in record, profile and runs | Signed-in users, for themselves only |

`supabase/rls.test.js` runs the migration in an in-memory Postgres and checks these rules with two accounts and an anonymous visitor.

**What it does not do**

Scores are calculated in the browser. The database rejects impossible values (score ceiling, minimum duration for a verified run, required taxonomy version), but a signed-in user who calls the API directly can still submit a plausible score they did not earn. Closing that gap needs server-side scoring, which this project does not have.

**Setup**

1. Create a Supabase project and run `supabase/migrations/0001_shared_leaderboard.sql` in the SQL editor.
2. In Supabase, enable the GitHub provider under Authentication and copy its callback URL into a new GitHub OAuth app. The client ID and secret go into the Supabase provider settings, not into this repo.
3. Add the site URL (and `http://localhost:5173` for local work) to the allowed redirect URLs in Supabase.
4. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (see `.env.example`) in Vercel, then redeploy. Both are public values; the row-level security policies are what protect the data. The secret key (`sb_secret_...`) never goes into this project.

---

## Potential Extensions

- Additional language pairs (EN→DE, EN→ES)
- Expanded segment pool with difficulty tiers
- Team/organization leaderboards
- Server-side scoring, so leaderboard entries can't be submitted by hand
- Analytics dashboard showing error type performance over time
- Integration with real LQA workflows for reviewer calibration

---

## Part of the LQA Lifecycle Tools

This tool is part of a set of three open-source LQA tools built around the full quality assurance lifecycle:

| Tool | Purpose | Link |
|---|---|---|
| **MQM Error Scorer** | Log errors, score quality, export reports | [mqm.zirafinjezik.hr](https://mqm.zirafinjezik.hr) |
| **LQA Checker** | Validate character limits and punctuation consistency | [lqa.zirafinjezik.hr](https://lqa.zirafinjezik.hr) |
| **LQA Challenge** | Practice and train LQA skills | [game.zirafinjezik.hr](https://game.zirafinjezik.hr) |

---

## Author

**Natalija Marić** – Localization Engineer and LQA specialist with 14+ years of experience in game localization, technical translation, and quality assurance.

- 🦒 [Žirafin jezik j.d.o.o.](https://zirafinjezik.hr)
- 💼 [LinkedIn](https://www.linkedin.com/in/natalija-maric-zirafinjezik)

---

## Privacy

**Playing without an account:** your runs and any name you save stay in your browser's localStorage. No scores, names or gameplay data are uploaded. The page loads the public leaderboard from Supabase, which, like the hosting (Vercel), logs standard access data such as IP addresses.

**If you sign in with GitHub:** Supabase stores your sign-in record (what GitHub shares at sign-in: account ID, handle, name, avatar URL and email address), the display name you choose, and your runs (score, duration, per-category counts, date). Only the display name and your best score are public.

**Deleting your data:** "Delete my data" on the results screen removes your sign-in record, display name and all runs immediately. Signing out alone deletes nothing.

## License

MIT
