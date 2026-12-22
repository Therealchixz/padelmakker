// Indhold til mails om ens egne kampe. Ingen Deno- eller npm-imports, så det
// kan testes direkte fra node (tests/unit/kampMails.test.mjs).
//
// Samme ramme og farver som den daglige mail (send-discovery-digest/content.ts).

import {
  copenhagenDateLabel,
  emailShellHtml,
  escapeHtml,
  legalLineHtml,
  NAVY,
  NAVY_BG,
  TEXT_MID,
  withKilde,
} from "../send-discovery-digest/content.ts";

export type MatchMailItem = {
  id: string;
  type: string;
  title: string | null;
  body: string | null;
  match_id: string | null;
  entity_type: string | null;
  entity_id: string | null;
  created_at: string;
  match_date: string | null;
  match_time: string | null;
  court_name: string | null;
};

export type MatchMailInput = {
  items: MatchMailItem[];
  firstName?: string | null;
  /** Falsk: adressen er aldrig bekræftet, så mailen må ikke rumme navne. */
  verified: boolean;
};

export type MatchMailOpts = { siteUrl: string; unsubLink: string; cvr: string; todayLabel?: string };

export type MatchMail = {
  subject: string;
  text: string;
  html: string;
  itemIds: string[];
};

/** Mærket på links, så man kan se, om mailen får folk tilbage (log_app_return). */
export const MATCH_MAIL_KILDE = "kamp";

/** Højst så mange linjer pr. kamp; resten står i appen. */
export const MAX_LINES_PER_GROUP = 5;

const WEEKDAYS = ["søndag", "mandag", "tirsdag", "onsdag", "torsdag", "fredag", "lørdag"];
const MONTHS = ["januar", "februar", "marts", "april", "maj", "juni", "juli", "august", "september", "oktober", "november", "december"];

/** Emner og overskrifter skal være rolige: emojier fra app-teksterne tages af. */
export function plainTitle(value: string | null | undefined): string {
  return String(value || "")
    .replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function matchWhen(date: string | null, time: string | null): string {
  const d = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(date || ""));
  if (!d) return "";
  const weekday = WEEKDAYS[new Date(Date.UTC(Number(d[1]), Number(d[2]) - 1, Number(d[3]))).getUTCDay()];
  const t = /^(\d{1,2}):(\d{2})/.exec(String(time || ""));
  return `${weekday} ${Number(d[3])}. ${MONTHS[Number(d[2]) - 1]}${t ? ` kl. ${t[1].padStart(2, "0")}:${t[2]}` : ""}`;
}

function linkFor(it: MatchMailItem, site: string): string {
  const entity = String(it.entity_type || "").toLowerCase();
  if (entity === "americano" && it.entity_id) {
    return `${site}/dashboard/kampe/americano/${encodeURIComponent(it.entity_id)}`;
  }
  if ((entity === "league" || entity === "liga") && it.entity_id) {
    return `${site}/dashboard/kampe/liga/${encodeURIComponent(it.entity_id)}`;
  }
  if (it.match_id) {
    return `${site}/dashboard/kampe/2v2/${encodeURIComponent(it.match_id)}`;
  }
  return `${site}/dashboard/notifikationer`;
}

function buttonFor(types: string[]): string {
  if (types.some((t) => t.startsWith("americano") || t === "tournament_reminder")) return "Se turneringen";
  if (types.some((t) => t.startsWith("league"))) return "Se ligaen";
  return "Se kampen";
}

type Group = { heading: string; place: string; link: string; button: string; lines: { title: string; body: string }[]; more: number };

export function groupItems(items: MatchMailItem[], site: string): Group[] {
  const byKey = new Map<string, MatchMailItem[]>();
  for (const it of items) {
    const key = it.match_id || it.entity_id || it.id;
    byKey.set(key, [...(byKey.get(key) || []), it]);
  }
  return [...byKey.values()].map((list) => {
    const lead = list[0];
    const types = list.map((it) => it.type);
    const when = matchWhen(lead.match_date, lead.match_time);
    const seen = new Set<string>();
    const lines = list
      .map((it) => ({ title: plainTitle(it.title), body: plainTitle(it.body) }))
      .filter((l) => {
        const k = `${l.title}|${l.body}`;
        if (seen.has(k)) return false;
        seen.add(k);
        return Boolean(l.title || l.body);
      });
    return {
      heading: when ? when.replace(/^./, (c) => c.toUpperCase()) : "",
      place: String(lead.court_name || "").trim(),
      link: linkFor(lead, site),
      button: buttonFor(types),
      lines: lines.slice(-MAX_LINES_PER_GROUP),
      more: Math.max(0, lines.length - MAX_LINES_PER_GROUP),
    };
  });
}

