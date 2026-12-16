import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
test("Name/PIN: no family access before mandatory change, session revocation and server-only secrets", async () => {
  const pg = new PGlite();
  const user = "11111111-1111-4111-8111-111111111111",
    session = "22222222-2222-4222-8222-222222222222";
  await pg.exec(
    `create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key,email text,raw_app_meta_data jsonb default '{}');create table auth.sessions(id uuid primary key,user_id uuid);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;create function auth.jwt() returns jsonb language sql stable as $$select jsonb_build_object('session_id',current_setting('request.jwt.claim.session_id',true))$$;grant usage on schema auth to authenticated;grant execute on function auth.uid(),auth.jwt() to authenticated;`,
  );
  await pg.exec(
    await readFile(
      new URL("../supabase/001_hofzeit.sql", import.meta.url),
      "utf8",
    ),
  );
  await pg.exec(
    await readFile(
      new URL("../supabase/003_name_pin.sql", import.meta.url),
      "utf8",
    ),
  );
  // Repeat migration must not destroy existing RPCs or replace secrets.
  const secret = (
    await pg.query(
      "select pin_secret from hofzeit_private.members where id='ric'",
    )
  ).rows[0].pin_secret;
  await pg.exec(
    await readFile(
      new URL("../supabase/003_name_pin.sql", import.meta.url),
      "utf8",
    ),
  );
  assert.equal(
    (
      await pg.query(
        "select pin_secret from hofzeit_private.members where id='ric'",
      )
    ).rows[0].pin_secret,
    secret,
  );
  await pg.query("insert into auth.users(id,email) values($1,$2)", [
    user,
    "ric@login.hofzeit.invalid",
  ]);
  await pg.query(
    "update hofzeit_private.members set user_id=$1 where id='ric'",
    [user],
  );
  await pg.query("insert into auth.sessions values($1,$2)", [session, user]);
  await pg.query(
    "select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claim.session_id',$2,false)",
    [user, session],
  );
  await pg.exec("set role authenticated");
  assert.equal(
    (await pg.query("select public.hofzeit_pin_status() s")).rows[0].s
      .needsPinChange,
    true,
  );
  await assert.rejects(
    () => pg.query("select public.hofzeit_snapshot()"),
    /eigene PIN/,
  );
  await assert.rejects(
    () =>
      pg.query(
        "select public.hofzeit_command('shopping.add','{\"title\":\"Milch\"}')",
      ),
    /eigene PIN/,
  );
  await assert.rejects(
    () => pg.query("select public.hofzeit_login_identity('Ric')"),
    /permission denied/,
  );
  await assert.rejects(
    () => pg.query("select public.hofzeit_provision_access('abc')"),
    /permission denied/,
  );
  await pg.exec("reset role");
  await pg.query(
    "update auth.users set raw_app_meta_data='{\"hofzeit_pin_ready\":true}' where id=$1",
    [user],
  );
  await pg.exec("set role authenticated");
  const snapshot = (await pg.query("select public.hofzeit_snapshot() s"))
    .rows[0].s;
  assert.equal(snapshot.actor, "ric");
  assert.equal(JSON.stringify(snapshot).includes(secret), false);
  await pg.exec("reset role");
  await pg.query("delete from auth.sessions where id=$1", [session]);
  await pg.exec("set role authenticated");
  await assert.rejects(
    () => pg.query("select public.hofzeit_snapshot()"),
    /erneut anmelden/,
  );
  await pg.exec("reset role;set role service_role");
  assert.equal(
    (await pg.query("select public.hofzeit_login_identity('Fee') s")).rows[0].s
      .id,
    "faye",
  );
  assert.equal(
    (await pg.query("select public.hofzeit_login_identity('Béla') s")).rows[0].s
      .id,
    "bela",
  );
  for (let i = 0; i < 5; i++)
    assert.equal(
      (await pg.query("select public.hofzeit_login_attempt('ric') ok")).rows[0]
        .ok,
      true,
    );
  assert.equal(
    (await pg.query("select public.hofzeit_login_attempt('ric') ok")).rows[0]
      .ok,
    false,
  );
  await pg.query("select public.hofzeit_login_attempt('ric',true)");
  assert.equal(
    (await pg.query("select public.hofzeit_login_attempt('ric') ok")).rows[0]
      .ok,
    true,
  );
  await pg.close();
});
