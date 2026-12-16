import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { emptyState, planWeek, berlinTime } from "../src/domain.js";
let pg;
const ids = {
  bela: "00000000-0000-4000-8000-000000000001",
  petra: "00000000-0000-4000-8000-000000000002",
  ric: "00000000-0000-4000-8000-000000000003",
  nadine: "00000000-0000-4000-8000-000000000004",
  tayler: "00000000-0000-4000-8000-000000000005",
  faye: "00000000-0000-4000-8000-000000000006",
  outsider: "00000000-0000-4000-8000-000000000007",
};
async function as(member) {
  await pg.exec("reset role");
  await pg.query("select set_config('request.jwt.claim.sub',$1,false)", [
    ids[member],
  ]);
  await pg.exec("set role authenticated");
}
async function cmd(op, p) {
  return (
    await pg.query("select public.hofzeit_command($1,$2::jsonb) as data", [
      op,
      JSON.stringify(p),
    ])
  ).rows[0].data;
}
async function snap() {
  return (await pg.query("select public.hofzeit_snapshot() as data")).rows[0]
    .data;
}
test("Postgres RPC permissions and family workflow", async (t) => {
  pg = new PGlite();
  await pg.exec(
    `create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key,email text);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;grant usage on schema auth to authenticated;grant execute on function auth.uid() to authenticated;`,
  );
  await pg.exec(
    await readFile(
      new URL("../supabase/001_hofzeit.sql", import.meta.url),
      "utf8",
    ),
  );
  for (const [member, id] of Object.entries(ids)) {
    await pg.query("insert into auth.users values($1,$2)", [
      id,
      member + "@example.invalid",
    ]);
    await pg.query(
      "update hofzeit_private.members set user_id=$1 where id=$2",
      [id, member],
    );
  }
  await t.test(
    "Anonymous and non-member access denied; private tables unavailable",
    async () => {
      await pg.exec("set role anon");
      await assert.rejects(() => snap(), /permission denied/i);
      await as("outsider");
      await assert.rejects(() => snap(), /Mitglied/);
      await as("ric");
      await assert.rejects(
        () => pg.query("select * from hofzeit_private.family_state"),
        /permission denied/i,
      );
    },
  );
  let childEvent;
  await t.test(
    "Child cannot self-approve or invite others; pending events hidden server-side",
    async () => {
      await as("faye");
      const p = {
        title: "Freundin besuchen",
        type: "personal",
        people: ["faye"],
        start: berlinTime("2026-12-19", "10:00"),
        end: berlinTime("2026-12-19", "12:00"),
        review: "approved",
        creator: "ric",
      };
      const result = await cmd("event.save", p);
      childEvent = result.state.events[0];
      assert.equal(childEvent.review, "pending");
      assert.equal(childEvent.creator, "faye");
      await assert.rejects(
        () => cmd("event.review", { id: childEvent.id, review: "approved" }),
        /Ric und Nadine/,
      );
      await assert.rejects(
        () => cmd("event.save", { ...p, people: ["ric", "faye"] }),
        /nur eigene/,
      );
      await as("bela");
      assert.equal((await snap()).state.events.length, 0);
      await as("tayler");
      assert.equal((await snap()).state.events.length, 0);
      await as("ric");
      assert.equal((await snap()).state.events.length, 1);
      await cmd("event.review", { id: childEvent.id, review: "approved" });
      await as("bela");
      assert.equal((await snap()).state.events.length, 1);
      await as("faye");
      await cmd("event.save", {
        ...p,
        id: childEvent.id,
        title: "Termin geändert",
      });
      await as("bela");
      assert.equal((await snap()).state.events.length, 0);
    },
  );
  let actionId;
  await t.test(
    "Separate replies preserved, only creator can confirm, spoofed actor ignored",
    async () => {
      await as("bela");
      const s = await cmd("event.save", {
        title: "Holz sägen",
        type: "action",
        people: ["ric", "tayler"],
        start: berlinTime("2026-12-19", "09:00"),
        end: berlinTime("2026-12-19", "12:00"),
      });
      actionId = s.state.events.find((e) => e.title === "Holz sägen").id;
      await as("ric");
      await cmd("event.seen", { id: actionId });
      let e = (await snap()).state.events.find((e) => e.id === actionId);
      assert.equal(e.replies.ric.answer, "");
      await cmd("event.reply", {
        id: actionId,
        answer: "no",
        actor: "tayler",
        note: "Keine Zeit",
      });
      await as("tayler");
      await cmd("event.reply", { id: actionId, answer: "yes" });
      e = (await snap()).state.events.find((e) => e.id === actionId);
      assert.equal(e.replies.ric.answer, "no");
      assert.equal(e.replies.tayler.answer, "yes");
      assert.equal(e.status, "proposal");
      await assert.rejects(
        () => cmd("event.status", { id: actionId, status: "confirmed" }),
        /erstellende/,
      );
      await as("petra");
      await assert.rejects(
        () => cmd("event.reply", { id: actionId, answer: "yes" }),
        /eingeladen/,
      );
      await as("bela");
      await cmd("event.status", { id: actionId, status: "confirmed" });
      assert.equal(
        (await snap()).state.events.find((e) => e.id === actionId).status,
        "confirmed",
      );
    },
  );
  await t.test(
    "Task claims are exclusive, completion authorization enforced",
    async () => {
      await as("bela");
      let s = await cmd("task.add", { title: "Laub rechen" }),
        id = s.state.tasks[0].id;
      await as("faye");
      await cmd("task.claim", { id });
      await as("tayler");
      await assert.rejects(() => cmd("task.claim", { id }), /bereits/);
      await assert.rejects(() => cmd("task.done", { id }), /zuständige/);
      await as("faye");
      s = await cmd("task.done", { id });
      assert.equal(s.state.tasks[0].done, true);
    },
  );
  await t.test(
    "Own shift weeks only; replacement does not leave old Sunday nights",
    async () => {
      await as("ric");
      const s = emptyState(),
        replace = { person: "ric", from: "2026-12-20", to: "2026-12-26" };
      await cmd("shift.save", {
        shifts: planWeek("ric", "2026-12-21", s.templates[2], "18:45"),
        replace,
      });
      let result = await cmd("shift.save", {
        shifts: planWeek("ric", "2026-12-21", s.templates[0]),
        replace,
      });
      assert.equal(result.state.shifts.length, 5);
      assert.ok(result.state.shifts.every((s) => s.name === "Frühschicht"));
      await as("nadine");
      await assert.rejects(
        () =>
          cmd("shift.save", {
            shifts: planWeek("ric", "2026-12-21", s.templates[0]),
          }),
        /eigene/,
      );
      await assert.rejects(
        () =>
          cmd("shift.save", {
            shifts: planWeek("ric", "2026-12-21", s.templates[0]),
            replace,
          }),
        /Wochenbereich/,
      );
      await cmd("template.save", {
        name: "Kita früh",
        start: "07:00",
        end: "15:00",
        commute: 15,
      });
      result = await cmd("shift.save", {
        shifts: planWeek("nadine", "2026-12-21", {
          name: "Kita früh",
          start: "07:00",
          end: "15:00",
          commute: 15,
        }),
      });
      assert.equal(
        result.state.shifts.filter((s) => s.person === "nadine").length,
        5,
      );
    },
  );
  await t.test(
    "Waste imports deduplicate and reject children; shopping works",
    async () => {
      const events = [
        {
          title: "Blaue Tonne",
          start: berlinTime("2026-12-18", "00:00"),
          end: berlinTime("2026-12-18", "23:59"),
        },
      ];
      await as("bela");
      await cmd("waste.import", { events });
      let s = await cmd("waste.import", { events });
      assert.equal(s.state.events.filter((e) => e.type === "waste").length, 1);
      await as("faye");
      await assert.rejects(() => cmd("waste.import", { events }), /Erwachsene/);
      s = await cmd("shopping.add", { title: "Milch" });
      s = await cmd("shopping.toggle", { id: s.state.shopping[0].id });
      assert.equal(s.state.shopping[0].done, true);
    },
  );
  await pg.close();
});
