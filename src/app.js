import "./style.css";
import { pendingInvitations } from "./event-state.js";
import "./week-style.css";
import "./day-badges.css";
import { personDay, WEEK_MEMBER_ORDER } from "./weekly-plan.js";
import * as db from "./store.js";
import {
  MEMBERS,
  person,
  isParent,
  isChild,
  canPlan,
  dayKey,
  addDays,
  monday,
  weekday,
  fmtDay,
  fmtTime,
  berlinTime,
  interval,
  planWeek,
  shiftRecord,
  visibleEvents,
  onDay,
  conflicts,
} from "./domain.js";
import { parseWasteICS } from "./calendar-import.js";

const root = document.querySelector("#app"),
  modal = document.querySelector("#modal");
const paths = {
  home: "M3 11 12 3l9 8M5 10v11h14V10M9 21v-7h6v7",
  calendar:
    "M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14H3V6a2 2 0 0 1 2-2M7 14h2M13 14h2M7 18h2",
  tasks: "M9 5H5v16h14V5h-4M9 3h6v4H9zM8 14l3 3 5-6",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  check: "m4 12 5 5L20 6",
  close: "m6 6 12 12M6 18 18 6",
  maybe: "M9 8a3 3 0 1 1 5 2c-2 1-2 2-2 4M12 18h.01",
  clock: "M12 8v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0",
  people:
    "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75",
  message: "M21 11a8 8 0 0 1-8 8H8l-5 3 2-6a8 8 0 1 1 16-5",
  plus: "M12 5v14M5 12h14",
  left: "m15 6-6 6 6 6",
  right: "m9 6 6 6-6 6",
  work: "M8 6V3h8v3M3 7h18v14H3zM3 12c6 4 12 4 18 0M10 14h4",
  waste: "M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7",
  leaf: "M20 3C10 1 2 8 5 16s16 5 15-13ZM5 20 16 8",
  arrow: "m10 4 8 8-8 8",
  shopping: "M3 3h2l3 12h11l3-9H6M9 20h.01M18 20h.01",
  download: "M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5",
  refresh:
    "M20 7v5h-5M4 17v-5h5M5 8a8 8 0 0 1 13-3l2 3M4 16l2 3a8 8 0 0 0 13-3",
  logout: "M9 3H3v18h6M10 12h12m-5-5 5 5-5 5",
  lock: "M6 10V7a6 6 0 0 1 12 0v3M4 10h16v12H4zM12 15v3",
};
const icon = (name) =>
  `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${paths[name] || paths.calendar}"/></svg>`;
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const names = (ids) => ids.map((id) => person(id)?.name || "").join(", ");
const avatar = (id) =>
  `<span class="avatar" style="background:${person(id)?.color}20;color:${person(id)?.color}">${esc(person(id)?.name.slice(0, 1))}</span>`;
const btn = (label, action, id = "", kind = "") =>
  `<button class="btn ${kind}" data-action="${action}" data-id="${esc(id)}">${label}</button>`;
const field = (label, name, type = "text", value = "", extra = "") =>
  `<label class="field">${label}<input type="${type}" name="${name}" value="${esc(value)}" ${extra}></label>`;
const empty = (text) => `<div class="empty">${icon("leaf")}${text}</div>`;
const section = (title, action = "") =>
  `<div class="section-title"><h2>${title}</h2>${action}</div>`;
const typeNames = {
  action: "Gemeinsame Aktion",
  personal: "Persönlicher Termin",
  absence: "Urlaub / unterwegs",
  school: "Schulfrei / Ferien",
  waste: "Müllabholung",
};
const statusNames = {
  proposal: "Vorschlag",
  confirmed: "Findet statt",
  cancelled: "Abgesagt",
  pending: "Freigabe fehlt",
  rejected: "Nicht freigegeben",
};
const answerNames = { yes: "Dabei", no: "Keine Zeit", maybe: "Vielleicht" };
let route = location.hash.slice(1) || "overview",
  selectedDay = dayKey(),
  month = selectedDay.slice(0, 7),
  calendarPerson = "all",
  calendarView = "week",
  overviewWeek = monday(dayKey()),
  taskFilter = "open",
  shiftWeek = monday(dayKey()),
  busy = false,
  toastTimer,
  lastError = "",
  dialogType = null;
let importedWaste = [];
const events = () => visibleEvents(db.state, db.actor);
const myPending = () => pendingInvitations(db.state, db.actor);
const reviews = () =>
  isParent(db.actor)
    ? db.state.events.filter((e) => e.review === "pending")
    : [];
