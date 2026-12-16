import { isValidOwnPin } from "./pin-policy.js";
import { createClient } from "npm:@supabase/supabase-js@2";

const url = Deno.env.get("SUPABASE_URL")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const publicKey = Deno.env.get("SUPABASE_ANON_KEY")!;
const members = ["bela", "petra", "ric", "nadine", "tayler", "fee"];
const admin = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const browser = () =>
  createClient(url, publicKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
const origins = new Set([
  "https://ricfritzsche89.github.io",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
]);
export async function derivePassword(secret: string, id: string, pin: string) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return Array.from(
    new Uint8Array(
      await crypto.subtle.sign(
        "HMAC",
        key,
        enc.encode(`hofzeit-pin-v1:${id}:${pin}`),
      ),
    ),
  )
    .map((v) => v.toString(16).padStart(2, "0"))
    .join("");
}
async function rpc(name: string, args: Record<string, unknown>) {
  const { data, error } = await admin.rpc(name, args);
  if (error) throw new Error("Datenbankeinrichtung prüfen.");
  return data;
}
const sleep = () => new Promise((resolve) => setTimeout(resolve, 600));
Deno.serve(async (req) => {
  const origin = req.headers.get("origin") || "";
  const headers = {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": origins.has(origin)
      ? origin
      : "https://ricfritzsche89.github.io",
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    Vary: "Origin",
  };
  const reply = (data: unknown, status = 200) =>
    new Response(JSON.stringify(data), { status, headers });
  if (req.method === "OPTIONS")
    return new Response(null, { status: 204, headers });
  if (req.method !== "POST" || (origin && !origins.has(origin)))
    return reply({ error: "Nicht erlaubt." }, 403);
  try {
    const text = await req.text();
    if (text.length > 4096) return reply({ error: "Ungültige Eingabe." }, 400);
    const body = JSON.parse(text);
    if (body.action === "provision") {
      // Only a server-side administrator can initialize the six fixed identities.
      const serverAdmin =
        req.headers.get("authorization") === `Bearer ${serviceKey}`;
      const setupToken =
        typeof body.setupToken === "string" ? body.setupToken : "";
      if (
        !serverAdmin &&
        !(
          setupToken.length >= 32 &&
          (await rpc("hofzeit_provision_access", {
            setup_token: setupToken,
            finish: false,
          }))
        )
      )
        return reply({ error: "Nicht erlaubt." }, 403);
      const result = [];
      for (const name of members) {
        const identity = await rpc("hofzeit_login_identity", {
          login_name: name,
        });
        if (identity.userId) {
          result.push({ name, status: "already-linked" });
          continue;
        }
        const password = await derivePassword(
          identity.secret,
          identity.id,
          "1234",
        );
        const { data, error } = await admin.auth.admin.createUser({
          email: identity.email,
          password,
          email_confirm: true,
          app_metadata: { hofzeit_pin_ready: false },
          user_metadata: {
            display_name:
              name === "fee"
                ? "Fee"
                : name === "bela"
                  ? "Béla"
                  : name[0].toUpperCase() + name.slice(1),
          },
        });
        let account = data.user;
        if (error || !account) {
          const listed = await admin.auth.admin.listUsers({
            page: 1,
            perPage: 1000,
          });
          account =
            listed.data?.users.find((u) => u.email === identity.email) || null;
          if (!account)
            throw new Error(
              "Ein Konto konnte nicht angelegt werden. Bitte Einrichtung prüfen.",
            );
        }
        await rpc("hofzeit_link_pin_account", {
          member_id: identity.id,
          account_id: account.id,
        });
        result.push({ name, status: "created" });
      }
      if (!serverAdmin && body.finishSetup !== false)
        await rpc("hofzeit_provision_access", {
          setup_token: setupToken,
          finish: true,
        });
      return reply({ members: result });
    }
    if (body.action === "login") {
      const name = String(body.name || "").trim(),
        pin = String(body.pin || "");
      if (name.length > 40 || !/^\d{4,12}$/.test(pin)) {
        await sleep();
        return reply({ error: "Name oder PIN stimmt nicht." }, 401);
      }
      const identity = await rpc("hofzeit_login_identity", {
        login_name: name,
      });
      if (!identity?.userId) {
        await sleep();
        return reply({ error: "Name oder PIN stimmt nicht." }, 401);
      }
      const allowed = await rpc("hofzeit_login_attempt", {
        member_id: identity.id,
        success: false,
      });
      if (!allowed)
        return reply(
          {
            error:
              "Zu viele Anmeldeversuche. Bitte nach 15 Minuten erneut versuchen.",
          },
          429,
        );
      const password = await derivePassword(identity.secret, identity.id, pin);
      const { data, error } = await browser().auth.signInWithPassword({
        email: identity.email,
        password,
      });
      if (error || !data.session) {
        await sleep();
        return reply({ error: "Name oder PIN stimmt nicht." }, 401);
      }
      await rpc("hofzeit_login_attempt", {
        member_id: identity.id,
        success: true,
      });
      return reply({
        session: data.session,
        needsPinChange: data.user.app_metadata.hofzeit_pin_ready !== true,
      });
    }
    if (body.action === "set-pin") {
      const pin = String(body.pin || "");
      if (!isValidOwnPin(pin))
        return reply(
          {
            error:
              "Bitte eine eigene PIN mit 4 bis 12 Ziffern wählen. Die Start-PIN 1234 darf nicht übernommen werden.",
          },
          400,
        );
      const authorization = req.headers.get("authorization") || "";
      const userClient = createClient(url, publicKey, {
        global: { headers: { Authorization: authorization } },
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const {
        data: { user },
        error: userError,
      } = await userClient.auth.getUser();
      if (userError || !user)
        return reply({ error: "Bitte erneut anmelden." }, 401);
      const { data: status, error: statusError } =
        await userClient.rpc("hofzeit_pin_status");
      if (statusError || !status)
        return reply({ error: "Bitte erneut anmelden." }, 401);
      const identity = await rpc("hofzeit_login_identity", {
        login_name: status.actor === "faye" ? "fee" : status.actor,
      });
      if (identity.userId !== user.id)
        return reply({ error: "Keine Berechtigung." }, 403);
      const password = await derivePassword(identity.secret, identity.id, pin);
      const oldToken = authorization.replace(/^Bearer /i, "");
      const { error: revokeError } = await admin.auth.admin.signOut(
        oldToken,
        "global",
      );
      if (revokeError)
        return reply(
          {
            error:
              "Sitzung konnte nicht geschlossen werden. Bitte erneut anmelden.",
          },
          401,
        );
      const { error } = await admin.auth.admin.updateUserById(user.id, {
        password,
        app_metadata: { ...user.app_metadata, hofzeit_pin_ready: true },
      });
      if (error)
        return reply(
          { error: "Die neue PIN konnte nicht gespeichert werden." },
          500,
        );
      // Revoke all old refresh sessions, including any created with the initial PIN.
      const { data, error: loginError } =
        await browser().auth.signInWithPassword({
          email: identity.email,
          password,
        });
      if (loginError || !data.session)
        return reply(
          {
            error: "PIN geändert. Bitte mit deiner neuen PIN erneut anmelden.",
          },
          401,
        );
      return reply({ session: data.session, needsPinChange: false });
    }
    return reply({ error: "Unbekannte Aktion." }, 400);
  } catch {
    return reply(
      {
        error:
          "Der Zugang konnte nicht verarbeitet werden. Bitte Einrichtung prüfen.",
      },
      500,
    );
  }
});
