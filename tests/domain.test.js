import test from "node:test";
import assert from "node:assert/strict";
import {
  emptyState,
  seedState,
  applyCommand,
  visibleEvents,
  berlinTime,
  dayKey,
  fmtTime,
  planWeek,
  shiftRecord,
  conflicts,
} from "../src/domain.js";
import { parseWasteICS } from "../src/calendar-import.js";

test("Nachtwoche beginnt Sonntag, endet Freitag und berücksichtigt alle frühen Starts", () => {
  const night = emptyState().templates[2];
  for (const time of ["21:45", "19:45", "18:45"]) {
    const shifts = planWeek("ric", "2026-12-21", night, time);
    assert.equal(shifts.length, 5);
    assert.equal(shifts[0].date, "2026-12-20");
    assert.equal(dayKey(shifts.at(-1).end), "2026-12-25");
    assert.equal(fmtTime(shifts[0].start), time);
    assert.equal(fmtTime(shifts[0].end), "05:45");
    assert.equal(
      new Date(shifts[0].start) - new Date(shifts[0].departure),
      3600000,
    );
  }
});
test("Berliner Sommer-/Winterzeit funktioniert auch bei UTC-Systemzeit", () => {
  assert.equal(berlinTime("2026-07-12", "21:45"), "2026-07-12T19:45:00.000Z");
  assert.equal(berlinTime("2026-12-20", "21:45"), "2026-12-20T20:45:00.000Z");
  assert.throws(() => berlinTime("2026-03-29", "02:30"), /Zeitumstellung/);
  const night = shiftRecord("ric", "2026-10-24", emptyState().templates[2]);
  assert.equal(fmtTime(night.end), "05:45");
  assert.equal(dayKey(night.end), "2026-10-25");
});
test("Kindertermine sind privat bis Freigabe und werden nach Kinderänderung erneut geprüft", () => {
  const payload = {
    title: "Fußball",
    type: "personal",
    people: ["tayler"],
    start: berlinTime("2026-12-19", "10:00"),
    end: berlinTime("2026-12-19", "12:00"),
  };
  let s = applyCommand(emptyState(), "tayler", "event.save", payload),
    e = s.events[0];
  assert.equal(e.review, "pending");
  assert.equal(visibleEvents(s, "bela").length, 0);
  assert.equal(visibleEvents(s, "faye").length, 0);
  assert.equal(visibleEvents(s, "ric").length, 1);
  assert.throws(
    () =>
      applyCommand(s, "bela", "event.review", { id: e.id, review: "approved" }),
    /Ric und Nadine/,
  );
  s = applyCommand(s, "nadine", "event.review", {
    id: e.id,
    review: "approved",
  });
  assert.equal(visibleEvents(s, "bela").length, 1);
  s = applyCommand(s, "tayler", "event.save", {
    ...payload,
    id: e.id,
    title: "Fußball verlegt",
  });
  assert.equal(visibleEvents(s, "bela").length, 0);
  assert.throws(
    () => applyCommand(s, "faye", "event.save", { ...payload, id: e.id }),
    /nicht ändern/,
  );
  assert.throws(
    () =>
      applyCommand(s, "tayler", "event.save", {
        ...payload,
        people: ["tayler", "ric"],
      }),
    /nur eigene/,
  );
});
test("Gesehen ist keine Zusage; Absage cancelt keine Aktion; Änderungen verwerfen Antworten", () => {
  let s = seedState("2026-12-16");
  s = applyCommand(s, "ric", "event.seen", { id: "demo-wood" });
  assert.equal(s.events[0].replies.ric.answer, "");
  s = applyCommand(s, "ric", "event.reply", {
    id: "demo-wood",
    answer: "no",
    note: "Spätschicht",
  });
  assert.equal(s.events[0].status, "proposal");
  s = applyCommand(s, "bela", "event.status", {
    id: "demo-wood",
    status: "confirmed",
  });
  assert.equal(s.events[0].status, "confirmed");
  assert.throws(
    () =>
      applyCommand(s, "ric", "event.status", {
        id: "demo-wood",
        status: "cancelled",
      }),
    /erstellende/,
  );
  const e = s.events.find((e) => e.id === "demo-wood");
  s = applyCommand(s, "bela", "event.save", {
    ...e,
    title: "Holz sägen später",
  });
  assert.deepEqual(s.events.find((e) => e.id === "demo-wood").replies, {});
});
test("Wochenwechsel entfernt alte Nachtschichten; fremde Schichten dürfen nicht geändert werden", () => {
  let s = emptyState(),
    mon = "2026-12-21",
    replace = { person: "ric", from: "2026-12-20", to: "2026-12-26" };
  s = applyCommand(s, "ric", "shift.save", {
    shifts: planWeek("ric", mon, s.templates[2]),
    replace,
  });
  s = applyCommand(s, "ric", "shift.save", {
    shifts: planWeek("ric", mon, s.templates[0]),
    replace,
  });
  assert.equal(s.shifts.length, 5);
  assert.ok(s.shifts.every((x) => x.name === "Frühschicht"));
  assert.throws(
    () =>
      applyCommand(s, "bela", "shift.save", {
        shifts: [shiftRecord("ric", "2026-12-26", s.templates[0])],
      }),
    /eigene/,
  );
});
test("Hinfahrt erzeugt eine Überschneidung, Schulfrei blockiert keine Aktion", () => {
  let s = seedState("2026-12-16");
  const e = {
    id: "x",
    type: "action",
    people: ["ric"],
    start: berlinTime("2026-12-16", "13:00"),
    end: berlinTime("2026-12-16", "13:30"),
  };
  assert.ok(conflicts(s, e).some((x) => x.includes("Hinfahrt")));
  assert.equal(conflicts(s, { ...e, type: "school" }).length, 0);
});
test("Aufgabe kann nicht von zwei Personen übernommen werden", () => {
  let s = seedState("2026-12-16");
  s = applyCommand(s, "faye", "task.claim", { id: "demo-leaves" });
  assert.equal(s.tasks[0].assignee, "faye");
  assert.throws(
    () => applyCommand(s, "tayler", "task.claim", { id: "demo-leaves" }),
    /bereits/,
  );
  assert.throws(
    () => applyCommand(s, "petra", "task.done", { id: "demo-leaves" }),
    /zuständige/,
  );
});
test("ICS importiert Wiederholungen, ignoriert alte Termine und verhindert Duplikate", () => {
  const text =
    "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:bins\r\nDTSTART;VALUE=DATE:20261218\r\nDTEND;VALUE=DATE:20261219\r\nRRULE:FREQ=WEEKLY;COUNT=3\r\nEXDATE;VALUE=DATE:20261225\r\nSUMMARY:Blaue Tonne\r\nEND:VEVENT\r\nEND:VCALENDAR";
  const rows = parseWasteICS(text, "2026-12-16");
  assert.equal(rows.length, 2);
  assert.equal(dayKey(rows[0].start), "2026-12-18");
  assert.equal(dayKey(rows[1].start), "2027-01-01");
  let s = applyCommand(emptyState(), "ric", "waste.import", { events: rows });
  s = applyCommand(s, "bela", "waste.import", { events: rows });
  assert.equal(s.events.length, 2);
  assert.throws(
    () => applyCommand(s, "faye", "waste.import", { events: rows }),
    /Erwachsene/,
  );
});
