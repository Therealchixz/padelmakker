// Supabase Edge Function: send-reminders
// Cron-driven. Finds due match/tournament reminders (+ result nudges and
// unanswered pool proposals) via the public.get_due_reminders() SQL function
// and writes an in-app notification. Databasen lægger den selv i køen til
// telefonen (push_outbox), og dispatch-push sender den.
//
// Auth: caller MUST present the shared secret (x-cron-secret header) that is
// stored server-side in public.app_config — so only the scheduled job can
// trigger mass sends. verify_jwt is disabled because this custom check is used.
//
// Body (optional): { "dryRun": true } → returns what WOULD be sent, no writes.

import { createClient } from "npm:@supabase/supabase-js@2";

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
    // Dansk format giver "19.30". Resten af appen skriver "19:30".
    return new Intl.DateTimeFormat("da-DK", {
      timeZone: "Europe/Copenhagen",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso)).replace(".", ":");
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
  // De har gemt sæt undervejs (fmt = hvor mange), så de mangler kun at afslutte kampen.
  if ((row.kind === "result_nudge" || row.kind === "result_nudge_late") && Number(row.fmt) > 0) {
    return row.kind === "result_nudge"
      ? { title: "Spiller I stadig? 🎾", body: `Tryk på "Afslut kampen" ved jeres kamp${onCourt}, når I er færdige. Så tæller resultatet med.` }
      : { title: "Husk at afslutte kampen", body: `I har gemt sæt fra jeres kamp${onCourt}, men resultatet er ikke sendt endnu.` };
  }
  if (row.kind === "result_nudge_late") {
    return {
      title: "Hvem vandt? Tast resultatet",
      body: `Resultatet fra jeres kamp${onCourt} mangler stadig. Nåede I ikke at spille færdig, så tast, hvor langt I kom.`,
    };
  }
  if (row.kind === "result_nudge") {
    return {
      // Den aftalte tid er gået, men de kan sagtens spille videre (ejeren 25. dec. 2026).
      title: "Spiller I stadig? 🎾",
      body: `Tast resultatet fra jeres kamp${onCourt}, når I er færdige. Blev den ikke spillet, så luk den på kampens side.`,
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

  let notified = 0;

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
  }

  return jsonResponse({ due: rows.length, notified });
});