function toast(message, error = false) {
  const el = document.querySelector("#toast");
  clearTimeout(toastTimer);
  el.textContent = message;
  el.className = "toast show" + (error ? " error" : "");
  toastTimer = setTimeout(
    () => el.classList.remove("show"),
    error ? 8000 : 4000,
  );
}
function when(e) {
  const start = fmtDay(e.start, { weekday: "short" }),
    end =
      dayKey(e.start) !== dayKey(e.end)
        ? ` bis ${fmtDay(e.end, { weekday: "short" })}`
        : "";
  return `${start}${end}${e.allDay ? " · ganztägig" : ` · ${fmtTime(e.start)}–${fmtTime(e.end)} Uhr`}`;
}
function status(e) {
  const key = e.review !== "approved" ? e.review : e.status;
  return `<span class="badge ${key}">${statusNames[key] || typeNames[e.type]}</span>`;
}
function replySummary(e) {
  if (e.type !== "action") return names(e.people);
  if (e.status === "cancelled")
    return "Aktion abgesagt · keine Antwort mehr nötig";
  return e.people
    .map(
      (id) =>
        `${person(id).name}: ${id === e.creator ? "Organisiert" : answerNames[e.replies[id]?.answer] || "Antwort fehlt"}`,
    )
    .join(" · ");
}
function eventCard(e) {
  return `<button class="event-button" data-action="event" data-id="${esc(e.id)}"><div class="row"><div class="row-icon">${icon(e.type === "waste" ? "waste" : e.type === "action" ? "work" : "calendar")}</div><div class="row-copy"><div class="event-heading"><p class="row-title ${e.status === "cancelled" ? "cancelled-title" : ""}">${esc(e.title)}</p>${status(e)}</div><p class="row-sub">${esc(when(e))}</p><p class="row-meta">${esc(replySummary(e))}</p></div></div></button>`;
}
function notice() {
  if (db.mode === "demo")
    return `<div class="notice"><span><strong>Demo-Modus</strong> · Beispieldaten, nur in diesem Browser gespeichert.</span><button class="text-btn" data-action="demo-info">Details</button></div>`;
  return `<div class="sync-bar"><span>${navigator.onLine ? "Gemeinsam verbunden" : "Offline – Stand kann veraltet sein"}</span><button class="text-btn" data-action="refresh">${icon("refresh")} Aktualisieren</button></div>`;
}
function nav() {
  return `<nav class="bottom-nav" aria-label="Hauptnavigation">${[
    ["overview", "Übersicht", "home"],
    ["calendar", "Kalender", "calendar"],
    ["tasks", "Aufgaben", "tasks"],
    ["more", "Mehr", "more"],
  ]
    .map(
      ([key, label, ico]) =>
        `<a href="#${key}" class="nav-item ${route === key || (key === "more" && ["shifts", "family", "shopping", "waste", "approvals", "settings"].includes(route)) ? "active" : ""}" ${route === key ? 'aria-current="page"' : ""}>${icon(ico)}<span>${label}</span>${key === "overview" && myPending().length ? `<span class="nav-count">${myPending().length}</span>` : key === "more" && reviews().length ? `<span class="nav-count">${reviews().length}</span>` : ""}</a>`,
    )
    .join("")}</nav>`;
}
function header(welcome = false) {
  const label =
    {
      overview: "Unser Wochenplan",
      calendar: "Kalender",
      tasks: "Aufgaben",
      shifts: "Schichten planen",
      family: "Unsere Familie",
      shopping: "Einkaufsliste",
      waste: "Abfallkalender",
      approvals: "Kinderfreigaben",
      more: "Mehr",
      settings: "Einstellungen",
    }[route] || "Unser Grundstück";
  return `<header class="header header-compact ${welcome ? "header-welcome" : ""}"><div class="header-top"><a class="wordmark" href="#overview">Hofzeit</a>${welcome ? '<span class="view-label">Unser Grundstück.</span>' : `<div class="header-tools">${db.mode === "demo" ? `<label class="profile-label"><span>Demo</span><select id="person-switch" aria-label="Demo-Person wechseln">${MEMBERS.map((m) => `<option value="${m.id}" ${m.id === db.actor ? "selected" : ""}>${m.name}</option>`).join("")}</select></label>` : `<span class="profile-label">${esc(person(db.actor)?.name)}</span>`}<button class="icon-btn" data-action="logout" aria-label="${db.mode === "demo" ? "Demo verlassen" : "Abmelden"}">${icon("logout")}</button></div>`}</div><div class="header-context"><h1>${welcome ? "Ein Plan für uns alle." : label}</h1><span>${esc(fmtDay(dayKey(), { weekday: "short" }))}</span></div></header>`;
}
function compactInvitations() {
  const pending = myPending(),
    first = pending[0];
  return `${reviews().length ? `<div class="attention-line"><strong>${reviews().length} ${reviews().length === 1 ? "Kindervorschlag wartet" : "Kindervorschläge warten"}</strong><a href="#approvals">Freigeben / prüfen</a></div>` : ""}${first ? `<article class="answer-strip"><div class="answer-strip-title"><div><strong>Deine Antwort fehlt${pending.length > 1 ? ` · ${pending.length} Anfragen` : ""}</strong><p>${esc(person(first.creator).name)}: ${esc(first.title)} · ${esc(fmtDay(first.start, { weekday: "short" }))}, ${fmtTime(first.start)} Uhr</p></div>${btn("Details", "event", first.id, "small outline")}</div><div class="answer-strip-buttons">${btn("Zusagen", "quick-yes", first.id, "small")}${btn("Vielleicht", "quick-maybe", first.id, "small secondary")}${btn("Nicht dabei", "quick-no", first.id, "small secondary")}</div>${pending.length > 1 ? btn("Weitere Anfragen", "inbox", "", "small outline") : ""}</article>` : ""}`;
}
function weekRange() {
  return `${fmtDay(overviewWeek)} – ${fmtDay(addDays(overviewWeek, 6), { year: "numeric" })}`;
}
function weekTable(filtered = false) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(overviewWeek, i));
  const memberIds = WEEK_MEMBER_ORDER.filter(
    (id) => !filtered || calendarPerson === "all" || calendarPerson === id,
  );
  const visible = events();
  const label =
    overviewWeek === monday(dayKey())
      ? "Diese Woche"
      : overviewWeek === addDays(monday(dayKey()), 7)
        ? "Nächste Woche"
        : overviewWeek === addDays(monday(dayKey()), -7)
          ? "Vorige Woche"
          : "Wochenübersicht";
  return `<section class="week-overview" aria-label="Familien-Wochenübersicht"><div class="week-heading"><div><h2>${label}</h2><p>${weekRange()}</p></div>${btn(icon("plus") + "Termin", "new-event", "", "small")}</div><div class="week-navigation"><button class="week-nav-button" data-action="week-prev">${icon("left")}<span>Vorige Woche</span></button><button class="week-current" data-action="week-current" ${overviewWeek === monday(dayKey()) ? "disabled" : ""}>Aktuelle Woche</button><button class="week-nav-button" data-action="week-next"><span>Nächste Woche</span>${icon("right")}</button></div><div class="card week-table-card"><table class="family-week"><caption class="sr-only">${esc(weekRange())}. Schichten, Abwesenheiten und Schule für die Familie. Ein Feld öffnet die Details.</caption><colgroup><col class="member-column">${days.map(() => "<col>").join("")}</colgroup><thead><tr><th scope="col">Wer?</th>${days.map((date) => `<th scope="col" class="${date === dayKey() ? "current-day" : ""}"><button data-action="week-day" data-id="${date}" aria-label="Tagesübersicht ${esc(fmtDay(date, { weekday: "long" }))}" ${date === dayKey() ? 'aria-current="date"' : ""}><span>${fmtDay(date, { weekday: "short", day: undefined, month: undefined }).replace(".", "")}</span><strong>${Number(date.slice(8))}</strong></button></th>`).join("")}</tr></thead><tbody>${memberIds
    .map(
      (id) =>
        `<tr><th scope="row"><span class="week-member">${esc(person(id).name)}</span></th>${days
          .map((date) => {
            const data = personDay(db.state, visible, id, date),
              p = data.primary;
            const description =
              data.entries
                .map(
                  (r) =>
                    `${r.label}${r.time ? " " + r.time : ""}${r.event ? " · " + r.event.title : ""}`,
                )
                .join("; ") || "Nichts eingetragen";
            return `<td class="${date === dayKey() ? "current-day" : ""}"><button class="week-entry week-entry-stack ${data.badges.length > 1 ? "has-many" : ""}" data-action="week-person" data-id="${id}|${date}" aria-label="${esc(person(id).name)}, ${esc(fmtDay(date, { weekday: "long" }))}: ${esc(description)}">${data.badges.length ? data.badges.map((row) => `<span class="week-badge week-${row.kind}"><span class="week-entry-label">${esc(row.badgeLabel || row.label).replace("Schulfrei", "Schul&shy;frei")}</span>${row.time ? `<span class="week-entry-time ${row.continuing ? "continuing" : ""}">${esc(row.time)}</span>` : ""}</span>`).join("") : '<span class="week-entry-label week-empty">–</span>'}</button></td>`;
          })
          .join("")}</tr>`,
    )
    .join(
      "",
    )}</tbody></table></div><p class="week-table-help"><strong>–</strong> nichts eingetragen · Auf ein Feld tippen für Zeiten und Details.</p><details class="school-explanation"><summary>Wie wird Schule angezeigt?</summary><p>Montag bis Freitag gilt als regulärer Schultag, Samstag und Sonntag als schulfrei. Eingetragene Ferien und schulfreie Tage überschreiben diese Grundregel. Ohne Eintrag ist die Verfügbarkeit einer Person nicht bekannt.</p></details></section>`;
}
function overview() {
  const end = addDays(overviewWeek, 6);
  const planned = events()
    .filter(
      (e) =>
        e.review === "approved" &&
        e.status !== "cancelled" &&
        e.type !== "school" &&
        dayKey(e.start) <= end &&
        dayKey(e.end) >= overviewWeek,
    )
    .sort((a, b) => a.start.localeCompare(b.start));
  const drafts = events().filter(
    (e) => e.creator === db.actor && e.review !== "approved",
  );
  return `${compactInvitations()}${weekTable()}<div class="week-bottom-tools"><a href="#shifts" class="btn small outline">${icon("work")}Meine Schichten planen</a><a href="#calendar" class="text-btn">Kalender öffnen</a></div>${planned.length ? `${section("Termine in dieser Woche")}<div class="card">${planned.map(eventCard).join("")}</div>` : '<p class="week-no-events">Keine zusätzlichen Termine in dieser Woche.</p>'}${drafts.length ? `${section("Deine Terminvorschläge")}<div class="card">${drafts.map(eventCard).join("")}</div>` : ""}`;
}
function weekDayDialog(date, memberId) {
  const ids = memberId ? [memberId] : WEEK_MEMBER_ORDER;
  openDialog(
    `${memberId ? esc(person(memberId).name) + " · " : ""}${esc(fmtDay(date, { weekday: "long" }))}`,
    ids
      .map((id) => {
        const data = personDay(db.state, events(), id, date);
        return `<section class="day-person-detail">${!memberId ? `<h3>${esc(person(id).name)}</h3>` : ""}${data.entries.map((row) => (row.event ? eventCard(row.event) : row.shift ? `<div class="day-shift-detail"><strong>${esc(row.shift.name)}</strong><p>${esc(when(row.shift))}</p><p>Losfahren: ${fmtDay(row.shift.departure, { weekday: "short" })} · ${fmtTime(row.shift.departure)} Uhr</p>${row.continuing ? '<p class="hint">Diese Schicht hat am Vorabend begonnen.</p>' : ""}</div>` : `<p><strong>${row.label}</strong> · ${row.kind === "school" ? "regulärer Schultag" : "Wochenende"}<br><span class="hint">Grundregel; Ferien und Ausnahmen bitte im Kalender eintragen.</span></p>`)).join("") || '<p class="muted">Keine Schicht, Abwesenheit oder Termine eingetragen. Das ist keine feste Zusage für eine Aktion.</p>'}</section>`;
      })
      .join("") +
      `<div class="modal-actions">${btn("Termin für diesen Tag", "day-new-event", date)}${btn("Schließen", "close-modal", "", "outline")}</div>`,
  );
}
function calendar() {
  const toggle = `<div class="segment calendar-view-switch" aria-label="Kalenderansicht"><button data-action="calendar-view" data-id="week" class="${calendarView === "week" ? "active" : ""}" aria-pressed="${calendarView === "week"}">Woche</button><button data-action="calendar-view" data-id="month" class="${calendarView === "month" ? "active" : ""}" aria-pressed="${calendarView === "month"}">Monat</button></div>`;
  if (calendarView === "month") return toggle + monthCalendar();
  return `${toggle}<label class="field week-person-filter">Personen anzeigen<select id="calendar-person"><option value="all">Alle Personen</option>${MEMBERS.map((m) => `<option value="${m.id}" ${calendarPerson === m.id ? "selected" : ""}>${m.name}</option>`).join("")}</select></label>${weekTable(true)}`;
}

