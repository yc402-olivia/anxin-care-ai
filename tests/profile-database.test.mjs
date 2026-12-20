import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

// Isolated, in-memory PostgreSQL. These identities are synthetic, never production users.
const owner = "00000000-0000-0000-0000-000000000001";
const stranger = "00000000-0000-0000-0000-000000000002";

test("profile migration enforces ownership, persistence, validation and recoverable archives", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create schema auth;
      create table auth.users (id uuid primary key);
      create role anon;
      create role authenticated;
      grant usage on schema auth to authenticated;
      create function auth.uid() returns uuid language sql stable as
        $$select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid$$;
      insert into auth.users values ('${owner}'), ('${stranger}');
    `);
    await db.exec(await readFile(new URL("../supabase/migrations/20261012000000_elderly_profiles.sql", import.meta.url), "utf8"));
    await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${owner}', false);`);
    const created = await db.query("insert into public.elderly_profiles (name) values ($1) returning *", ["測試長者"]);
    const profile = created.rows[0];
    assert.equal(profile.user_id, owner);
    assert.equal(profile.name, "測試長者");
    assert.ok(profile.id);
    assert.equal((await db.query("select name from public.elderly_profiles where id = $1", [profile.id])).rows[0].name, "測試長者");
    await assert.rejects(db.query("insert into public.elderly_profiles (name, user_id) values ($1, $2)", ["假冒建立者", stranger]));
    await assert.rejects(db.query("insert into public.elderly_profiles (name) values ('   ')"));
    await assert.rejects(db.query("insert into public.elderly_profiles (name, birth_date) values ('測試', '2100-01-01')"));
    const archived = await db.query("update public.elderly_profiles set archived_at = now(), care_notes = $1 where id = $2 returning *", ["測試備註", profile.id]);
    assert.ok(archived.rows[0].archived_at);
    assert.equal(archived.rows[0].care_notes, "測試備註");
    await db.query("update public.elderly_profiles set archived_at = null where id = $1", [profile.id]);
    assert.equal((await db.query("select archived_at from public.elderly_profiles where id = $1", [profile.id])).rows[0].archived_at, null);
    const immutable = await db.query("update public.elderly_profiles set user_id = $1, id = $2, created_at = '2000-01-01' where id = $3 returning *", [stranger, stranger, profile.id]);
    assert.equal(immutable.rows[0].user_id, owner);
    assert.equal(immutable.rows[0].id, profile.id);
    assert.deepEqual(immutable.rows[0].created_at, profile.created_at);
    assert.ok(new Date(immutable.rows[0].updated_at) >= new Date(profile.updated_at));
    await assert.rejects(db.query("delete from public.elderly_profiles where id = $1", [profile.id]));

    await db.exec(`select set_config('request.jwt.claim.sub', '${stranger}', false);`);
    assert.deepEqual((await db.query("select * from public.elderly_profiles")).rows, []);
    assert.deepEqual((await db.query("update public.elderly_profiles set name = '越權修改' where id = $1 returning id", [profile.id])).rows, []);
    await assert.rejects(db.query("insert into public.elderly_profiles (name, user_id) values ('越權建立', $1)", [owner]));
    await db.query("insert into public.elderly_profiles (name) values ('另一帳號的長者')");
    assert.deepEqual((await db.query("select name from public.elderly_profiles")).rows.map(row => row.name), ["另一帳號的長者"]);
    await db.exec(`select set_config('request.jwt.claim.sub', '${owner}', false);`);
    assert.equal((await db.query("select * from public.elderly_profiles")).rows.length, 1);
    assert.equal((await db.query("select name from public.elderly_profiles where id = $1", [profile.id])).rows[0].name, "測試長者");
    await db.exec("set role anon;");
    await assert.rejects(db.query("select * from public.elderly_profiles"));
  } finally { await db.close(); }
});
