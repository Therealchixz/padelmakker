// Supabase Edge Function: dispatch-push
// Den ENESTE, der sender beskeder til telefoner.
//
// Databasen lægger hver ny besked i køen public.push_outbox og kalder hertil (push_outbox_kick).
// Hvert 5. minut kommer der et kald mere, hvis noget venter: det, der blev gemt til om morgenen, og
// det, der ikke gik igennem første gang. Reglerne står i pushRules.js.
//
// Auth: x-cron-secret = app_config.reminder_cron_secret. Body bruges ikke.
// Secrets: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT.

import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3";
import { buildPush, decidePush, pushPolicy, pushTag, retryAt } from "./pushRules.js";

type Row = {
  id: string;
  user_id: string;
  type: string;
  attempts: number;
  created_at: string;
  gone: boolean;
  is_read: boolean;
  prefs: Record<string, unknown> | null;
};
type Device = { endpoint: string; p256dh: string; auth: string };
type Result = { state: "sent" | "skipped" | "waiting" | "failed"; reason?: string | null; tag?: string; devices?: number; send_after?: string };

const BATCH = 200;
// Har modtageren samtalen åben, bliver beskeden læst med det samme. Så skal telefonen ikke ringe.
const CHAT_WAIT_MS = 4000;

const jsonResponse = (obj: unknown, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json" } });

/** Samme emne = telefonens leverandør smider den gamle væk, hvis den ikke er nået frem. Højst 32 tegn. */
async function topicFor(tag: string) {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(tag)));
  return btoa(String.fromCharCode(...hash)).replace(/\+/g, "-").replace(/\//g, "_").slice(0, 32);
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  const provided = req.headers.get("x-cron-secret") || "";
  const { data: cfg } = await admin.from("app_config").select("value").eq("key", "reminder_cron_secret").maybeSingle();
  if (!cfg?.value || provided.length < 16 || provided !== cfg.value) return jsonResponse({ error: "Unauthorized" }, 401);

  webpush.setVapidDetails(
    Deno.env.get("VAPID_SUBJECT") || "mailto:hej@padelmakker.dk",
    Deno.env.get("VAPID_PUBLIC_KEY")!,
    Deno.env.get("VAPID_PRIVATE_KEY")!,
  );
  const origin = (Deno.env.get("SITE_URL") || "https://www.padelmakker.dk").replace(/\/+$/, "");
  const total = { sent: 0, skipped: 0, waiting: 0, failed: 0 };

  const finish = async (row: Row, result: Result) => {
    total[result.state]++;
    const { error } = await admin.from("push_outbox")
      .update({ reason: null, ...result, updated_at: new Date().toISOString() })
      .eq("id", row.id);
    if (error) console.error("push_outbox update:", error.message);
  };

  const sendTo = async (row: Row, devices: Device[], soft: boolean): Promise<Result> => {
    const { tag, payload, options } = buildPush(row, { origin, soft });
    const topic = await topicFor(tag);
    const body = JSON.stringify(payload);
    const codes = await Promise.all(devices.map(async (device) => {
      try {
        await webpush.sendNotification(
          { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
          body,
          { ...options, topic, timeout: 10000 },
        );
        return 0;
      } catch (err) {
        const { statusCode, message } = err as { statusCode?: number; message?: string };
        if (!statusCode) console.warn("push uden svar:", message);
        return statusCode || -1;
      }
    }));

    const dead = devices.filter((_, i) => codes[i] === 404 || codes[i] === 410).map((d) => d.endpoint);
    if (dead.length) await admin.from("push_subscriptions").delete().in("endpoint", dead);

    const ok = codes.filter((c) => c === 0).length;
    if (ok) return { state: "sent", tag, devices: ok };
    if (dead.length === devices.length) return { state: "failed", reason: "no_device", tag };
    const code = codes.find((c) => c !== 404 && c !== 410)!;
    const temporary = code === -1 || code === 429 || code >= 500;
    const again = temporary ? retryAt(row.attempts) : null;
    console.warn(`push ${row.type}: ${code === -1 ? "intet svar" : code}, forsøg ${row.attempts}`);
    return again
      ? { state: "waiting", reason: `http_${code}`, tag, send_after: new Date(again).toISOString() }
      : { state: "failed", reason: `http_${code}`, tag };
  };

  /** Én person ad gangen, i rækkefølge. Kommer der flere på én gang, ringer kun den første. */
  const handleUser = async (rows: Row[]) => {
    let devices: Device[] | null = null;
    let rang = false;
    for (const row of rows) {
      try {
        const decision = decidePush(row);
        if (decision.action === "skip") {
          await finish(row, { state: "skipped", reason: decision.reason });
          continue;
        }
        if (decision.action === "wait") {
          await finish(row, { state: "waiting", reason: decision.reason, send_after: new Date(decision.until!).toISOString() });
          continue;
        }
        if (!devices) {
          const { data, error } = await admin.from("push_subscriptions").select("endpoint, p256dh, auth").eq("user_id", row.user_id);
          if (error) throw error;
          devices = (data || []) as Device[];
        }
        if (!devices.length) {
          await finish(row, { state: "failed", reason: "no_device" });
          continue;
        }

        const policy = pushPolicy(row.type);
        let soft = rang && policy.level !== "critical";
        if (!soft && !policy.silent && policy.quietSeconds > 0) {
          const { data: recent } = await admin.from("push_outbox").select("id")
            .eq("user_id", row.user_id).eq("tag", pushTag(row)).eq("state", "sent")
            .gte("updated_at", new Date(Date.now() - policy.quietSeconds * 1000).toISOString())
            .limit(1);
          soft = Boolean(recent?.length);
        }
        const result = await sendTo(row, devices, soft);
        if (result.state === "sent" && !soft && !policy.silent) rang = true;
        await finish(row, result);
      } catch (err) {
        console.error(`push ${row.type}:`, (err as Error)?.message || err);
        const again = retryAt(row.attempts);
        await finish(row, again
          ? { state: "waiting", reason: "error", send_after: new Date(again).toISOString() }
          : { state: "failed", reason: "error" });
      }
    }
  };

  const handle = async (rows: Row[]) => {
    const perUser = new Map<string, Row[]>();
    for (const row of rows) perUser.set(row.user_id, [...(perUser.get(row.user_id) || []), row]);
    const users = [...perUser.values()];
    for (let i = 0; i < users.length; i += 20) await Promise.all(users.slice(i, i + 20).map(handleUser));
  };

  /** Vent et øjeblik, og se så, om chatten allerede er læst. */
  const handleChat = async (rows: Row[]) => {
    if (!rows.length) return;
    const newest = Math.max(...rows.map((r) => Date.parse(r.created_at)));
    await new Promise((done) => setTimeout(done, Math.max(0, Math.min(CHAT_WAIT_MS, newest + CHAT_WAIT_MS - Date.now()))));
    const { data } = await admin.from("push_outbox").select("id, notifications(read), messages(is_read)").in("id", rows.map((r) => r.id));
    const state = new Map((data || []).map((d) => [d.id, d as unknown as { notifications: { read: boolean } | null; messages: { is_read: boolean } | null }]));
    const checked = rows.map((r) => {
      const s = state.get(r.id);
      return s ? { ...r, gone: !s.notifications && !s.messages, is_read: Boolean(s.notifications?.read ?? s.messages?.is_read) } : r;
    });
    // Skriver nogen tre linjer i træk, er den nyeste nok. Den fortæller selv, hvor mange der er.
    const latest = new Map(checked.filter((r) => !r.gone && !r.is_read).map((r) => [`${r.user_id} ${pushTag(r)}`, r.id]));
    const keep: Row[] = [];
    for (const row of checked) {
      const newest = latest.get(`${row.user_id} ${pushTag(row)}`);
      if (newest && newest !== row.id && !row.gone && !row.is_read) await finish(row, { state: "skipped", reason: "newer" });
      else keep.push(row);
    }
    await handle(keep);
  };

  for (let round = 0; round < 10; round++) {
    const { data, error } = await admin.rpc("claim_push_outbox", { p_limit: BATCH });
    if (error) {
      console.error("claim_push_outbox:", error.message);
      return jsonResponse({ error: "Internal error" }, 500);
    }
    const rows = (data || []) as Row[];
    const isChat = (r: Row) => pushPolicy(r.type).channel === "chat";
    await Promise.all([handle(rows.filter((r) => !isChat(r))), handleChat(rows.filter(isChat))]);
    if (rows.length < BATCH) break;
  }
  return jsonResponse(total);
});
