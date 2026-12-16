import { isValidOwnPin } from "../supabase/functions/hofzeit-access/pin-policy.js";
import { createClient } from "@supabase/supabase-js";
import { seedState, applyCommand, person } from "./domain.js";
import { SUPABASE_URL, SUPABASE_KEY } from "./config.js";
const KEY = "hofzeit-demo-v1",
  ACTOR = "hofzeit-demo-person";
const url = SUPABASE_URL,
  key = SUPABASE_KEY;
export const configured = !!(url && key);
export const client = configured
  ? createClient(url, key, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;
export let mode = "welcome";
export let actor = null;
export let state = null;
export let lastSync = null;
let demoState,
  onChange = () => {},
  refreshing = null;
function loadDemo() {
  try {
    const data = JSON.parse(localStorage.getItem(KEY));
    if (
      data?.version === 1 &&
      ["events", "tasks", "shopping", "shifts", "templates"].every((k) =>
        Array.isArray(data[k]),
      )
    )
      return data;
  } catch {
    /* Start a fresh demo when browser data is invalid. */
  }
  return seedState();
}
export async function initialize(notify) {
  onChange = notify;
  if (client) {
    client.auth.onAuthStateChange((event) => {
      if (
        event === "SIGNED_OUT" &&
        (mode === "live" || mode === "pin-change")
      ) {
        mode = "welcome";
        actor = null;
        state = null;
        onChange();
      }
    });
    const {
      data: { session },
    } = await client.auth.getSession();
    if (session) await loadAccess();
  }
  window.addEventListener("storage", (e) => {
    if (mode === "demo" && e.key === KEY) {
      demoState = loadDemo();
      state = demoState;
      onChange();
    }
  });
  window.addEventListener("online", () => {
    if (mode === "live")
      refresh()
        .then(onChange)
        .catch((e) => onChange(e));
  });
}
export function enterDemo() {
  mode = "demo";
  actor = person(localStorage.getItem(ACTOR))?.id || "ric";
  demoState = loadDemo();
  state = demoState;
  onChange();
}
export function switchActor(id) {
  if (mode !== "demo" || !person(id)) return;
  actor = id;
  localStorage.setItem(ACTOR, id);
  onChange();
}
export function resetDemo() {
  if (mode !== "demo") return;
  localStorage.removeItem(KEY);
  demoState = seedState();
  state = demoState;
  onChange();
}
export async function leave() {
  if (mode === "live" || mode === "pin-change") {
    const { error } = await client.auth.signOut({ scope: "local" });
    if (error) throw error;
  }
  mode = "welcome";
  actor = null;
  state = null;
  onChange();
}
async function accessCall(body) {
  const { data, error } = await client.functions.invoke("hofzeit-access", {
    body,
  });
  if (error) {
    let message =
      "Der Zugang konnte nicht geladen werden. Bitte Verbindung prüfen.";
    try {
      const response = await error.context.json();
      if (response.error) message = response.error;
    } catch {}
    throw new Error(message);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}
async function loadAccess() {
  const { data, error } = await client.rpc("hofzeit_pin_status");
  if (error) {
    await client.auth.signOut({ scope: "local" });
    throw new Error("Bitte mit Name und PIN neu anmelden.");
  }
  actor = data.actor;
  state = null;
  if (data.needsPinChange) {
    mode = "pin-change";
    onChange();
    return;
  }
  mode = "live";
  await refresh();
  onChange();
}
export async function login(name, pin) {
  if (!client)
    throw new Error("Der Familienzugang ist noch nicht eingerichtet.");
  const result = await accessCall({ action: "login", name, pin });
  const { error } = await client.auth.setSession({
    access_token: result.session.access_token,
    refresh_token: result.session.refresh_token,
  });
  if (error) throw new Error("Anmeldung konnte nicht gespeichert werden.");
  await loadAccess();
}
export async function setPin(pin) {
  if (!isValidOwnPin(pin))
    throw new Error(
      "Bitte 4 bis 12 Ziffern wählen. Die Start-PIN 1234 darf nicht übernommen werden.",
    );
  const result = await accessCall({ action: "set-pin", pin });
  const { error } = await client.auth.setSession({
    access_token: result.session.access_token,
    refresh_token: result.session.refresh_token,
  });
  if (error) throw new Error("PIN geändert. Bitte erneut anmelden.");
  await loadAccess();
}
export async function refresh() {
  if (!client || mode === "demo" || mode === "pin-change") return;
  if (refreshing) return refreshing;
  refreshing = (async () => {
    const { data, error } = await client.rpc("hofzeit_snapshot");
    if (error)
      throw new Error(
        error.message.includes("Mitglied")
          ? "Dein Zugang ist noch keiner Person in Hofzeit zugeordnet. Bitte Ric um die Freischaltung bitten."
          : "Familienstand konnte nicht geladen werden. Bitte Verbindung und Einrichtung prüfen.",
      );
    mode = "live";
    actor = data.actor;
    state = data.state;
    lastSync = new Date();
  })();
  try {
    await refreshing;
  } finally {
    refreshing = null;
  }
}
export async function command(op, payload) {
  if (mode === "demo") {
    // Read latest browser state before changing it, so a second open tab is not overwritten.
    demoState = loadDemo();
    const next = applyCommand(demoState, actor, op, payload);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      throw new Error(
        "Der Browser kann nicht speichern. Bitte Speicherplatz oder Browser-Einstellungen prüfen.",
      );
    }
    state = next;
    demoState = next;
  } else {
    if (!navigator.onLine)
      throw new Error(
        "Du bist offline. Zum Speichern der Familiendaten ist eine Verbindung nötig.",
      );
    const { data, error } = await client.rpc("hofzeit_command", {
      operation: op,
      payload,
    });
    if (error)
      throw new Error(
        error.message || "Speichern fehlgeschlagen. Bitte erneut versuchen.",
      );
    actor = data.actor;
    state = data.state;
    lastSync = new Date();
  }
  onChange();
}
