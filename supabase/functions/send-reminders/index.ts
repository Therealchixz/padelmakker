// Supabase Edge Function: send-reminders
// Cron-driven. Finds due match/tournament reminders (+ result nudges and
// unanswered pool proposals) via the public.get_due_reminders() SQL function,
// writes an in-app notification, and sends Web Push — reusing the same VAPID
// setup as send-push.
//
// Auth: caller MUST present the shared secret (x-cron-secret header) that is
// stored server-side in public.app_config — so only the scheduled job can
// trigger mass sends. verify_jwt is disabled because this custom check is used.
//
// Body (optional): { "dryRun": true } → returns what WOULD be sent, no writes.
//
// Secrets required (already set for send-push): VAPID_PUBLIC_KEY,
// VAPID_PRIVATE_KEY, VAPID_SUBJECT, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.

import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3";

type DueRow = {
  kind:
    | "reminder_24h"
    | "reminder_1h"
    | "need_players_24h"
    | "need_players_3h"
    | "match_expired"
    | "result_nudge"
    | "result_nudge_late"
    | "proposal_deadline";
  entity_type: "match" | "americano" | "match_proposal";
  entity_id: string;
  user_id: string;
  match_id: string | null;
  label: string | null;
  fmt: string | null;
  start_at: string;
};

