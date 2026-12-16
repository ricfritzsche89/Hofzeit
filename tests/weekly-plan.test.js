import test from "node:test";
import assert from "node:assert/strict";
import {
  emptyState,
  berlinTime,
  shiftRecord,
  visibleEvents,
  applyCommand,
} from "../src/domain.js";
import { personDay } from "../src/weekly-plan.js";

test("Wochenplan zeigt Schicht am Starttag und die Fortsetzung am nächsten Morgen", () => {
  const s = emptyState();
  s.shifts.push(shiftRecord("ric", "2026-12-20", s.templates[2], "18:45"));
  const sunday = personDay(s, [], "ric", "2026-12-20"),
    monday = personDay(s, [], "ric", "2026-12-21");
  assert.equal(sunday.primary.label, "Nacht");
  assert.equal(sunday.primary.continuing, false);
  assert.equal(sunday.primary.time, "18:45–05:45");
  assert.equal(monday.primary.continuing, true);
  assert.equal(monday.primary.time, "bis 05:45");
});
test("Fehlende Erwachsenentermine bedeuten unbekannten Stand statt verfügbar", () => {
  const d = personDay(emptyState(), [], "petra", "2026-12-17");
  assert.equal(d.empty, true);
  assert.equal(d.primary, undefined);
});
test("Schulfreie Tage überschreiben den gekennzeichneten Schulwochen-Standard", () => {
  let s = emptyState();
  assert.equal(personDay(s, [], "faye", "2026-12-17").primary.label, "Schule");
  assert.equal(
    personDay(s, [], "faye", "2026-12-19").primary.label,
    "Schulfrei",
  );
  s = applyCommand(s, "nadine", "event.save", {
    title: "Ferien",
    type: "school",
    people: ["faye"],
    start: berlinTime("2026-12-17", "00:00"),
    end: berlinTime("2026-12-18", "23:59"),
    allDay: true,
  });
  const d = personDay(s, s.events, "faye", "2026-12-17");
  assert.equal(d.primary.label, "Schulfrei");
  assert.equal(d.primary.inferred, undefined);
  assert.equal(d.entries.length, 1);
});
test("Abwesenheit steht vor Schicht; Tagesdetails behalten beide Einträge", () => {
  let s = emptyState();
  s.shifts.push(shiftRecord("ric", "2026-12-17", s.templates[1]));
  s = applyCommand(s, "ric", "event.save", {
    title: "Unterwegs",
    type: "absence",
    people: ["ric"],
    start: berlinTime("2026-12-17", "00:00"),
    end: berlinTime("2026-12-17", "23:59"),
    allDay: true,
  });
  const d = personDay(s, s.events, "ric", "2026-12-17");
  assert.equal(d.primary.label, "Nicht da");
  assert.equal(d.extra, 1);
  s.events[0].status = "cancelled";
  assert.equal(
    personDay(s, s.events, "ric", "2026-12-17").primary.label,
    "Spät",
  );
});
test("Wochenplan respektiert die Sichtbarkeit ungeprüfter Kindertermine", () => {
  const s = applyCommand(emptyState(), "faye", "event.save", {
    title: "Besuch",
    type: "personal",
    people: ["faye"],
    start: berlinTime("2026-12-17", "16:00"),
    end: berlinTime("2026-12-17", "18:00"),
  });
  assert.equal(
    personDay(s, visibleEvents(s, "bela"), "faye", "2026-12-17").entries.length,
    1,
  );
  assert.equal(
    personDay(s, visibleEvents(s, "ric"), "faye", "2026-12-17").entries.some(
      (e) => e.kind === "pending",
    ),
    true,
  );
});
