export const MEMBERS = [
  {
    id: "bela",
    name: "Béla",
    role: "adult",
    household: "Béla & Petra",
    color: "#b67b45",
  },
  {
    id: "petra",
    name: "Petra",
    role: "adult",
    household: "Béla & Petra",
    color: "#a65f74",
  },
  {
    id: "ric",
    name: "Ric",
    role: "parent",
    household: "Ric & Nadine",
    color: "#23746a",
  },
  {
    id: "nadine",
    name: "Nadine",
    role: "parent",
    household: "Ric & Nadine",
    color: "#8770a3",
  },
  {
    id: "tayler",
    name: "Tayler",
    role: "child",
    household: "Ric & Nadine",
    color: "#597f9d",
  },
  {
    id: "faye",
    name: "Faye",
    role: "child",
    household: "Ric & Nadine",
    color: "#b98446",
  },
];
export const person = (id) => MEMBERS.find((m) => m.id === id);
export const isParent = (id) => person(id)?.role === "parent";
export const isChild = (id) => person(id)?.role === "child";
export const canPlan = (actor, target) =>
  actor === target || (isParent(actor) && isChild(target));
export const uid = () => crypto.randomUUID();
export const dayKey = (d = new Date()) =>
  new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Berlin",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(d));
export const addDays = (date, n) => {
  const d = new Date(date + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const weekday = (date) => new Date(date + "T12:00:00Z").getUTCDay();
export const monday = (date) => addDays(date, -((weekday(date) + 6) % 7));
export const fmtDay = (date, options = {}) =>
  new Intl.DateTimeFormat("de-DE", {
    timeZone: "Europe/Berlin",
    day: "numeric",
    month: "long",
    ...options,
  }).format(new Date(date.length === 10 ? date + "T12:00Z" : date));
export const fmtTime = (iso) =>
  new Intl.DateTimeFormat("de-DE", {
    timeZone: "Europe/Berlin",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
// Convert a Berlin wall-clock time independently of the phone's configured timezone.
export function berlinTime(date, time) {
  const [y, m, d] = date.split("-").map(Number),
    [h, min] = time.split(":").map(Number);
  let guess = Date.UTC(y, m - 1, d, h, min);
  for (let i = 0; i < 3; i++) {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat("en-GB", {
        timeZone: "Europe/Berlin",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      })
        .formatToParts(new Date(guess))
        .map((p) => [p.type, p.value]),
    );
    const seen = Date.UTC(
      +parts.year,
      +parts.month - 1,
      +parts.day,
      +parts.hour,
      +parts.minute,
    );
    const wanted = Date.UTC(y, m - 1, d, h, min);
    if (seen === wanted) return new Date(guess).toISOString();
    guess += wanted - seen;
  }
  throw new Error(
    "Diese Uhrzeit existiert wegen der Zeitumstellung nicht. Bitte eine andere Uhrzeit wählen.",
  );
}
export function interval(date, start, end) {
  return {
    start: berlinTime(date, start),
    end: berlinTime(end <= start ? addDays(date, 1) : date, end),
  };
}
export function shiftRecord(owner, date, template, override) {
  const start = override || template.start;
  const times = interval(date, start, template.end);
  return {
    id: `${owner}-${date}`,
    person: owner,
    date,
    name: template.name,
    ...times,
    departure: new Date(
      new Date(times.start).getTime() - (template.commute || 0) * 60000,
    ).toISOString(),
  };
}
export function planWeek(
  owner,
  date,
  template,
  sundayStart = "21:45",
  days = [1, 2, 3, 4, 5],
) {
  const mon = monday(date);
  if (owner === "ric" && template.id === "ric-night") {
    return Array.from({ length: 5 }, (_, i) =>
      shiftRecord(
        owner,
        addDays(mon, i - 1),
        template,
        i === 0 ? sundayStart : undefined,
      ),
    );
  }
  return days.map((d) =>
    shiftRecord(owner, addDays(mon, (d + 6) % 7), template),
  );
}
export function emptyState() {
  return {
    version: 1,
    events: [],
    tasks: [],
    shifts: [],
    shopping: [],
    templates: [
      {
        id: "ric-early",
        person: "ric",
        name: "Frühschicht",
        start: "05:45",
        end: "13:45",
        commute: 60,
      },
      {
        id: "ric-late",
        person: "ric",
        name: "Spätschicht",
        start: "13:45",
        end: "21:45",
        commute: 60,
      },
      {
        id: "ric-night",
        person: "ric",
        name: "Nachtschicht",
        start: "21:45",
        end: "05:45",
        commute: 60,
      },
    ],
  };
}
export function seedState(today = dayKey()) {
  const s = emptyState();
  const saturday = addDays(today, (6 - weekday(today) + 7) % 7 || 7);
  s.events.push({
    id: "demo-wood",
    type: "action",
    title: "Holz sägen",
    description:
      "Gemeinsam das Brennholz für den Winter vorbereiten. Bitte Arbeitshandschuhe mitbringen.",
    start: berlinTime(saturday, "09:00"),
    end: berlinTime(saturday, "12:00"),
    allDay: false,
    people: ["bela", "ric", "tayler"],
    creator: "bela",
    status: "proposal",
    review: "approved",
    replies: {
      bela: { answer: "yes", seen: true, note: "" },
      tayler: { answer: "yes", seen: true, note: "Bin dabei!" },
    },
  });
  s.events.push({
    id: "demo-school",
    type: "school",
    title: "Schulfrei",
    description:
      "Beispieltermin – bitte durch die tatsächlichen Ferientermine ersetzen.",
    start: berlinTime(addDays(today, 5), "00:00"),
    end: berlinTime(addDays(today, 10), "23:59"),
    allDay: true,
    people: ["tayler", "faye"],
    creator: "nadine",
    status: "confirmed",
    review: "approved",
    replies: {},
  });
  s.events.push({
    id: "demo-trip",
    type: "absence",
    title: "Wochenende bei Freunden",
    description: "",
    start: berlinTime(addDays(saturday, 6), "00:00"),
    end: berlinTime(addDays(saturday, 8), "23:59"),
    allDay: true,
    people: ["bela", "petra"],
    creator: "petra",
    status: "confirmed",
    review: "approved",
    replies: {},
  });
  s.tasks.push(
    {
      id: "demo-leaves",
      title: "Laub am Gartenweg zusammenrechen",
      description: "Wenn es trocken ist. Rechen steht im Schuppen.",
      creator: "bela",
      assignee: null,
      done: false,
    },
    {
      id: "demo-shed",
      title: "Schuppen aufräumen",
      description: "",
      creator: "ric",
      assignee: "ric",
      done: false,
    },
  );
  s.shifts.push(shiftRecord("ric", today, s.templates[1]));
  s.shopping.push(
    { id: "demo-milk", title: "Milch", creator: "petra", done: false },
    { id: "demo-bread", title: "Brot", creator: "nadine", done: false },
  );
  return s;
}
export const visibleEvents = (state, actor) =>
  state.events.filter(
    (e) => e.review === "approved" || e.creator === actor || isParent(actor),
  );
export const onDay = (e, date) =>
  dayKey(e.start) <= date && dayKey(e.end) >= date;
export function conflicts(state, event) {
  if (["school", "waste"].includes(event.type)) return [];
  const rows = [];
  for (const id of event.people) {
    for (const shift of state.shifts.filter((s) => s.person === id)) {
      if (event.start < shift.end && event.end > shift.departure)
        rows.push(
          `${person(id).name}: ${shift.name} mit Hinfahrt (${fmtTime(shift.departure)}–${fmtTime(shift.end)} Uhr)`,
        );
    }
    for (const other of state.events.filter(
      (e) =>
        e.id !== event.id &&
        e.review === "approved" &&
        e.status !== "cancelled" &&
        e.type !== "school" &&
        e.type !== "waste" &&
        e.people.includes(id),
    )) {
      if (event.start < other.end && event.end > other.start)
        rows.push(`${person(id).name}: ${other.title}`);
    }
  }
  return [...new Set(rows)];
}
const requireThat = (ok, message) => {
  if (!ok) throw new Error(message);
};
const cleanText = (s, max = 160) =>
  String(s || "")
    .trim()
    .slice(0, max);
const validTime = (value) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
export function applyCommand(original, actor, op, p) {
  requireThat(person(actor), "Keine Berechtigung.");
  const s = structuredClone(original),
    child = isChild(actor),
    parent = isParent(actor);
  if (op === "event.save") {
    const previous = s.events.find((e) => e.id === p.id);
    requireThat(
      !previous ||
        previous.creator === actor ||
        (parent && isChild(previous.creator)),
      "Du kannst diesen Termin nicht ändern.",
    );
    const people = [...new Set(p.people || [])].filter((id) => person(id));
    requireThat(
      people.length > 0 &&
        (!child || (people.length === 1 && people[0] === actor)),
      "Bitte gültige Personen auswählen. Kinder können nur eigene Termine vorschlagen.",
    );
    requireThat(
      ["action", "personal", "absence", "school", "waste"].includes(p.type) &&
        (!child || p.type === "personal" || p.type === "absence"),
      "Diese Terminart ist nicht erlaubt.",
    );
    requireThat(
      cleanText(p.title).length &&
        Number.isFinite(Date.parse(p.start)) &&
        Date.parse(p.end) > Date.parse(p.start),
      "Bitte Titel, Beginn und ein späteres Ende eintragen.",
    );
    const event = {
      id: p.id || uid(),
      type: p.type,
      title: cleanText(p.title),
      description: cleanText(p.description, 2000),
      start: new Date(p.start).toISOString(),
      end: new Date(p.end).toISOString(),
      allDay: !!p.allDay,
      people,
      creator: previous?.creator || actor,
      status: p.type === "action" ? "proposal" : "confirmed",
      review: child ? "pending" : "approved",
      replies: {},
    };
    s.events = [...s.events.filter((e) => e.id !== event.id), event];
  } else if (
    [
      "event.reply",
      "event.seen",
      "event.status",
      "event.review",
      "event.delete",
    ].includes(op)
  ) {
    const e = s.events.find((e) => e.id === p.id);
    requireThat(e, "Termin nicht gefunden.");
    if (op === "event.delete") {
      requireThat(
        e.creator === actor || (parent && isChild(e.creator)),
        "Du kannst diesen Termin nicht löschen.",
      );
      s.events = s.events.filter((v) => v.id !== p.id);
    } else if (op === "event.review") {
      requireThat(
        parent &&
          e.review === "pending" &&
          ["approved", "rejected"].includes(p.review),
        "Nur Ric und Nadine können Vorschläge freigeben.",
      );
      e.review = p.review;
    } else if (op === "event.status") {
      requireThat(
        !child &&
          e.creator === actor &&
          e.review === "approved" &&
          ["confirmed", "cancelled", "proposal"].includes(p.status),
        "Nur die erstellende Person kann die Aktion bestätigen oder absagen.",
      );
      e.status = p.status;
    } else {
      requireThat(
        e.people.includes(actor) &&
          e.review === "approved" &&
          e.status !== "cancelled" &&
          e.type === "action",
        "Du bist nicht zu dieser Aktion eingeladen.",
      );
      const old = e.replies[actor] || { answer: "", note: "" };
      if (op === "event.reply")
        requireThat(
          ["yes", "maybe", "no"].includes(p.answer),
          "Bitte eine Antwort auswählen.",
        );
      e.replies[actor] = {
        ...old,
        seen: true,
        ...(op === "event.reply"
          ? { answer: p.answer, note: cleanText(p.note, 500) }
          : {}),
      };
    }
  } else if (op === "task.add") {
    requireThat(
      !child && cleanText(p.title).length,
      "Erwachsene können Aufgaben erstellen.",
    );
    s.tasks.push({
      id: uid(),
      title: cleanText(p.title),
      description: cleanText(p.description, 1000),
      creator: actor,
      assignee: null,
      done: false,
    });
  } else if (
    op === "task.claim" ||
    op === "task.done" ||
    op === "task.release"
  ) {
    const task = s.tasks.find((t) => t.id === p.id);
    requireThat(task, "Aufgabe nicht gefunden.");
    if (op === "task.claim") {
      requireThat(
        !task.assignee && !task.done,
        "Diese Aufgabe wurde bereits übernommen.",
      );
      task.assignee = actor;
    } else {
      requireThat(
        task.assignee === actor || task.creator === actor,
        "Nur die zuständige oder erstellende Person kann diese Aufgabe ändern.",
      );
      if (op === "task.release") {
        task.assignee = null;
        task.done = false;
      } else task.done = !task.done;
    }
  } else if (op === "shift.save") {
    requireThat(
      Array.isArray(p.shifts) && p.shifts.length > 0 && p.shifts.length <= 31,
      "Bitte Arbeitstage auswählen.",
    );
    if (p.replace) {
      requireThat(
        canPlan(actor, p.replace.person) &&
          /^\d{4}-\d{2}-\d{2}$/.test(p.replace.from) &&
          p.replace.to === addDays(p.replace.from, 6) &&
          p.shifts.every((r) => r.person === p.replace.person),
        "Ungültiger Wochenbereich.",
      );
      s.shifts = s.shifts.filter(
        (r) =>
          r.person !== p.replace.person ||
          r.date < p.replace.from ||
          r.date > p.replace.to,
      );
    }
    for (const row of p.shifts) {
      requireThat(
        canPlan(actor, row.person) && /^\d{4}-\d{2}-\d{2}$/.test(row.date),
        "Du kannst nur deine eigenen Schichten planen.",
      );
      requireThat(
        cleanText(row.name, 60).length &&
          Number.isFinite(Date.parse(row.start)) &&
          Number.isFinite(Date.parse(row.departure)) &&
          new Date(row.end) > new Date(row.start),
        "Ungültige Schichtzeiten.",
      );
      requireThat(
        dayKey(row.start) === row.date &&
          new Date(row.start) - new Date(row.departure) >= 0 &&
          new Date(row.start) - new Date(row.departure) <= 14400000 &&
          new Date(row.end) - new Date(row.start) <= 86400000,
        "Schichtdatum oder Dauer ist ungültig.",
      );
      const r = {
        id: `${row.person}-${row.date}`,
        person: row.person,
        date: row.date,
        name: cleanText(row.name, 60),
        start: row.start,
        end: row.end,
        departure: row.departure,
      };
      s.shifts = [...s.shifts.filter((v) => v.id !== r.id), r];
    }
  } else if (op === "shift.delete") {
    const row = s.shifts.find((v) => v.id === p.id);
    requireThat(row && canPlan(actor, row.person), "Keine Berechtigung.");
    s.shifts = s.shifts.filter((v) => v.id !== p.id);
  } else if (op === "template.save") {
    requireThat(
      validTime(p.start) &&
        validTime(p.end) &&
        p.start !== p.end &&
        cleanText(p.name, 60).length,
      "Bitte gültige Vorlagenzeiten eintragen.",
    );
    requireThat(
      Number.isFinite(p.commute) && p.commute >= 0 && p.commute <= 240,
      "Hinfahrt muss zwischen 0 und 240 Minuten liegen.",
    );
    s.templates.push({
      id: uid(),
      person: actor,
      name: cleanText(p.name, 60),
      start: p.start,
      end: p.end,
      commute: p.commute,
    });
  } else if (op === "shopping.add") {
    requireThat(cleanText(p.title).length, "Bitte einen Artikel eintragen.");
    s.shopping.push({
      id: uid(),
      title: cleanText(p.title),
      creator: actor,
      done: false,
    });
  } else if (op === "shopping.toggle") {
    const item = s.shopping.find((v) => v.id === p.id);
    requireThat(item, "Artikel nicht gefunden.");
    item.done = !item.done;
  } else if (op === "waste.import") {
    requireThat(
      !child &&
        Array.isArray(p.events) &&
        p.events.length <= 1000 &&
        p.events.length > 0,
      "Nur Erwachsene können Abfalltermine importieren.",
    );
    for (const row of p.events) {
      requireThat(
        row.title &&
          Number.isFinite(Date.parse(row.start)) &&
          new Date(row.end) > new Date(row.start),
        "Ungültiger Abfalltermin.",
      );
      if (
        !s.events.some(
          (e) =>
            e.type === "waste" &&
            e.start === row.start &&
            e.title === cleanText(row.title),
        )
      )
        s.events.push({
          id: uid(),
          type: "waste",
          title: cleanText(row.title),
          description: "",
          start: row.start,
          end: row.end,
          allDay: true,
          people: MEMBERS.map((m) => m.id),
          creator: actor,
          status: "confirmed",
          review: "approved",
          replies: {},
        });
    }
  } else throw new Error("Unbekannte Aktion.");
  return s;
}
