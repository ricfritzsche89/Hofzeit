import { dayKey, fmtTime, isChild, onDay, weekday } from "./domain.js";

export const WEEK_MEMBER_ORDER = [
  "ric",
  "nadine",
  "bela",
  "petra",
  "tayler",
  "faye",
];

// A blank calendar is not a promise of availability. Only school has a stated
// Monday–Friday baseline; actual holidays and days off override that baseline.
export function personDay(state, visibleEvents, memberId, date) {
  const entries = [];
  const events = visibleEvents.filter(
    (e) =>
      e.people.includes(memberId) &&
      e.review !== "rejected" &&
      e.status !== "cancelled" &&
      e.type !== "waste" &&
      onDay(e, date),
  );
  for (const e of events) {
    const pending = e.review === "pending";
    const kind = pending
      ? "pending"
      : e.type === "absence"
        ? "absence"
        : e.type === "school"
          ? "school-free"
          : e.type === "action" && e.status === "proposal"
            ? "proposal"
            : "event";
    entries.push({
      kind,
      label: pending
        ? "Freigabe fehlt"
        : kind === "absence"
          ? "Nicht da"
          : kind === "school-free"
            ? "Schulfrei"
            : kind === "proposal"
              ? "Anfrage"
              : e.title,
      event: e,
      priority: pending
        ? 5
        : kind === "absence"
          ? 0
          : kind === "school-free"
            ? 1
            : 4,
    });
  }
  for (const shift of state.shifts.filter(
    (s) => s.person === memberId && onDay(s, date),
  )) {
    const continuing = dayKey(shift.start) < date;
    entries.push({
      kind: "shift",
      label:
        shift.name === "Frühschicht"
          ? "Früh"
          : shift.name === "Spätschicht"
            ? "Spät"
            : shift.name === "Nachtschicht"
              ? "Nacht"
              : shift.name,
      time: continuing
        ? `bis ${fmtTime(shift.end)}`
        : `${fmtTime(shift.start)}–${fmtTime(shift.end)}`,
      continuing,
      shift,
      priority: continuing ? 3 : 2,
    });
  }
  if (isChild(memberId) && !entries.some((e) => e.kind === "school-free")) {
    const school = weekday(date) !== 0 && weekday(date) !== 6;
    entries.push({
      kind: school ? "school" : "school-free",
      label: school ? "Schule" : "Schulfrei",
      inferred: true,
      priority: 1,
    });
  }
  entries.sort((a, b) => a.priority - b.priority);
  const primary = entries[0];
  return {
    entries,
    primary,
    extra: Math.max(0, entries.length - 1),
    empty: !entries.length,
  };
}
