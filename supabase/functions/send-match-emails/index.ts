// Supabase Edge Function: send-match-emails
// Mail om ens EGNE kampe: kamp-chat, invitation, afmelding, ændring, aflysning,
// påmindelse og resultat, samt ulæste private beskeder. Ikke når nogen melder sig
// til: det er kun en notifikation (ejeren 22. dec. 2026).
//
// Hvorfor: beskederne kom kun i appen og som push, og 4 af 155 brugere har push
// (målt 22. dec. 2026). En kamp med tre af fire spillere blev aflyst, fordi
// opretteren aldrig så, at nogen havde meldt sig til og skrevet i chatten.
//
// Kører hvert 5. minut (cron send-match-emails). Hvem der skal have hvad,
// afgøres i databasen (get_due_match_emails): kun ulæste nyheder, samlet i én
// mail pr. person, og først når personen ikke selv er inde i appen.
//
// Auth: x-cron-secret (samme som send-reminders / app_config.reminder_cron_secret).
// Body (valgfri): { "dryRun": true } returnerer hvad der VILLE blive sendt.

import { createClient } from "npm:@supabase/supabase-js@2";
import { buildMatchMail, type MatchMailDm, type MatchMailItem } from "./content.ts";

const CVR = "46403193";
// Lidt under cron-intervallet: to kørsler oven i hinanden kan ikke sende samme mail.
const RUN_LOCK = "4 minutes";

type Row = {
  user_id: string;
  email: string;
  verified: boolean;
  first_name: string | null;
  items: MatchMailItem[] | null;
  dms: MatchMailDm[] | null;
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);

  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, serviceKey);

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
    dryRun = (await req.json())?.dryRun === true;
  } catch {
    /* ingen krop → almindelig kørsel */
  }

  const { data, error } = await admin.rpc("get_due_match_emails");
  if (error) {
    console.error("send-match-emails candidates:", error.message);
    return jsonResponse({ error: "Kunne ikke hente kandidater" }, 500);
  }
  const rows = (data || []) as Row[];

  if (dryRun) {
    return jsonResponse({
      ok: true,
      dryRun: true,
      candidates: rows.map((r) => ({
        user_id: r.user_id,
        verified: r.verified,
        items: (r.items || []).map((i) => i.type),
        dms: (r.dms || []).length,
      })),
    });
  }
  if (rows.length === 0) return jsonResponse({ ok: true, sent: 0, candidates: 0 });

  const resendApiKey = Deno.env.get("RESEND_API_KEY");
  if (!resendApiKey) return jsonResponse({ error: "RESEND_API_KEY mangler" }, 500);
  const fromEmail =
    Deno.env.get("DISCOVERY_FROM_EMAIL") ||
    Deno.env.get("FEEDBACK_FROM_EMAIL") ||
    "PadelMakker <kontakt@padelmakker.dk>";
  const siteUrl = String(Deno.env.get("SITE_URL") || "https://www.padelmakker.dk").replace(/\/+$/, "");
  const unsubBase = `${Deno.env.get("SUPABASE_URL")}/functions/v1/email-unsubscribe`;

  let sent = 0;
  let failed = 0;
  for (const row of rows) {
    // Uden et frameldingslink sender vi ikke.
    const { data: unsubToken, error: tokenErr } = await admin.rpc("email_unsub_token_for", {
      p_user_id: row.user_id,
    });
    if (tokenErr || !unsubToken) {
      console.error("send-match-emails: intet frameldingstoken, springer over:", tokenErr?.message || "tomt token");
      continue;
    }
    // k=kampe: afmelder kun mails om kampe, ikke den daglige mail.
    const unsubLink = `${unsubBase}?t=${encodeURIComponent(String(unsubToken))}&k=kampe`;

    const mail = buildMatchMail(
      { items: row.items || [], dms: row.dms || [], firstName: row.first_name, verified: row.verified === true },
      { siteUrl, unsubLink, cvr: CVR },
    );
    if (!mail) continue;

    const { data: slotOk, error: slotErr } = await admin.rpc("claim_email_send_slot", {
      p_user_id: row.user_id,
      p_kind: "kamp",
      p_min_interval: RUN_LOCK,
    });
    if (slotErr) {
      console.error("send-match-emails slot:", slotErr.message);
      continue;
    }
    if (slotOk !== true) continue;

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${resendApiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: fromEmail,
        to: [row.email],
        subject: mail.subject,
        text: mail.text,
        html: mail.html,
        headers: {
          "List-Unsubscribe": `<${unsubLink}>`,
          "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        },
      }),
    });

    if (!res.ok) {
      failed += 1;
      const errText = await res.text();
      console.error("send-match-emails resend:", res.status, errText.slice(0, 280));
      // Giv pladsen tilbage, så næste kørsel prøver igen.
      const { error: releaseErr } = await admin.rpc("release_email_send_slot", {
        p_user_id: row.user_id,
        p_kind: "kamp",
      });
      if (releaseErr) console.error("send-match-emails release:", releaseErr.message);
      continue;
    }
    sent += 1;

    // Markér som sendt, så samme nyhed ikke kommer igen.
    if (mail.itemIds.length) {
      const { error: markErr } = await admin
        .from("notifications")
        .update({ emailed_at: new Date().toISOString() })
        .in("id", mail.itemIds)
        .eq("user_id", row.user_id);
      if (markErr) console.error("send-match-emails mark emailed:", markErr.message);
    }
    if (mail.hasDms) {
      const { error: dmErr } = await admin.from("email_send_log").insert({ user_id: row.user_id, kind: "dm" });
      if (dmErr) console.error("send-match-emails dm log:", dmErr.message);
    }
  }

  return jsonResponse({ ok: true, sent, failed, candidates: rows.length });
});
