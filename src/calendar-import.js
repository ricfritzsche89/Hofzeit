import ICAL from "ical.js";
import { berlinTime, addDays, dayKey } from "./domain.js";
// ICS files often use all-day dates. Expand recurring collections up to 18 months.
export function parseWasteICS(text, today = dayKey()) {
  if (text.length > 3000000)
    throw new Error("Die Kalenderdatei ist zu groß (höchstens 3 MB).");
  let root;
  try {
    root = new ICAL.Component(ICAL.parse(text));
  } catch {
    throw new Error("Diese Datei ist kein lesbarer iCalendar-Kalender (.ics).");
  }
  for (const zone of root.getAllSubcomponents("vtimezone")) {
    const id = zone.getFirstPropertyValue("tzid");
    if (id) ICAL.TimezoneService.register(id, new ICAL.Timezone(zone));
  }
  const out = [],
    limit = addDays(today, 550),
    seen = new Set();
  const events = root.getAllSubcomponents("vevent");
  const exceptions = new Map();
  for (const c of events)
    if (c.hasProperty("recurrence-id")) {
      const uid = c.getFirstPropertyValue("uid");
      if (!exceptions.has(uid)) exceptions.set(uid, []);
      exceptions.get(uid).push(new ICAL.Event(c));
    }
  function push(event, occurrence) {
    if (occurrence && event.isRecurrenceException()) return;
    const details = occurrence
      ? event.getOccurrenceDetails(occurrence)
      : { startDate: event.startDate, item: event };
    if (details.item.component.getFirstPropertyValue("status") === "CANCELLED")
      return;
    const startDate = details.startDate;
    let date;
    if (startDate.isDate) date = startDate.toString().slice(0, 10);
    else if (startDate.zone === ICAL.Timezone.localTimezone || !startDate.zone)
      date = startDate.toString().slice(0, 10);
    else date = dayKey(startDate.toJSDate());
    if (date < today || date > limit) return;
    const title = String(
      details.item.summary || event.summary || "Müllabholung",
    )
      .trim()
      .slice(0, 160);
    const id = title + date;
    if (seen.has(id)) return;
    seen.add(id);
    out.push({
      title,
      start: berlinTime(date, "00:00"),
      end: berlinTime(date, "23:59"),
    });
    if (out.length > 1000)
      throw new Error(
        "Mehr als 1.000 Termine gefunden. Bitte einen kleineren Abfallkalender verwenden.",
      );
  }
  for (const c of events) {
    if (c.hasProperty("recurrence-id")) continue;
    try {
      const event = new ICAL.Event(c, {
        strictExceptions: false,
        exceptions: exceptions.get(c.getFirstPropertyValue("uid")) || [],
      });
      if (event.isRecurring()) {
        const iterator = event.iterator();
        let next,
          count = 0;
        while ((next = iterator.next()) && count++ < 20000) {
          if (next.toString().slice(0, 10) > limit) break;
          push(event, next);
        }
        if (count >= 20000)
          throw new Error("Diese Kalenderwiederholung ist zu umfangreich.");
      } else push(event);
    } catch (e) {
      throw new Error(
        "Ein Kalendereintrag konnte nicht gelesen werden: " + e.message,
      );
    }
  }
  return out.sort((a, b) => a.start.localeCompare(b.start));
}
