// Supabase Edge Function: send-push (pensioneret 25. dec. 2026)
//
// Før bad afsenderens app om, at beskeden blev sendt til modtagerens telefon. Nu gør databasen og
// dispatch-push det selv. Funktionen står her kun, fordi en app, der har været åben siden før
// ændringen, stadig kalder den. Den svarer pænt og sender ingenting, så ingen får to beskeder.

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST,OPTIONS",
};

Deno.serve((req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  return new Response(JSON.stringify({ sent: 0, skipped: "sent_by_server" }), {
    headers: { ...CORS, "Content-Type": "application/json" },
  });
});
