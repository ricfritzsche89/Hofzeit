import test from "node:test";
import assert from "node:assert/strict";
import {
  emptyState,
  applyCommand,
  berlinTime,
  shiftRecord,
  visibleEvents,
} from "../src/domain.js";
import { pendingInvitations } from "../src/event-state.js";
import { personDay } from "../src/weekly-plan.js";
const now = "2026-12-17T00:00:00.000Z";
function fixture() {
  let s = emptyState();
  s.shifts.push(shiftRecord("ric", "2026-12-17", s.templates[1]));
  return applyCommand(s, "ric", "event.save", {
    title: "Holz sägen",
    type: "action",
    people: ["ric", "bela"],
    start: berlinTime("2026-12-17", "09:00"),
    end: berlinTime("2026-12-17", "12:00"),
  });
}
test("Eigener Vorschlag ist keine Einladung an sich selbst", () => {
  const s = fixture();
  assert.equal(pendingInvitations(s, "ric", now).length, 0);
  assert.equal(pendingInvitations(s, "bela", now).length, 1);
});
test("Spätschicht und Holz haben sichtbare eigene Badges; globale Absage entfernt Holz und offene Einladungen", () => {
  let s = fixture(),
    id = s.events[0].id;
  let d = personDay(s, visibleEvents(s, "ric"), "ric", "2026-12-17");
  assert.equal(d.badges.length, 2);
  assert.equal(d.badges[0].label, "Spät");
  assert.equal(d.badges[1].badgeLabel, "Holz");
  s = applyCommand(s, "ric", "event.status", { id, status: "cancelled" });
  // Reload from persisted JSON must produce exactly the same result.
  s = JSON.parse(JSON.stringify(s));
  d = personDay(s, visibleEvents(s, "ric"), "ric", "2026-12-17");
  assert.equal(d.badges.length, 1);
  assert.equal(d.extra, 0);
  assert.equal(d.badges[0].label, "Spät");
  assert.equal(
    personDay(s, visibleEvents(s, "bela"), "bela", "2026-12-17").empty,
    true,
  );
  assert.equal(pendingInvitations(s, "bela", now).length, 0);
});
test("Absage eines Eingeladenen sagt nicht versehentlich die ganze Aktion ab", () => {
  let s = fixture(),
    id = s.events[0].id;
  s = applyCommand(s, "bela", "event.reply", { id, answer: "no" });
  assert.equal(s.events[0].status, "proposal");
  assert.equal(pendingInvitations(s, "bela", now).length, 0);
  assert.equal(personDay(s, s.events, "ric", "2026-12-17").badges.length, 2);
  assert.equal(personDay(s, s.events, "bela", "2026-12-17").empty, true);
});
test("Ein Morgen und der nächste Abend derselben Nachtserie ergeben ein Badge, aber zwei Detailabschnitte", () => {
  const s = emptyState();
  s.shifts.push(
    shiftRecord("ric", "2026-12-16", s.templates[2]),
    shiftRecord("ric", "2026-12-17", s.templates[2]),
  );
  const d = personDay(s, [], "ric", "2026-12-17");
  assert.equal(d.badges.length, 1);
  assert.equal(d.entries.length, 2);
});
