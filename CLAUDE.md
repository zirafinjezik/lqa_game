# LQA Challenge: notes for working on this repo

React 19 + Vite, no router, inline styles from `src/theme.js`. Pure logic lives in `src/lib/` and is unit-tested; components stay thin. Run `npm test`, `npm run lint` and `npm run build` before committing.

## Backend (Supabase)

Optional. With `VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY` unset, the app must behave exactly as a browser-only game and make no network requests.

- `src/lib/backend.js` is the only file that imports `@supabase/supabase-js`. It is loaded on demand from `src/lib/useAccount.js`.
- Every backend failure falls back to localStorage. Nothing in the game loop may wait on the network.
- Anonymous play never uploads anything. The one request an anonymous visitor makes is reading the public leaderboard.

### Schema (`supabase/migrations/0001_shared_leaderboard.sql`)

- `profiles`: `id` (references `auth.users`), `display_name` (1 to 24 chars, trimmed), `created_at`
- `runs`: `id`, `user_id` (references `profiles`, defaults to `auth.uid()`), `created_at`, `played_at`, `score` (0 to 1090), `duration_seconds`, `category_stats` (jsonb from `summarize()`), `taxonomy_version`, `verified`
- `leaderboard`: view over each user's best verified run per taxonomy version, joined to `display_name`. Not writable. Exposes no ids.
- `delete_my_account()`: security definer, deletes the caller's `auth.users` row; cascades to `profiles` and `runs`.

### RLS intent

- A user reads and writes only their own profile.
- A user reads and inserts only their own runs. Runs are never updated or deleted through the API.
- The leaderboard view is readable by everyone, including anonymous visitors.
- No policy grants access to another user's rows. `anon` has no privileges on the tables.

`supabase/rls.test.js` enforces all of the above against an in-memory Postgres. Any change to the migration needs a matching test. Schema changes go in a new numbered migration file; never edit one that has been applied. Natalija reviews and applies migrations by hand.

### taxonomy_version

Required on every run. Defined once in `src/lib/config.js`. Bump it whenever categories, severities or scoring rules change: old scores are not comparable to new ones, and the leaderboard only compares runs within one version. If the highest reachable score changes, `MAX_SCORE` in `src/lib/scoring.js`, its test, and the `CHECK` on `runs.score` change together.

### verified

`true` only for runs played while signed in and submitted when the game ended (`verifiedRow()` in `src/lib/runs.js`). Runs imported from localStorage are always `false` and never appear on the leaderboard. Scores are still computed client-side; do not describe the leaderboard as tamper-proof.

## Copy

En dash (–) between phrases, never a double hyphen. Hyphen for compound words only.