function calendarItems(date) {
  const es = events().filter(
    (e) =>
      e.review !== "rejected" &&
      onDay(e, date) &&
      (calendarPerson === "all" || e.people.includes(calendarPerson)),
  );
  const ss = db.state.shifts.filter(
    (s) =>
      onDay(s, date) &&
      (calendarPerson === "all" || s.person === calendarPerson),
  );
  return [
    ...es.map((e) => ({
      label: e.title,
      kind:
        e.status === "cancelled"
          ? "cancelled"
          : e.review === "pending"
            ? "pending"
            : "event",
      event: e,
    })),
    ...ss.map((s) => ({
      label: person(s.person).name + " · " + s.name,
      kind: "shift",
      shift: s,
    })),
  ];
}
function monthCalendar() {
  const first = month + "-01",
    gridStart = monday(first),
    monthLabel = fmtDay(first, {
      day: undefined,
      month: "long",
      year: "numeric",
    });
  const items = calendarItems(selectedDay);
  return `<div class="toolbar">${btn(icon("plus") + "Termin erstellen", "new-event")}<span class="spacer"></span><label class="field"><span class="sr-only">Nach Person filtern</span><select id="calendar-person"><option value="all">Alle Personen</option>${MEMBERS.map((m) => `<option value="${m.id}" ${calendarPerson === m.id ? "selected" : ""}>${m.name}</option>`).join("")}</select></label></div><div class="calendar-content"><section><div class="calendar-toolbar"><button class="icon-btn" data-action="month-back" aria-label="Vorheriger Monat">${icon("left")}</button><span class="calendar-month">${monthLabel}</span><button class="icon-btn" data-action="month-next" aria-label="Nächster Monat">${icon("right")}</button>${btn("Heute", "calendar-today", "", "small outline")}</div><div class="card calendar-grid">${["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"].map((d) => `<div class="weekday">${d}</div>`).join("")}${Array.from(
    { length: 42 },
    (_, i) => {
      const date = addDays(gridStart, i),
        rows = calendarItems(date);
      return `<button class="day ${date.slice(0, 7) !== month ? "outside" : ""} ${date === dayKey() ? "today" : ""} ${date === selectedDay ? "chosen" : ""}" data-action="calendar-day" data-id="${date}" aria-label="${fmtDay(date, { weekday: "long" })}, ${rows.length} Einträge" aria-pressed="${date === selectedDay}"><span class="day-number">${Number(date.slice(8))}</span>${rows
        .slice(0, 2)
        .map((r) => `<span class="day-label ${r.kind}">${esc(r.label)}</span>`)
        .join(
          "",
        )}${rows.length > 2 ? `<span class="day-more">+${rows.length - 2} weitere</span>` : ""}</button>`;
    },
  ).join(
    "",
  )}</div><div class="legend"><span>Termine</span><span class="shift">Schichten</span><span class="pending">Freigabe fehlt</span></div><p class="hint">Tippe auf einen Tag. Darunter stehen alle Einträge mit Namen und Uhrzeiten. „Schulfrei“ ist keine automatische Zusage für eine Aktion.</p></section><section class="day-detail">${section(fmtDay(selectedDay, { weekday: "long" }))}<div class="card">${items.map((row) => (row.event ? eventCard(row.event) : `<div class="row"><div class="row-icon">${icon("work")}</div><div><p class="row-title">${person(row.shift.person).name} · ${esc(row.shift.name)}</p><p class="row-sub">${esc(when(row.shift))}</p><p class="row-meta">Losfahren: ${fmtDay(row.shift.departure, { weekday: "short" })} · ${fmtTime(row.shift.departure)} Uhr</p></div></div>`)).join("") || empty("Für diesen Tag ist nichts eingetragen.")}</div></section></div>`;
}
function taskCard(t) {
  return `<div class="row task-row ${t.done ? "done" : ""}"><div class="task-check ${t.done ? "checked" : ""}" aria-hidden="true">${t.done ? icon("check") : ""}</div><div class="task-copy"><p class="row-title">${esc(t.title)}</p>${t.description ? `<p class="row-sub">${esc(t.description)}</p>` : ""}<p class="row-meta">${t.assignee ? `Übernommen von ${person(t.assignee).name}` : "Noch niemand zuständig"} · von ${person(t.creator).name}</p><div class="task-actions">${!t.assignee && !t.done ? btn("Übernehme ich", "task-claim", t.id, "small outline") : ""}${t.assignee === db.actor || t.creator === db.actor ? `${btn(t.done ? "Wieder öffnen" : "Als erledigt markieren", "task-done", t.id, "small " + (t.done ? "outline" : ""))}${t.assignee && !t.done ? btn("Wieder freigeben", "task-release", t.id, "small outline") : ""}` : ""}</div></div></div>`;
}
function tasks() {
  const rows = db.state.tasks.filter((t) =>
    taskFilter === "done"
      ? t.done
      : taskFilter === "mine"
        ? !t.done && t.assignee === db.actor
        : !t.done,
  );
  return `<div class="toolbar"><h2>Zusammen anpacken</h2>${!isChild(db.actor) ? btn(icon("plus") + "Aufgabe erstellen", "new-task") : ""}</div><div class="segment" aria-label="Aufgaben filtern">${[
    ["open", "Offene Aufgaben"],
    ["mine", "Meine Aufgaben"],
    ["done", "Erledigt"],
  ]
    .map(
      ([id, label]) =>
        `<button data-action="task-filter" data-id="${id}" class="${taskFilter === id ? "active" : ""}" aria-pressed="${taskFilter === id}">${label}</button>`,
    )
    .join(
      "",
    )}</div><div class="card">${rows.map(taskCard).join("") || empty("Hier gibt es gerade keine Aufgaben.")}</div><p class="hint">Gemeinsame Arbeiten mit festem Termin planst du im Kalender als „Gemeinsame Aktion“.</p>`;
}
function shifts() {
  const templates = db.state.templates.filter((t) => t.person === db.actor),
    own = db.state.shifts.filter((s) => s.person === db.actor),
    mon = monday(shiftWeek);
  const sunday = own.find((s) => s.date === addDays(mon, -1));
  return `${sunday ? `<div class="help"><strong>Beginn vor dieser Woche:</strong> Sonntag, ${fmtDay(sunday.start)} · ${esc(sunday.name)} ${fmtTime(sunday.start)} bis Montag ${fmtTime(sunday.end)} Uhr · losfahren ${fmtTime(sunday.departure)} Uhr. ${btn("Ändern", "shift-edit", sunday.id, "small outline")}</div>` : ""}<div class="toolbar"><h2>Deine Arbeitswoche</h2>${btn("Zusatzschicht / einzelner Tag", "single-shift", "", "small outline")}</div><p class="hint">Die Wochenübersicht zeigt jeden Dienst an seinem Starttag. Nachtschichten laufen bis zum folgenden Morgen.</p><div class="week-grid">${Array.from(
    { length: 7 },
    (_, i) => {
      const date = addDays(mon, i),
        rows = own.filter((s) => s.date === date);
      return `<div class="week-cell"><small>${fmtDay(date, { weekday: "short", day: undefined, month: undefined })}</small><strong>${Number(date.slice(8))}</strong>${rows.map((s) => `<span class="shift-tag">${esc(s.name)}</span><p>${fmtTime(s.start)}–${fmtTime(s.end)}</p>${s.date === date ? `<button class="text-btn" data-action="shift-edit" data-id="${s.id}">Ändern</button>` : "<p>vom Vorabend</p>"}`).join("") || "<p>Keine Schicht</p>"}</div>`;
    },
  ).join(
    "",
  )}</div><div class="two-col"><section class="card pad"><h3>Eine Woche eintragen</h3><form id="week-form">${field("Woche ab Montag", "week", "date", mon, "required")}<label class="field">Schichtvorlage<select name="template" required ${!templates.length ? "disabled" : ""}>${templates.map((t) => `<option value="${esc(t.id)}">${esc(t.name)} · ${t.start}–${t.end}</option>`).join("") || "<option>Noch keine Vorlage angelegt</option>"}</select></label><div id="sunday-options" ${db.actor === "ric" && templates[0]?.id === "ric-night" ? "" : "hidden"}><label class="field">Nachtbeginn am Sonntag<select name="sunday"><option value="21:45">21:45 Uhr · losfahren 20:45 Uhr</option><option value="19:45">19:45 Uhr · losfahren 18:45 Uhr</option><option value="18:45">18:45 Uhr · losfahren 17:45 Uhr</option></select></label><p class="hint">Nachtwoche: Sonntagabend bis Freitagmorgen. Reguläres Ende auch bei früherem Sonntagbeginn: 05:45 Uhr.</p></div><div id="workdays"><p class="small"><strong>Arbeitstage</strong></p><div class="weekday-checks">${[1, 2, 3, 4, 5, 6, 0].map((n, i) => `<label><input type="checkbox" name="days" value="${n}" ${i < 5 ? "checked" : ""}>${["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"][i]}</label>`).join("")}</div></div><p class="hint">Ersetzt die Schichten von Sonntag vor dieser Woche bis Samstag. Einzelne Zusatzschichten danach ergänzen. Die Woche ist nach dem Datum ihres Montags benannt.</p><div class="form-error" role="alert"></div><button class="btn" type="submit" ${!templates.length ? "disabled" : ""}>Woche übernehmen</button></form></section><section><div class="card pad"><div class="event-heading"><h3>Deine Schichtvorlagen</h3>${btn("Vorlage hinzufügen", "new-template", "", "small outline")}</div>${templates.length ? templates.map((t) => `<div class="row"><div class="row-copy"><p class="row-title">${esc(t.name)}</p><p class="row-sub">${t.start}–${t.end} Uhr</p><p class="row-meta">Hinfahrt: ${t.commute} Minuten</p></div></div>`).join("") : empty("Lege deine Dienste einmal mit Namen und Uhrzeiten an. Danach wählst du sie mit einem Klick aus.")}</div><div class="help">Nur du kannst deine Arbeitsvorlagen und Schichten ändern. Die Familie sieht die eingetragenen Zeiten im gemeinsamen Kalender. Schlaf- und Rückfahrtzeiten sind nicht automatisch eingeplant.</div></section></div>`;
}
function family() {
  return `${section("Zwei Haushalte. Ein gemeinsamer Plan.")}<div class="availability-grid">${MEMBERS.map((m) => `<article class="person-card">${avatar(m.id)}<h3>${m.name}</h3><p>${m.household}</p><p>${m.role === "parent" ? "Elternteil · Kinderfreigaben" : m.role === "child" ? "Eigene Terminvorschläge" : "Erwachsene Person"}</p></article>`).join("")}</div><div class="help"><strong>So bleiben Kindertermine übersichtlich:</strong> Tayler und Fee können eigene Termine vorschlagen. Ric oder Nadine gibt sie frei. Vorher sehen sie nur das jeweilige Kind und die beiden Elternteile. Änderungen durch ein Kind brauchen erneut eine Freigabe. Auf Einladungen können beide selbst antworten.</div>${isParent(db.actor) ? `<a class="btn" href="#approvals">Vorschläge prüfen (${reviews().length})</a>` : ""}`;
}
function approvals() {
  const pending = reviews();
  return isParent(db.actor)
    ? `${section("Terminvorschläge der Kinder")}<div class="card">${pending.map((e) => `<article class="review-card"><div class="event-heading"><h3>${esc(e.title)}</h3>${status(e)}</div><p class="row-sub">${person(e.creator).name} · ${esc(when(e))}</p>${e.description ? `<p class="hint">${esc(e.description)}</p>` : ""}<div class="split-actions">${btn("Freigeben", "approve", e.id)}${btn("Nicht freigeben", "reject", e.id, "outline")}${btn("Details / bearbeiten", "event", e.id, "outline")}</div></article>`).join("") || empty("Es warten keine Vorschläge auf Freigabe.")}</div>`
    : empty("Kinderfreigaben sind nur für Ric und Nadine verfügbar.");
}
function shopping() {
  const items = [...db.state.shopping].sort(
    (a, b) => Number(a.done) - Number(b.done),
  );
  return `${section("Was brauchen wir?")}<form id="shopping-form" class="form-inline">${field("Artikel ergänzen", "title", "text", "", 'required maxlength="160" placeholder="Zum Beispiel Milch, Brot …"')}<button class="btn" type="submit">Hinzufügen</button></form><div class="card">${items.map((item) => `<div class="row task-row ${item.done ? "done" : ""}"><button class="task-check ${item.done ? "checked" : ""}" data-action="shopping-toggle" data-id="${item.id}" aria-label="${esc(item.title)} ${item.done ? "wieder öffnen" : "als gekauft markieren"}" aria-pressed="${item.done}">${item.done ? icon("check") : ""}</button><div class="row-copy"><p class="row-title">${esc(item.title)}</p><p class="row-meta">Eingetragen von ${person(item.creator).name}</p></div><span class="badge ${item.done ? "confirmed" : ""}">${item.done ? "Gekauft" : "Offen"}</span></div>`).join("") || empty("Die Einkaufsliste ist leer.")}</div><div class="help">Eine Einkaufsfahrt kannst du als gemeinsame Aktion im Kalender ankündigen. Die Artikel stehen hier auf der gemeinsamen Liste.</div>`;
}
function waste() {
  const rows = events()
    .filter((e) => e.type === "waste" && e.end >= new Date().toISOString())
    .sort((a, b) => a.start.localeCompare(b.start));
  return `<div class="toolbar"><h2>Abholtermine</h2>${!isChild(db.actor) ? btn("Abfallkalender importieren", "import-waste", "", "small") : ""}</div><div class="card">${rows.slice(0, 60).map(eventCard).join("") || empty("Noch keine Abholtermine eingetragen. Importiere die .ics-Datei deines Entsorgers.")}</div><div class="help">Importierte Abholtermine erscheinen bei allen im Kalender und auf der Übersicht. Wiederholungen werden für die kommenden 18 Monate übernommen. Noch keine Push-Erinnerungen – dafür kannst du weiterhin deinen bisherigen Abfallkalender verwenden.</div>`;
}
function more() {
  return `<div class="menu-grid">${[["shifts", "work", "Schichten planen", "Wochen, Vorlagen und Zusatzschichten"], ["family", "people", "Unsere Familie", "Personen und Zuständigkeiten"], ["shopping", "shopping", "Einkaufsliste", "Gemeinsam ergänzen und abhaken"], ["waste", "waste", "Abfallkalender", "Abholtermine und Kalenderimport"], ...(isParent(db.actor) ? [["approvals", "lock", "Kinderfreigaben", `${reviews().length} offene Vorschläge`]] : []), ["settings", "more", "Einstellungen", "App installieren und Zugang verwalten"]].map(([r, i, t, d]) => `<a class="card menu-card" href="#${r}">${icon(i)}<div><h3>${t}</h3><p>${d}</p></div></a>`).join("")}</div>`;
}
function settings() {
  return `<div class="two-col"><section class="card pad"><h3>Hofzeit auf dem Startbildschirm</h3><div class="install-help"><p><strong>Android:</strong> Im Browsermenü „App installieren“ oder „Zum Startbildschirm hinzufügen“ wählen.</p><p><strong>iPhone:</strong> In Safari „Teilen“ und anschließend „Zum Home-Bildschirm“ wählen.</p></div><p class="hint">Hofzeit benötigt für gemeinsame Daten eine Internetverbindung. Offline-Anzeige und Push-Mitteilungen gehören noch nicht zu dieser Version.</p></section><section class="card pad"><h3>Dein Zugang</h3><p>${db.mode === "demo" ? "Du probierst die App mit lokalen Beispieldaten aus. Der Personenwechsel ist kein echter Login." : `Du bist als <strong>${person(db.actor).name}</strong> angemeldet. Dein Zugang wird serverseitig einer festen Person zugeordnet.`}</p><div class="split-actions">${btn(db.mode === "demo" ? "Demo verlassen" : "Abmelden", "logout", "", "outline")}${db.mode === "demo" ? btn("Demo zurücksetzen", "reset-demo", "", "danger") : ""}</div><div class="divider"></div><h3>Deine Daten sichern</h3><p class="hint">Lädt den für dich sichtbaren Stand als JSON herunter. Die Datei enthält persönliche Termine – bitte privat aufbewahren. In dieser Version gibt es noch keinen Wiederherstellungsimport.</p>${btn(icon("download") + "Stand herunterladen", "export", "", "outline")}</section></div>`;
}
function welcome() {
  return `${header(true)}<main class="content"><section class="card welcome"><h2>Willkommen bei Hofzeit.</h2><p>Unser gemeinsamer Plan für Familie und Grundstück.</p>${db.configured ? `<form id="login-form"><label class="field">Dein Name<select name="name" required autocomplete="username"><option value="">Bitte auswählen</option>${MEMBERS.map((m) => `<option value="${m.name}">${m.name}</option>`).join("")}</select></label>${field("Deine PIN", "pin", "password", "", 'required inputmode="numeric" pattern="[0-9]{4,12}" minlength="4" maxlength="12" autocomplete="current-password"')}<p class="hint">Beim allerersten Login: Start-PIN 1234. Anschließend legst du sofort deine eigene PIN fest.</p><div class="form-error" role="alert"></div><button class="btn" type="submit">Anmelden</button></form><button class="text-btn" data-action="pin-help">PIN vergessen?</button>` : `<div class="help">Der Familienzugang wird noch eingerichtet.</div>`}<div class="divider"></div>${btn("Demo ausprobieren", "enter-demo", "", "outline")}<p class="fine-print">Die Demo enthält Beispieldaten und speichert nur in diesem Browser.</p>${lastError ? `<div class="help error" role="alert">${esc(lastError)}</div>` : ""}</section></main>`;
}
function pinChangeScreen() {
  return `${header(true)}<main class="content"><section class="card welcome"><h2>Deine eigene PIN, ${esc(person(db.actor)?.name)}.</h2><p>Bevor es losgeht, ersetze bitte die Start-PIN. Deine Familiendaten werden erst danach freigeschaltet.</p><form id="pin-form">${field("Neue PIN · 4 bis 12 Ziffern", "pin", "password", "", 'required inputmode="numeric" pattern="[0-9]{4,12}" minlength="4" maxlength="12" autocomplete="new-password"')}${field("Neue PIN wiederholen", "confirmPin", "password", "", 'required inputmode="numeric" pattern="[0-9]{4,12}" minlength="4" maxlength="12" autocomplete="new-password"')}<div class="form-error" role="alert"></div><button class="btn" type="submit">PIN festlegen und starten</button></form>${btn("Abmelden", "logout", "", "outline")}</section></main>`;
}
function render(error) {
  if (error) {
    lastError = error.message;
    toast(error.message, true);
  }
  if (db.mode === "pin-change") {
    root.innerHTML = pinChangeScreen();
    return;
  }
  if (!db.actor || !db.state || db.mode === "welcome") {
    root.innerHTML = welcome();
    return;
  }
  const views = {
    overview,
    calendar,
    tasks,
    shifts,
    family,
    shopping,
    waste,
    approvals,
    more,
    settings,
  };
  if (!views[route]) route = "overview";
  root.innerHTML = `${header()}<main class="content" id="main">${notice()}${lastError ? `<div class="notice error" role="alert"><span>${esc(lastError)}</span><button class="text-btn" data-action="clear-error">Schließen</button></div>` : ""}${views[route]()}${db.mode === "live" ? `<p class="sync-status">Stand: ${db.lastSync ? fmtTime(db.lastSync.toISOString()) : "–"} Uhr · automatische Aktualisierung alle 30 Sekunden</p>` : ""}</main>${nav()}`;
  syncWeekFields();
}
function openDialog(title, body, kind = "generic") {
  dialogType = kind;
  modal.innerHTML = `<div class="modal-head"><h2 id="dialog-title">${title}</h2><button class="icon-btn" data-action="close-modal" aria-label="Fenster schließen">${icon("close")}</button></div>${body}`;
  if (!modal.open) modal.showModal();
}
function closeDialog() {
  modal.close();
  dialogType = null;
}
function organizerControls(e) {
  if (
    e.creator !== db.actor ||
    isChild(db.actor) ||
    e.type !== "action" ||
    e.review !== "approved"
  )
    return "";
  return `<section class="organizer-controls"><strong>Du organisierst diese Aktion.</strong><p>${e.status === "cancelled" ? "Die Aktion ist für alle abgesagt." : "Hier entscheidest du, ob die Aktion für alle stattfindet."}</p><div class="split-actions">${e.status === "proposal" ? btn("Aktion bestätigen", "confirm-event", e.id) : ""}${e.status !== "cancelled" ? btn("Aktion für alle absagen", "cancel-event", e.id, "danger") : btn("Wieder als Vorschlag öffnen", "reopen-event", e.id, "outline")}</div></section>`;
}
function eventDialog(id) {
  const e = events().find((x) => x.id === id);
  if (!e) {
    toast("Dieser Termin ist nicht mehr verfügbar.", true);
    return;
  }
  const canEdit =
      e.creator === db.actor || (isParent(db.actor) && isChild(e.creator)),
    invited =
      e.people.includes(db.actor) &&
      e.creator !== db.actor &&
      e.type === "action" &&
      e.review === "approved" &&
      e.status !== "cancelled";
  const collisions = conflicts(db.state, e),
    current = e.replies[db.actor] || {};
  openDialog(
    esc(e.title),
    `${status(e)}<div class="detail-line">${icon("calendar")}<span>${esc(when(e))}</span></div><div class="detail-line">${icon("people")}<span>${e.type === "action" ? "Eingeladen:" : "Betrifft:"} ${esc(names(e.people))}</span></div><p class="hint">${typeNames[e.type]} · erstellt von ${person(e.creator).name}</p>${organizerControls(e)}${e.description ? `<p class="detail-description">${esc(e.description)}</p>` : ""}${e.review === "pending" ? '<div class="help warning">Dieser Vorschlag ist noch nicht für die Familie freigegeben.</div>' : ""}${collisions.length ? `<div class="help warning"><strong>Es gibt Überschneidungen:</strong><ul>${collisions.map((s) => `<li>${esc(s)}</li>`).join("")}</ul>Die betroffenen Personen entscheiden selbst, ob sie teilnehmen können.</div>` : ""}${invited ? `<div class="divider"></div><h3>Deine Antwort</h3><p class="hint">${current.seen ? "Als gesehen markiert." : "Noch nicht als gesehen markiert."} Gesehen bedeutet keine Zusage.</p>${!current.seen ? btn("Als gesehen markieren", "seen", id, "small outline") : ""}<label class="field">Kommentar (optional)<textarea id="reply-note" maxlength="500" placeholder="Zum Beispiel: Ich kann erst ab 11 Uhr.">${esc(current.note || "")}</textarea></label><div class="response-buttons">${["yes", "maybe", "no"].map((a, i) => btn([icon("check") + "Zusagen", icon("maybe") + "Vielleicht", icon("close") + "Nicht dabei"][i], "reply-" + a, id, current.answer === a ? "selected" : "secondary")).join("")}</div>` : ""}${
      e.type === "action"
        ? `<div class="divider"></div><h3>Rückmeldungen</h3>${e.people
            .map((id) => {
              const r = e.replies[id] || {};
              return `<div class="reply-row">${avatar(id)}<div><strong>${person(id).name}</strong>${r.note ? `<p class="note">${esc(r.note)}</p>` : ""}</div><div class="reply-status">${id === e.creator ? "Organisiert" : answerNames[r.answer] || "Antwort fehlt"}<small>${id === e.creator ? "Erstellt die Aktion" : r.seen ? "Gesehen" : "Noch nicht gesehen"}</small></div></div>`;
            })
            .join("")}`
        : ""
    }${isParent(db.actor) && e.review === "pending" ? `<div class="split-actions">${btn("Freigeben", "approve", id)}${btn("Nicht freigeben", "reject", id, "outline")}</div>` : ""}${canEdit ? `<div class="modal-actions">${btn("Bearbeiten", "edit-event", id, "outline")}${btn("Löschen", "delete-event", id, "danger")}</div>` : ""}`,
    "event:" + id,
  );
}
function eventForm(id = "", defaultType = "") {
  const e = id ? events().find((e) => e.id === id) : null,
    child = isChild(db.actor),
    date = e ? dayKey(e.start) : selectedDay,
    endDate = e ? dayKey(e.end) : date;
  openDialog(
    e ? "Termin bearbeiten" : child ? "Termin vorschlagen" : "Termin erstellen",
    `<form id="event-form"><input type="hidden" name="id" value="${esc(id)}"><label class="field">Was möchtest du eintragen?<select name="type" id="event-type">${Object.entries(
      typeNames,
    )
      .filter(
        ([k]) =>
          k !== "waste" && (!child || ["personal", "absence"].includes(k)),
      )
      .map(
        ([k, v]) =>
          `<option value="${k}" ${k === (e?.type || defaultType || (child ? "personal" : "action")) ? "selected" : ""}>${v}</option>`,
      )
      .join(
        "",
      )}</select></label>${field("Titel", "title", "text", e?.title || "", 'required maxlength="160" placeholder="Zum Beispiel Holz sägen"')}<label class="check"><input type="checkbox" name="allDay" id="all-day" ${e?.allDay ? "checked" : ""}>Ganztägig</label><div class="form-grid">${field("Beginn am", "date", "date", date, "required")}${field("Ende am", "endDate", "date", endDate, "required")}</div><div class="form-grid" id="time-fields" ${e?.allDay ? "hidden" : ""}>${field("Beginn um", "startTime", "time", e && !e.allDay ? fmtTime(e.start) : "09:00", "required")}${field("Ende um", "endTime", "time", e && !e.allDay ? fmtTime(e.end) : "12:00", "required")}</div><label class="field">Beschreibung (optional)<textarea name="description" maxlength="2000">${esc(e?.description || "")}</textarea></label><p><strong id="people-label">Wen möchtest du einladen?</strong></p><div class="people-picks">${MEMBERS.filter(
      (m) => !child || m.id === db.actor,
    )
      .map(
        (m) =>
          `<label class="person-pick"><input type="checkbox" name="people" value="${m.id}" ${(e ? e.people.includes(m.id) : m.id === db.actor) ? "checked" : ""}>${m.name}</label>`,
      )
      .join(
        "",
      )}</div>${child ? '<div class="help">Ric oder Nadine muss deinen Vorschlag freigeben, bevor die anderen ihn sehen können.</div>' : ""}${e ? '<div class="help warning">Eine Änderung setzt bisherige Rückmeldungen zurück. Die Eingeladenen müssen erneut antworten. Ändert ein Kind den Termin, ist eine neue Freigabe nötig.</div>' : ""}<div class="form-error" role="alert"></div><div class="modal-actions">${btn("Abbrechen", "close-modal", "", "outline")}<button class="btn" type="submit">${child ? "Zur Freigabe vorschlagen" : "Termin speichern"}</button></div></form>`,
    "event-form",
  );
  syncEventFields();
}
function simpleTaskForm() {
  openDialog(
    "Aufgabe erstellen",
    `<form id="task-form">${field("Was soll erledigt werden?", "title", "text", "", 'required maxlength="160"')}<label class="field">Hinweise (optional)<textarea name="description" maxlength="1000"></textarea></label><div class="form-error" role="alert"></div><div class="modal-actions">${btn("Abbrechen", "close-modal", "", "outline")}<button class="btn" type="submit">Aufgabe einstellen</button></div></form>`,
  );
}
function templateForm() {
  openDialog(
    "Schichtvorlage anlegen",
    `<form id="template-form">${field("Name der Vorlage", "name", "text", "", 'required maxlength="60" placeholder="Zum Beispiel Kita – früher Dienst"')}<div class="form-grid">${field("Beginn", "start", "time", "07:00", "required")}${field("Ende", "end", "time", "15:00", "required")}</div>${field("Hinfahrt in Minuten", "commute", "number", "0", 'required min="0" max="240" step="1"')}<p class="hint">Bei einem Ende vor dem Beginn geht die Schicht über Mitternacht.</p><div class="form-error" role="alert"></div><div class="modal-actions">${btn("Abbrechen", "close-modal", "", "outline")}<button class="btn" type="submit">Vorlage speichern</button></div></form>`,
  );
}
function singleShift(id = "") {
  const s = db.state.shifts.find((s) => s.id === id),
    ts = db.state.templates.filter((t) => t.person === db.actor);
  openDialog(
    s ? "Schicht ändern" : "Einzelne Schicht eintragen",
    `<form id="single-shift-form">${field("Datum des Schichtbeginns", "date", "date", s?.date || selectedDay, "required")}<label class="field">Vorlage (optional)<select name="preset" id="single-preset"><option value="">Eigene Zeiten</option>${ts.map((t) => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join("")}</select></label>${field("Bezeichnung", "name", "text", s?.name || "Zusatzschicht", 'required maxlength="60"')}<div class="form-grid">${field("Beginn", "start", "time", s ? fmtTime(s.start) : "05:45", "required")}${field("Ende", "end", "time", s ? fmtTime(s.end) : "13:45", "required")}</div>${field("Hinfahrt in Minuten", "commute", "number", s ? String((new Date(s.start) - new Date(s.departure)) / 60000) : db.actor === "ric" ? "60" : "0", 'required min="0" max="240"')}<input type="hidden" name="previous" value="${esc(id)}"><p class="hint">Eine Nachtschicht von Freitag auf Samstag wird mit dem Datum des Freitags eingetragen.</p><div class="form-error" role="alert"></div><div class="modal-actions">${s ? btn("Schicht löschen", "delete-shift", s.id, "danger") : ""}${btn("Abbrechen", "close-modal", "", "outline")}<button class="btn" type="submit">Schicht speichern</button></div></form>`,
  );
}
function wasteImportDialog() {
  importedWaste = [];
  openDialog(
    "Abfallkalender importieren",
    `<p class="hint">Lade die iCalendar-Datei (.ics) deines Entsorgers herunter und wähle sie hier aus. Es werden ausschließlich Abholtermine importiert; vorhandene Termine bleiben erhalten.</p><label class="field">Kalenderdatei auswählen<input type="file" id="ics-file" accept=".ics,text/calendar"></label><div id="import-preview"></div><div class="form-error" role="alert"></div><div class="modal-actions">${btn("Abbrechen", "close-modal", "", "outline")}<button class="btn" id="import-confirm" data-action="confirm-import" disabled>Termine übernehmen</button></div>`,
  );
}
function syncEventFields() {
  const form = document.querySelector("#event-form");
  if (!form) return;
  form.querySelector("#time-fields").hidden = form.elements.allDay.checked;
  form.querySelector("#people-label").textContent =
    form.elements.type.value === "action"
      ? "Wen möchtest du einladen?"
      : "Wen betrifft der Eintrag?";
}
function syncWeekFields() {
  const f = document.querySelector("#week-form");
  if (!f) return;
  const night = db.actor === "ric" && f.elements.template.value === "ric-night";
  document.querySelector("#sunday-options").hidden = !night;
  document.querySelector("#workdays").hidden = night;
}
async function mutate(op, p, message, keep = false) {
  await db.command(op, p);
  lastError = "";
  if (!keep) closeDialog();
  if (message) toast(message);
}
async function handleAction(action, id, el) {
  if (["week-prev", "week-next", "week-current"].includes(action)) {
    overviewWeek =
      action === "week-current"
        ? monday(dayKey())
        : addDays(overviewWeek, action === "week-next" ? 7 : -7);
    render();
    return;
  }
  if (action === "week-person") {
    const [member, date] = id.split("|");
    weekDayDialog(date, member);
    return;
  }
  if (action === "week-day") {
    weekDayDialog(id);
    return;
  }
  if (action === "day-new-event") {
    selectedDay = id;
    eventForm();
    return;
  }
  if (action === "calendar-view") {
    calendarView = id;
    render();
    return;
  }

  if (action === "enter-demo") {
    lastError = "";
    db.enterDemo();
    return;
  }
  if (action === "close-modal") {
    closeDialog();
    return;
  }
  if (action === "logout") {
    closeDialog();
    await db.leave();
    return;
  }
  if (action === "clear-error") {
    lastError = "";
    render();
    return;
  }
  if (action === "refresh") {
    await db.refresh();
    lastError = "";
    render();
    toast("Familienstand aktualisiert.");
    return;
  }
  if (action === "demo-info") {
    openDialog(
      "Du probierst Hofzeit aus.",
      `<p>Alle Namen gehören zur geplanten Familie. Die Termine und Aufgaben sind Beispieldaten.</p><p>Du kannst oben die Person wechseln, um Einladungen und Kinderfreigaben auszuprobieren. Dieser Wechsel ist kein Login und bietet keinen Zugriffsschutz.</p><p>Änderungen bleiben nur in diesem Browser. Für getrennte Familienzugänge und gemeinsame Daten muss die Supabase-Anbindung eingerichtet werden.</p><div class="modal-actions">${btn("Verstanden", "close-modal")}</div>`,
    );
    return;
  }
  if (action === "reset-demo") {
    openDialog(
      "Demo zurücksetzen?",
      `<p>Deine lokalen Demo-Änderungen werden durch die Beispieldaten ersetzt. Gemeinsame Familiendaten sind davon nicht betroffen.</p><div class="modal-actions">${btn("Abbrechen", "close-modal", "", "outline")}${btn("Demo wirklich zurücksetzen", "reset-confirm", "", "danger")}</div>`,
    );
    return;
  }
  if (action === "reset-confirm") {
    db.resetDemo();
    closeDialog();
    toast("Demo zurückgesetzt.");
    return;
  }
  if (action === "new-event") {
    eventForm();
    return;
  }
  if (action === "edit-event") {
    eventForm(id);
    return;
  }
  if (action === "event") {
    eventDialog(id);
    return;
  }
  if (action === "inbox") {
    openDialog(
      "Deine offenen Einladungen",
      `<div>${myPending().map(eventCard).join("")}</div>`,
    );
    return;
  }
  if (action.startsWith("quick-") || action.startsWith("reply-")) {
    const answer = action.replace("quick-", "").replace("reply-", "");
    const note = document.querySelector("#reply-note")?.value || "";
    const ownCancellation =
      answer === "no" &&
      events().find((e) => e.id === id)?.creator === db.actor;
    await mutate(
      ownCancellation ? "event.status" : "event.reply",
      ownCancellation ? { id, status: "cancelled" } : { id, answer, note },
      "Deine Antwort ist gespeichert.",
    );
    return;
  }
  if (action === "seen") {
    await mutate("event.seen", { id }, "Als gesehen markiert.", true);
    eventDialog(id);
    return;
  }
  if (["confirm-event", "cancel-event", "reopen-event"].includes(action)) {
    await mutate(
      "event.status",
      {
        id,
        status: {
          "confirm-event": "confirmed",
          "cancel-event": "cancelled",
          "reopen-event": "proposal",
        }[action],
      },
      "Terminstatus gespeichert.",
    );
    return;
  }
  if (action === "approve" || action === "reject") {
    await mutate(
      "event.review",
      { id, review: action === "approve" ? "approved" : "rejected" },
      action === "approve"
        ? "Termin für die Familie freigegeben."
        : "Vorschlag nicht freigegeben.",
    );
    return;
  }
  if (action === "delete-event") {
    openDialog(
      "Termin löschen?",
      `<p>Der Termin und seine Rückmeldungen werden entfernt.</p><div class="modal-actions">${btn("Abbrechen", "close-modal", "", "outline")}${btn("Termin löschen", "delete-event-confirm", id, "danger")}</div>`,
    );
    return;
  }
  if (action === "delete-event-confirm") {
    await mutate("event.delete", { id }, "Termin gelöscht.");
    return;
  }
  if (action === "new-task") {
    simpleTaskForm();
    return;
  }
  if (action === "task-filter") {
    taskFilter = id;
    render();
    return;
  }
  if (
    action === "task-claim" ||
    action === "task-done" ||
    action === "task-release"
  ) {
    await mutate(
      {
        "task-claim": "task.claim",
        "task-done": "task.done",
        "task-release": "task.release",
      }[action],
      { id },
      "Aufgabe aktualisiert.",
      true,
    );
    return;
  }
  if (action === "calendar-day") {
    selectedDay = id;
    render();
    return;
  }
  if (action === "calendar-today") {
    selectedDay = dayKey();
    month = selectedDay.slice(0, 7);
    render();
    return;
  }
  if (action === "month-back" || action === "month-next") {
    const d = new Date(month + "-15T12:00Z");
    d.setUTCMonth(d.getUTCMonth() + (action === "month-next" ? 1 : -1));
    month = d.toISOString().slice(0, 7);
    selectedDay = month + "-01";
    render();
    return;
  }
  if (action === "single-shift" || action === "shift-edit") {
    singleShift(id);
    return;
  }
  if (action === "new-template") {
    templateForm();
    return;
  }
  if (action === "delete-shift") {
    await mutate("shift.delete", { id }, "Schicht gelöscht.");
    return;
  }
  if (action === "shopping-toggle") {
    await mutate("shopping.toggle", { id }, "", true);
    return;
  }
  if (action === "import-waste") {
    wasteImportDialog();
    return;
  }
  if (action === "confirm-import") {
    await mutate(
      "waste.import",
      { events: importedWaste },
      "Abholtermine übernommen.",
    );
    return;
  }
  if (action === "export") {
    const snapshot = {
      exportedAt: new Date().toISOString(),
      mode: db.mode,
      person: db.actor,
      ...db.state,
      events: events(),
    };
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob),
      a = document.createElement("a");
    a.href = url;
    a.download = `hofzeit-${dayKey()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    return;
  }
  if (action === "pin-help") {
    openDialog(
      "PIN vergessen?",
      "<p>Bitte Ric um Hilfe. Eine PIN kann nicht angezeigt werden. Das Zurücksetzen erfolgt über die private Supabase-Verwaltung; danach wird wieder eine neue eigene PIN verlangt.</p>",
    );
    return;
  }
}
document.addEventListener("click", async (e) => {
  const el = e.target.closest("[data-action]");
  if (!el || busy) return;
  const { action, id } = el.dataset;
  try {
    busy = true;
    el.disabled = true;
    await handleAction(action, id, el);
  } catch (error) {
    toast(error.message, true);
    const target = modal.open ? modal.querySelector(".form-error") : null;
    if (target) target.textContent = error.message;
  } finally {
    busy = false;
    if (el.isConnected && el.id !== "import-confirm") el.disabled = false;
  }
});
document.addEventListener("change", async (e) => {
  const el = e.target;
  if (el.id === "person-switch") {
    db.switchActor(el.value);
    return;
  }
  if (el.id === "calendar-person") {
    calendarPerson = el.value;
    render();
    return;
  }
  if (el.id === "all-day" || el.id === "event-type") {
    syncEventFields();
    return;
  }
  if (el.closest("#week-form")) {
    if (el.name === "week") {
      shiftWeek = monday(el.value);
      render();
    } else syncWeekFields();
    return;
  }
  if (el.id === "single-preset") {
    const t = db.state.templates.find((t) => t.id === el.value);
    if (t) {
      const f = el.form;
      for (const k of ["name", "start", "end", "commute"])
        f.elements[k].value = t[k];
    }
    return;
  }
  if (el.id === "ics-file") {
    const preview = document.querySelector("#import-preview"),
      button = document.querySelector("#import-confirm");
    button.disabled = true;
    importedWaste = [];
    try {
      const file = el.files[0];
      if (!file) return;
      if (file.size > 3000000)
        throw new Error("Die Datei darf höchstens 3 MB groß sein.");
      importedWaste = parseWasteICS(await file.text());
      preview.innerHTML = `<div class="help"><strong>${importedWaste.length} Abholtermine gefunden.</strong>${
        importedWaste.length
          ? `<p>${esc(
              importedWaste
                .slice(0, 5)
                .map((x) => fmtDay(x.start) + ": " + x.title)
                .join(" · "),
            )}</p>`
          : "<p>Keine zukünftigen Termine in dieser Datei gefunden.</p>"
      }</div>`;
      button.disabled = !importedWaste.length;
    } catch (error) {
      preview.innerHTML = `<div class="help error">${esc(error.message)}</div>`;
    }
    return;
  }
});
document.addEventListener("submit", async (e) => {
  const f = e.target,
    formId = f.getAttribute("id") || "";
  if (!formId.endsWith("-form")) return;
  e.preventDefault();
  if (busy) return;
  const data = new FormData(f),
    v = (k) => data.get(k),
    errorBox = f.querySelector(".form-error"),
    submit = f.querySelector("[type=submit]");
  try {
    busy = true;
    if (submit) submit.disabled = true;
    if (errorBox) errorBox.textContent = "";
    if (formId === "login-form") {
      await db.login(v("name"), v("pin"));
      lastError = "";
      render();
    } else if (formId === "event-form") {
      const allDay = data.has("allDay"),
        start = berlinTime(v("date"), allDay ? "00:00" : v("startTime")),
        end = berlinTime(v("endDate"), allDay ? "23:59" : v("endTime"));
      await mutate(
        "event.save",
        {
          id: v("id") || undefined,
          title: v("title"),
          description: v("description"),
          type: v("type"),
          people: data.getAll("people"),
          start,
          end,
          allDay,
        },
        isChild(db.actor)
          ? "Vorschlag an Ric und Nadine gesendet."
          : "Termin gespeichert.",
      );
    } else if (formId === "task-form")
      await mutate(
        "task.add",
        { title: v("title"), description: v("description") },
        "Aufgabe eingestellt.",
      );
    else if (formId === "template-form")
      await mutate(
        "template.save",
        {
          name: v("name"),
          start: v("start"),
          end: v("end"),
          commute: Number(v("commute")),
        },
        "Vorlage gespeichert.",
      );
    else if (formId === "week-form") {
      const t = db.state.templates.find((t) => t.id === v("template"));
      if (!t) throw new Error("Bitte zuerst eine Schichtvorlage anlegen.");
      const shifts = planWeek(
        db.actor,
        v("week"),
        t,
        v("sunday"),
        data.getAll("days").map(Number),
      );
      if (!shifts.length)
        throw new Error("Bitte mindestens einen Arbeitstag auswählen.");
      shiftWeek = monday(v("week"));
      const replace = {
        person: db.actor,
        from: addDays(shiftWeek, -1),
        to: addDays(shiftWeek, 5),
      };
      await mutate(
        "shift.save",
        { shifts, replace },
        "Die Woche wurde eingetragen.",
        true,
      );
    } else if (formId === "single-shift-form") {
      const row = shiftRecord(db.actor, v("date"), {
        name: v("name"),
        start: v("start"),
        end: v("end"),
        commute: Number(v("commute")),
      });
      if (v("previous") && v("previous") !== row.id)
        throw new Error(
          "Zum Verschieben auf ein anderes Datum bitte die alte Schicht löschen und neu eintragen.",
        );
      await mutate("shift.save", { shifts: [row] }, "Schicht gespeichert.");
    } else if (formId === "shopping-form") {
      await mutate(
        "shopping.add",
        { title: v("title") },
        "Zur Einkaufsliste hinzugefügt.",
        true,
      );
      document.querySelector("#shopping-form input")?.focus();
    } else if (formId === "pin-form") {
      if (v("pin") !== v("confirmPin"))
        throw new Error("Die beiden PIN-Eingaben stimmen nicht überein.");
      await db.setPin(v("pin"));
      lastError = "";
      render();
      toast("Deine eigene PIN ist gespeichert.");
    }
  } catch (error) {
    if (errorBox && errorBox.isConnected) errorBox.textContent = error.message;
    else toast(error.message, true);
  } finally {
    busy = false;
    if (submit?.isConnected) submit.disabled = false;
  }
});
window.addEventListener("hashchange", () => {
  route = location.hash.slice(1) || "overview";
  closeDialog();
  render();
  window.scrollTo({ top: 0 });
});
modal.addEventListener("click", (e) => {
  if (e.target === modal) {
    const r = modal.getBoundingClientRect();
    if (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    )
      closeDialog();
  }
});
setInterval(async () => {
  if (
    db.mode === "live" &&
    document.visibilityState === "visible" &&
    !busy &&
    !modal.open &&
    !document.activeElement?.closest("form")
  ) {
    try {
      await db.refresh();
      lastError = "";
      render();
    } catch (e) {
      lastError = e.message;
      render();
    }
  }
}, 30000);
try {
  await db.initialize(render);
  render();
} catch (e) {
  lastError = e.message;
  render(e);
}
