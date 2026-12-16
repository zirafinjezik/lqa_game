// Runs the real migration against an in-memory Postgres (PGlite) and checks the
// access rules with two signed-in accounts plus an anonymous visitor.
// Supabase's roles, auth.users and auth.uid() are stubbed the way Supabase
// defines them; everything under test comes from the migration file itself.
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const MIGRATION = readFileSync(new URL("./migrations/0001_shared_leaderboard.sql", import.meta.url), "utf8");
const ANA = "00000000-0000-4000-8000-00000000000a";
const BEN = "00000000-0000-4000-8000-00000000000b";
const NEW = "00000000-0000-4000-8000-00000000000c";

let db;

// Run SQL as a role, with `sub` as the signed-in user id (null = anonymous).
async function as(role, sub, sql) {
  await db.exec(`set role ${role}; select set_config('request.jwt.claim.sub', '${sub ?? ""}', false);`);
  try {
    return (await db.query(sql)).rows;
  } finally {
    await db.exec("reset role;");
  }
}
const ana = sql => as("authenticated", ANA, sql);
const ben = sql => as("authenticated", BEN, sql);
const anon = sql => as("anon", null, sql);
// A verified run for the calling user; `userId` tries to file it under someone else.
const run = (score, userId) => userId
  ? `insert into runs (user_id, score, duration_seconds, taxonomy_version, verified) values ('${userId}', ${score}, 120, '2', true)`
  : `insert into runs (score, duration_seconds, taxonomy_version, verified) values (${score}, 120, '2', true)`;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to anon, authenticated;
    grant usage on schema public to anon, authenticated;
    insert into auth.users (id) values ('${ANA}'), ('${BEN}'), ('${NEW}');
  `);
  await db.exec(MIGRATION);

  await ana(`insert into profiles (id, display_name) values ('${ANA}', 'Ana')`);
  await ben(`insert into profiles (id, display_name) values ('${BEN}', 'Ben')`);
  await ana(run(400));
  await ana(run(700));
  await ana(`insert into runs (score, taxonomy_version, verified) values (1000, '2', false)`); // imported from localStorage
  await ana(`insert into runs (score, duration_seconds, taxonomy_version, verified) values (900, 120, '1', true)`); // old taxonomy
  await ben(run(550));
}, 30000);

describe("profiles", () => {
  it("a user sees only their own profile", async () => {
    expect(await ana("select display_name from profiles")).toEqual([{ display_name: "Ana" }]);
    expect(await ben("select display_name from profiles")).toEqual([{ display_name: "Ben" }]);
  });

  it("a user cannot create a profile under another id", async () => {
    await expect(as("authenticated", NEW, `insert into profiles (id, display_name) values ('${BEN}', 'Fake Ben')`)).rejects.toThrow(/row-level security|duplicate key/);
    await expect(ana(`insert into profiles (id, display_name) values ('${NEW}', 'Squatter')`)).rejects.toThrow(/row-level security/);
  });

  it("a user cannot rename someone else or move their own profile", async () => {
    await ana(`update profiles set display_name = 'Hacked' where id = '${BEN}'`); // matches no visible row
    expect(await ben("select display_name from profiles")).toEqual([{ display_name: "Ben" }]);
    await expect(ana(`update profiles set id = '${NEW}' where id = '${ANA}'`)).rejects.toThrow(/row-level security/);
  });

  it("a user can rename themselves", async () => {
    await ben("update profiles set display_name = 'Benjamin' where id = auth.uid()");
    expect(await ben("select display_name from profiles")).toEqual([{ display_name: "Benjamin" }]);
    await ben("update profiles set display_name = 'Ben' where id = auth.uid()");
  });

  it("a user cannot delete a profile directly", async () => {
    await expect(ana("delete from profiles")).rejects.toThrow(/permission denied/);
  });

  it("rejects empty, padded and overlong display names", async () => {
    for (const bad of ["", "   ", " Ana", "x".repeat(25)]) {
      await expect(ana(`update profiles set display_name = '${bad}' where id = auth.uid()`)).rejects.toThrow(/check constraint/);
    }
  });
});

describe("runs", () => {
  it("a user sees only their own runs", async () => {
    expect((await ana("select score from runs order by score")).map(r => r.score)).toEqual([400, 700, 900, 1000]);
    expect((await ben("select score from runs")).map(r => r.score)).toEqual([550]);
  });

  it("a user cannot insert a run for someone else", async () => {
    await expect(ana(run(999, BEN))).rejects.toThrow(/row-level security/);
  });

  it("runs cannot be updated or deleted", async () => {
    await expect(ana("update runs set score = 1090")).rejects.toThrow(/permission denied/);
    await expect(ana("delete from runs")).rejects.toThrow(/permission denied/);
  });

  it("rejects scores outside the reachable range", async () => {
    await expect(ana(run(1091))).rejects.toThrow(/check constraint/);
    await expect(ana(run(-1))).rejects.toThrow(/check constraint/);
  });

  it("requires a taxonomy version", async () => {
    await expect(ana("insert into runs (score, duration_seconds, verified) values (100, 120, true)")).rejects.toThrow(/null value|not-null/);
    await expect(ana("insert into runs (score, duration_seconds, taxonomy_version, verified) values (100, 120, '', true)")).rejects.toThrow(/check constraint/);
  });

  it("rejects verified runs that were finished implausibly fast or without a duration", async () => {
    await expect(ana("insert into runs (score, duration_seconds, taxonomy_version, verified) values (800, 3, '2', true)")).rejects.toThrow(/verified_runs_are_plausible/);
    await expect(ana("insert into runs (score, taxonomy_version, verified) values (800, '2', true)")).rejects.toThrow(/verified_runs_are_plausible/);
  });

  it("a signed-in user without a profile cannot store runs", async () => {
    await expect(as("authenticated", NEW, run(300))).rejects.toThrow(/foreign key/);
  });
});

describe("anonymous visitors", () => {
  it("cannot read or write the tables", async () => {
    await expect(anon("select * from profiles")).rejects.toThrow(/permission denied/);
    await expect(anon("select * from runs")).rejects.toThrow(/permission denied/);
    await expect(anon("insert into runs (score, taxonomy_version) values (1, '2')")).rejects.toThrow(/permission denied/);
  });

  it("cannot call delete_my_account", async () => {
    await expect(anon("select delete_my_account()")).rejects.toThrow(/permission denied/);
  });
});

describe("leaderboard view", () => {
  const board = "select display_name, score from leaderboard where taxonomy_version = '2' order by score desc";

  it("is readable by everyone", async () => {
    const expected = [{ display_name: "Ana", score: 700 }, { display_name: "Ben", score: 550 }];
    expect(await anon(board)).toEqual(expected);
    expect(await ben(board)).toEqual(expected);
  });

  it("shows each user's best verified run, not the unverified import", async () => {
    const rows = await anon(board);
    expect(rows.find(r => r.display_name === "Ana").score).toBe(700); // not the unverified 1000
  });

  it("keeps taxonomy versions apart", async () => {
    expect(await anon("select display_name, score from leaderboard where taxonomy_version = '1'")).toEqual([{ display_name: "Ana", score: 900 }]);
  });

  it("exposes no ids", async () => {
    const [row] = await anon("select * from leaderboard limit 1");
    expect(Object.keys(row).sort()).toEqual(["display_name", "played_at", "score", "taxonomy_version"]);
  });

  it("cannot be written to", async () => {
    const refused = /permission denied|cannot (insert into|update|delete from) view/;
    await expect(anon("insert into leaderboard (display_name, score) values ('x', 1)")).rejects.toThrow(refused);
    await expect(ana("update leaderboard set score = 1090")).rejects.toThrow(refused);
    await expect(ana("delete from leaderboard")).rejects.toThrow(refused);
  });
});

describe("delete_my_account", () => {
  it("removes the caller's sign-in record, profile and runs, and nobody else's", async () => {
    await ben("select delete_my_account()");
    expect((await db.query("select id from auth.users order by id")).rows.map(r => r.id)).toEqual([ANA, NEW]);
    expect((await db.query(`select count(*)::int as n from runs where user_id = '${BEN}'`)).rows[0].n).toBe(0);
    expect((await db.query("select display_name from profiles")).rows).toEqual([{ display_name: "Ana" }]);
    expect(await anon("select display_name from leaderboard where taxonomy_version = '2'")).toEqual([{ display_name: "Ana" }]);
  });
});