function hhmmCph(iso: string): string {
  try {
    return new Intl.DateTimeFormat("da-DK", {
      timeZone: "Europe/Copenhagen",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return "";
  }
}

function tournamentLabel(fmt: string | null): string {
  return String(fmt || "").toLowerCase() === "mexicano" ? "Mexicano" : "Americano";
}

function buildContent(row: DueRow): { title: string; body: string } {
  const hhmm = hhmmCph(row.start_at);
  const onCourt = row.label ? ` på ${row.label}` : "";
  if (row.kind === "proposal_deadline") {
    // start_at bærer her svarfristen, ikke spilletidspunktet.
    return {
      title: "De andre venter på dit svar ⏳",
      body: row.label
        ? `Bekræft kampen ${row.label} inden kl. ${hhmm}, ellers falder den fra hinanden.`
        : `Bekræft kampen inden kl. ${hhmm}, ellers falder den fra hinanden.`,
    };
  }
  if (row.kind === "need_players_24h" || row.kind === "need_players_3h") {
    // fmt bærer antallet, der mangler (se get_due_reminders).
    const missing = Math.max(1, Number(row.fmt) || 1);
    const spillere = missing === 1 ? "1 spiller" : `${missing} spillere`;
    const when = row.kind === "need_players_24h" ? `i morgen kl. ${hhmm}` : `i dag kl. ${hhmm}`;
    return {
      title: `Din kamp mangler ${spillere}`,
      body: `Kampen${onCourt} er ${when}. Del linket, eller sæt en makker på som gæst. Ellers bliver den aflyst.`,
    };
  }
  if (row.kind === "match_expired") {
    return {
      title: "Kampen blev ikke til noget",
      body: `I blev ikke fire til kampen${onCourt} kl. ${hhmm}, så den er aflyst. Opret en ny, og del linket med det samme.`,
    };
  }
  if (row.kind === "result_nudge_late") {
    return {
      title: "Hvem vandt? Tast resultatet",
      body: `Resultatet fra jeres kamp${onCourt} mangler stadig. I morgen kan det ikke tastes mere.`,
    };
  }
  if (row.kind === "result_nudge") {
    return {
      title: "Husk at indtaste resultat 🎾",
      body: `Indtast resultatet fra din kamp${onCourt}. Blev den ikke spillet, så luk den på kampens side.`,
    };
  }
  if (row.entity_type === "americano") {
    const fmt = tournamentLabel(row.fmt);
    const name = row.label || fmt;
    return row.kind === "reminder_24h"
      ? { title: `${fmt} i morgen 🎾`, body: `${name} er i morgen kl. ${hhmm}.` }
      : { title: `${fmt} om 1 time 🎾`, body: `${name} starter kl. ${hhmm}.` };
  }
  return row.kind === "reminder_24h"
    ? { title: "Kamp i morgen 🎾", body: `Din padelkamp${onCourt} er i morgen kl. ${hhmm}.` }
    : { title: "Kamp om 1 time 🎾", body: `Din padelkamp${onCourt} starter kl. ${hhmm}. Tryk på Start kamp, når I går i gang.` };
}

function notifTypeFor(row: DueRow): string {
  if (row.kind === "proposal_deadline") return "match_proposal_reminder";
  if (row.kind === "result_nudge" || row.kind === "result_nudge_late") return "result_nudge";
  if (row.kind === "match_expired") return "match_cancelled";
  return row.entity_type === "americano" ? "tournament_reminder" : "match_reminder";
}

/** Hvor notifikationen peger hen, når den åbnes. */
function targetFor(row: DueRow): {
  matchId: string | null;
  entityType: string | null;
  entityId: string | null;
} {
  if (row.entity_type === "americano") {
    return { matchId: null, entityType: "americano", entityId: row.entity_id };
  }
  if (row.entity_type === "match_proposal") {
    return { matchId: null, entityType: "match_proposal", entityId: row.entity_id };
  }
  return { matchId: row.match_id, entityType: null, entityId: null };
}

function siteOrigin() {
  return (Deno.env.get("SITE_URL") || "https://www.padelmakker.dk").replace(/\/+$/, "");
}

/** Siden, telefonen åbner, når man trykker på beskeden. Samme adresser som send-push. */
function navigateFor(row: DueRow): string {
  const origin = siteOrigin();
  if (row.entity_type === "match_proposal") {
    return `${origin}/dashboard/hjem?forslag=${encodeURIComponent(row.entity_id)}`;
  }
  if (row.entity_type === "americano") {
    return `${origin}/dashboard/kampe/americano/${encodeURIComponent(row.entity_id)}`;
  }
  return row.match_id
    ? `${origin}/dashboard/kampe/2v2/${encodeURIComponent(row.match_id)}`
    : `${origin}/dashboard/kampe`;
}

/**
 * Et forslag udløber, hvis ingen svarer, så påmindelsen skal have samme vægt
 * som selve invitationen — ikke ligge stille i 'kampe'-kanalen.
 */
function channelFor(row: DueRow): string {
  return row.kind === "proposal_deadline" ? "invitation" : "kampe";
}

function jsonResponse(obj: unknown, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  // Service client (auto-injected env) for DB access + auth-secret lookup.
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, serviceKey);

  // Shared-secret auth: only the scheduled job knows the secret in app_config.
  const provided = req.headers.get("x-cron-secret") || "";
  const { data: cfg } = await admin
    .from("app_config")
    .select("value")
    .eq("key", "reminder_cron_secret")
    .maybeSingle();
  if (!cfg?.value || provided.length < 16 || provided !== cfg.value) {
    return jsonResponse({ error: "Unauthorized" }, 401);
  }

  let dryRun = false;
  try {
    const body = await req.json();
    dryRun = body?.dryRun === true;
  } catch {
    /* no body → live run */
  }

  // Ghost open matches that never started should not get "kamp om 1 time"
  // or clutter Kampe after the slot has passed.
  // Kampe der ikke blev fyldt aflyses, og spillerne får det at vide (før skete det
  // uden et ord). En fuld kamp røres ikke: spillerne starter den selv.
  let expiredRows: DueRow[] = [];
  if (!dryRun) {
    const { data: expired, error: expireErr } = await admin.rpc("expire_unstarted_matches_notify");
    if (expireErr) console.warn("expire_unstarted_matches_notify failed:", expireErr.message);
    else expiredRows = (expired || []) as DueRow[];
  }
  if (!dryRun) {
    const { error: abandonedErr } = await admin.rpc("expire_abandoned_in_progress_matches");
    if (abandonedErr) {
      console.warn("expire_abandoned_in_progress_matches failed:", abandonedErr.message);
    }
  }

  const { data: due, error: dueErr } = await admin.rpc("get_due_reminders");
  if (dueErr) {
    console.error("get_due_reminders failed:", dueErr.message);
    return jsonResponse({ error: "Internal error" }, 500);
  }
  const rows = [...expiredRows, ...((due || []) as DueRow[])];

  if (dryRun) {
    return jsonResponse({
      dryRun: true,
      due: rows.length,
      sample: rows.slice(0, 20).map((r) => ({
        kind: r.kind,
        entity_type: r.entity_type,
        user_id: r.user_id,
        ...buildContent(r),
      })),
    });
  }

  if (rows.length === 0) {
    return jsonResponse({ sent: 0, notified: 0, due: 0 });
  }

  webpush.setVapidDetails(
    Deno.env.get("VAPID_SUBJECT") || "mailto:hej@padelmakker.dk",
    Deno.env.get("VAPID_PUBLIC_KEY")!,
    Deno.env.get("VAPID_PRIVATE_KEY")!,
  );

  let notified = 0;
  let pushed = 0;

  for (const row of rows) {
    // Atomic claim — first writer wins, prevents double-send across overlapping runs.
    const { error: claimErr } = await admin.from("reminder_log").insert({
      entity_type: row.entity_type,
      entity_id: row.entity_id,
      kind: row.kind,
      user_id: row.user_id,
    });
    if (claimErr) {
      // 23505 = already claimed → skip silently; anything else → log + skip.
      if (claimErr.code !== "23505") console.warn("claim failed:", claimErr.message);
      continue;
    }

    const { title, body } = buildContent(row);
    const { matchId, entityType, entityId } = targetFor(row);
    const channel = channelFor(row);
    const urgent = row.kind === "proposal_deadline";

    // In-app notification (service role bypasses RLS).
    const { error: notifErr } = await admin.from("notifications").insert({
      user_id: row.user_id,
      type: notifTypeFor(row),
      title,
      body,
      match_id: matchId,
      entity_type: entityType,
      entity_id: entityId,
      read: false,
    });
    if (notifErr) {
      console.warn("notification insert failed:", notifErr.message);
    } else {
      notified++;
    }

    // Respect the user's push prefs for the notification's channel.
    const { data: prof } = await admin
      .from("profiles")
      .select("notification_prefs")
      .eq("id", row.user_id)
      .maybeSingle();
    const prefs = (prof?.notification_prefs ?? null) as Record<string, unknown> | null;
    // Master push level: 'off' suppresses push (in-app only). Reminders count as
    // "important", so 'important' still pushes them.
    const pushLevel = typeof prefs?.pushLevel === "string" ? prefs.pushLevel : "all";
    if (pushLevel === "off") {
      continue; // in-app only
    }
    const pushBucket =
      prefs && typeof prefs === "object" && prefs.push && typeof prefs.push === "object"
        ? (prefs.push as Record<string, boolean>)
        : null;
    if (pushBucket && pushBucket[channel] === false) {
      continue; // in-app only
    }

    const { data: subs } = await admin
      .from("push_subscriptions")
      .select("endpoint, p256dh, auth")
      .eq("user_id", row.user_id);
    if (!subs || subs.length === 0) continue;

    let unreadCount: number | null = null;
    try {
      const { count } = await admin
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("user_id", row.user_id)
        .eq("read", false);
      if (typeof count === "number") unreadCount = count;
    } catch { /* ignore */ }

    const tag = `pm:reminder:${row.entity_id}:${row.kind}`;
    const notification: Record<string, unknown> = {
      title,
      lang: "da-DK",
      dir: "ltr",
      body,
      navigate: navigateFor(row),
      silent: false,
      renotify: urgent,
      tag,
      icon: `${siteOrigin()}/icon-192-v2.png`,
    };
    if (typeof unreadCount === "number" && unreadCount > 0) {
      notification.app_badge = unreadCount;
    }
    // web_push: 8030 = Declarative Web Push. iPhone kan vise beskeden selv, hvis
    // appens baggrundsprogram er lukket ned (samme som send-push og dispatch-push).
    const payload = JSON.stringify({
      web_push: 8030,
      notification,
      title,
      body,
      matchId,
      entityType,
      entityId,
      type: notifTypeFor(row),
      channel,
      level: urgent ? "critical" : "normal",
      silent: false,
      renotify: urgent,
      tag,
      unreadCount,
    });

    const expired: string[] = [];
    await Promise.all(
      subs.map(async (sub) => {
        try {
          await webpush.sendNotification(
            { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
            payload,
            { TTL: 1800, urgency: urgent ? "high" : "normal" },
          );
          pushed++;
        } catch (err: unknown) {
          const status = (err as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) expired.push(sub.endpoint);
          else console.warn("push failed:", err);
        }
      }),
    );
    if (expired.length) {
      await admin.from("push_subscriptions").delete().in("endpoint", expired);
    }
  }

  return jsonResponse({ due: rows.length, notified, pushed });
});
