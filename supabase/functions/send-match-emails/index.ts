// Supabase Edge Function: send-match-emails
// Kun de vigtigste mails (ejeren 22. dec. 2026): ens egen kamp er aflyst eller
// ændret, dagen før man skal spille, en personlig invitation til en kamp, og den
// første besked fra en ny spiller. Siden 25. dec. 2026 også de to ting, der venter på
// ens svar: et kampforslag ("I er 4") og en spiller, der beder om en plads i ens kamp.
// Tilmeldinger, kamp-chat, resten af en samtale og resultater er kun notifikationer.
//
// Kører hvert 5. minut (cron send-match-emails). Hvem der skal have hvad,
// afgøres i databasen (get_due_match_emails): kun ulæste nyheder, samlet i én
// mail pr. person, og først når personen ikke selv er inde i appen.
//
// Auth: x-cron-secret (samme som send-reminders / app_config.reminder_cron_secret).
// Body (valgfri):
//   { "dryRun": true }   returnerer hvad der VILLE blive sendt
//   { "testTo": "x@y.dk", "testMail": "forslag" | "anmodning" }
//                        én prøve til den adresse (opdigtet kamp); rører ikke de rigtige modtagere

import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import {
  buildMatchMail,
  type MatchMail,
  type MatchMailAsk,
  type MatchMailDm,
  type MatchMailInvite,
  type MatchMailItem,
  type MatchMailProposal,
} from "./content.ts";
import { TEST_MAILS, type TestMail, testMailInput } from "./sample.ts";

const CVR = "46403193";
// Lidt under cron-intervallet: to kørsler oven i hinanden kan ikke sende samme mail.
const RUN_LOCK = "4 minutes";

type Row = {
  user_id: string;
  email: string;
  verified: boolean;
  first_name: string | null;
  items: MatchMailItem[] | null;
  invites: MatchMailInvite[] | null;
  dms: MatchMailDm[] | null;
  proposals: MatchMailProposal[] | null;
  asks: MatchMailAsk[] | null;
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/**
 * Markerer nyhederne som sendt (eller tager det tilbage). Sker FØR afsendelsen: går
 * det galt, udebliver én mail. Omvendt kunne den samme mail komme hvert 5. minut.
 */
async function setMailed(admin: SupabaseClient, userId: string, mail: MatchMail, mailed: boolean): Promise<boolean> {
  if (mail.itemIds.length) {
    const { error } = await admin
      .from("notifications")
      .update({ emailed_at: mailed ? new Date().toISOString() : null })
      .in("id", mail.itemIds)
      .eq("user_id", userId);
    if (error) {
      console.error("send-match-emails mark notifications:", error.message);
      return false;
    }
  }
  if (mail.senderIds.length) {
    const table = admin.from("first_message_emails");
    const { error } = mailed
      ? await table.upsert(mail.senderIds.map((id) => ({ receiver_id: userId, sender_id: id })))
      : await table.delete().eq("receiver_id", userId).in("sender_id", mail.senderIds);
    if (error) {
      console.error("send-match-emails mark messages:", error.message);
      return false;
    }
  }
  return true;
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

  let body: Record<string, unknown> = {};
  try {
    body = (await req.json()) || {};
  } catch {
    /* ingen krop → almindelig kørsel */
  }
  const dryRun = body.dryRun === true;
  const siteUrl = String(Deno.env.get("SITE_URL") || "https://www.padelmakker.dk").replace(/\/+$/, "");
  const fromEmail =
    Deno.env.get("DISCOVERY_FROM_EMAIL") ||
    Deno.env.get("FEEDBACK_FROM_EMAIL") ||
    "PadelMakker <kontakt@padelmakker.dk>";

  // En prøve ender altid her, også når noget er skrevet forkert: den må ikke blive til en rigtig kørsel.
  if ("testTo" in body || "testMail" in body) {
    const to = String(body.testTo || "").trim();
    const kind = body.testMail as TestMail;
    if (!/^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/.test(to) || !TEST_MAILS.includes(kind)) {
      return jsonResponse({ error: "testTo eller testMail er forkert" }, 400);
    }
    const key = Deno.env.get("RESEND_API_KEY");
    if (!key) return jsonResponse({ error: "RESEND_API_KEY mangler" }, 500);
    const mail = buildMatchMail(testMailInput(kind), { siteUrl, unsubLink: `${siteUrl}/afmeld`, cvr: CVR });
    if (!mail) return jsonResponse({ error: "Prøven er tom" }, 500);
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: fromEmail,
        to: [to],
        subject: `[PRØVE] ${mail.subject}`,
        text: mail.text,
        html: mail.html,
        // Samme felter som en rigtig mail, så prøven viser, hvor de rigtige lander.
        headers: {
          "List-Unsubscribe": `<${Deno.env.get("SUPABASE_URL")}/functions/v1/email-unsubscribe?k=kampe>`,
          "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        },
      }),
    }).catch((err) => new Response(String(err), { status: 503 }));
    if (!res.ok) console.error("send-match-emails prøve:", res.status, (await res.text()).slice(0, 280));
    return jsonResponse({ ok: res.ok, test: kind, status: res.status });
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
        proposals: (r.proposals || []).length,
        asks: (r.asks || []).length,
        invites: (r.invites || []).length,
        dms: (r.dms || []).length,
      })),
    });
  }
  if (rows.length === 0) return jsonResponse({ ok: true, sent: 0, candidates: 0 });

  const resendApiKey = Deno.env.get("RESEND_API_KEY");
  if (!resendApiKey) return jsonResponse({ error: "RESEND_API_KEY mangler" }, 500);
  const oneClickBase = `${Deno.env.get("SUPABASE_URL")}/functions/v1/email-unsubscribe`;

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
    // k=kampe: afmelder mails om kampe og beskeder, ikke den daglige mail.
    const unsubQuery = `?t=${encodeURIComponent(String(unsubToken))}&k=kampe`;
    const unsubLink = `${siteUrl}/afmeld${unsubQuery}`;
    const oneClickLink = `${oneClickBase}${unsubQuery}`;

    const mail = buildMatchMail(
      {
        items: row.items || [],
        proposals: row.proposals || [],
        asks: row.asks || [],
        invites: row.invites || [],
        dms: row.dms || [],
        firstName: row.first_name,
        verified: row.verified === true,
      },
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

    const release = async () => {
      const { error: releaseErr } = await admin.rpc("release_email_send_slot", { p_user_id: row.user_id, p_kind: "kamp" });
      if (releaseErr) console.error("send-match-emails release:", releaseErr.message);
    };
    if (!(await setMailed(admin, row.user_id, mail, true))) {
      failed += 1;
      await setMailed(admin, row.user_id, mail, false);
      await release();
      continue;
    }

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
          "List-Unsubscribe": `<${oneClickLink}>`,
          "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        },
      }),
    }).catch((err) => new Response(String(err), { status: 503 }));

    if (!res.ok) {
      failed += 1;
      const errText = await res.text();
      console.error("send-match-emails resend:", res.status, errText.slice(0, 280));
      // Giv pladsen tilbage, så næste kørsel prøver igen.
      await setMailed(admin, row.user_id, mail, false);
      await release();
      continue;
    }
    sent += 1;
  }

  return jsonResponse({ ok: true, sent, failed, candidates: rows.length });
});