export function matchMailSubject(input: MatchMailInput): string {
  const { items, verified } = input;
  if (!verified) return "Der er nyt om din kamp";
  const titles = new Set(items.map((it) => plainTitle(it.title)));
  const lead = items[items.length - 1];
  const when = matchWhen(lead.match_date, lead.match_time);
  if (titles.size === 1) {
    const title = [...titles][0] || "Nyt om din kamp";
    return when && !title.includes("kl.") ? `${title} · ${when}` : title;
  }
  const matches = new Set(items.map((it) => it.match_id || it.entity_id || it.id));
  return matches.size === 1 && when ? `Nyt om din kamp ${when}` : "Nyt om dine kampe";
}

function buttonHtml(link: string, label: string) {
  return `<a href="${escapeHtml(link)}" style="display:inline-block;background:${NAVY};color:#FFFFFF;text-decoration:none;font-size:15px;font-weight:700;border-radius:999px;padding:12px 22px">${escapeHtml(label)}</a>`;
}

export function buildMatchMail(input: MatchMailInput, opts: MatchMailOpts): MatchMail | null {
  const { items, verified } = input;
  if (!items.length) return null;

  const site = opts.siteUrl.replace(/\/+$/, "");
  const k = (url: string) => withKilde(url, MATCH_MAIL_KILDE);
  const subject = matchMailSubject(input);
  const name = String(input.firstName || "").trim();
  const greeting = verified && name ? `Hej ${name}` : "Hej";
  const prefsLink = k(`${site}/dashboard/notifikationer`);
  const why = "Du får denne mail, fordi du er med i en kamp på PadelMakker.";

  let summary: string;
  let bodyHtml = "";
  const textParts: string[] = [];

  if (!verified) {
    const link = k(groupItems(items, site)[0].link);
    summary = "Der er nyt om en kamp, du er med i.";
    const extra = "Log ind for at se det. Bekræft samtidig din e-mail i appen, så skriver vi mere i mailen næste gang.";
    bodyHtml = `<p style="margin:18px 0 18px;font-size:15px;line-height:1.55;color:${TEXT_MID}">${escapeHtml(extra)}</p>${buttonHtml(link, "Åbn PadelMakker")}`;
    textParts.push(extra, `Åbn PadelMakker: ${link}`);
  } else {
    const groups = groupItems(items, site);
    summary = groups.length === 1 ? "Der er nyt om din kamp." : `Der er nyt om ${groups.length} af dine kampe.`;

    for (const g of groups) {
      const lines = g.lines.map((l) => `
        <div style="margin:0 0 10px">
          <div style="font-size:15px;font-weight:700">${escapeHtml(l.title)}</div>
          ${l.body ? `<div style="font-size:14px;line-height:1.5;color:${TEXT_MID}">${escapeHtml(l.body)}</div>` : ""}
        </div>`).join("");
      const more = g.more ? `<div style="font-size:14px;color:${TEXT_MID};margin:0 0 10px">og ${g.more} mere i appen</div>` : "";
      const head = g.heading
        ? `<div style="background:${NAVY_BG};border-radius:12px;padding:12px 14px;margin:0 0 12px">
            <div style="font-size:16px;font-weight:800">${escapeHtml(g.heading)}</div>
            ${g.place ? `<div style="font-size:14px;color:${TEXT_MID}">${escapeHtml(g.place)}</div>` : ""}
          </div>`
        : "";
      bodyHtml += `<div style="margin:18px 0 6px">${head}${lines}${more}${buttonHtml(k(g.link), g.button)}</div>`;
      textParts.push([
        [g.heading, g.place].filter(Boolean).join(" · "),
        ...g.lines.map((l) => `- ${[l.title, l.body].filter(Boolean).join(": ")}`),
        ...(g.more ? [`- og ${g.more} mere i appen`] : []),
        `${g.button}: ${k(g.link)}`,
      ].filter(Boolean).join("\n"));
    }
  }

  const html = emailShellHtml({
    preheader: summary,
    logo: `${site}/icon-192-v2.png`,
    todayLabel: opts.todayLabel ?? copenhagenDateLabel(),
    greeting,
    summaryHtml: escapeHtml(summary),
    bodyHtml,
    footerHtml: `${escapeHtml(why)}<br>
    <a href="${escapeHtml(prefsLink)}" style="color:${NAVY}">Skift hvad du får besked om</a> · <a href="${escapeHtml(opts.unsubLink)}" style="color:${NAVY}">Afmeld mails om kampe</a>
    ${legalLineHtml(opts, site)}`,
  });

  const text = `${greeting}\n\n${summary}\n\n${textParts.join("\n\n")}\n\n${why}\n` +
    `Skift hvad du får besked om: ${prefsLink}\nAfmeld mails om kampe: ${opts.unsubLink}\n\n` +
    `PadelMakker · CVR ${opts.cvr} · ${site}/privatlivspolitik`;

  return { subject, text, html, itemIds: items.map((it) => it.id) };
}
