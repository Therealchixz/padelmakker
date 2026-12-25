// Indhold til mails om ens egne kampe, om det, der venter på ens svar (kampforslag og
// "vil gerne være med"), om invitationer til en kamp og om en ny spillers første besked.
// Ingen Deno- eller npm-imports, så det kan testes direkte fra node
// (tests/unit/kampMails.test.mjs og tests/unit/mailsDerVenterPaaSvar.test.mjs).
//
// Samme ramme og farver som den daglige mail (send-discovery-digest/content.ts).

import {
  copenhagenDateLabel,
  emailShellHtml,
  escapeHtml,
  legalLineHtml,
  matchLevelLabel,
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

/** En invitation til en 2v2-kamp. from_name er null, hvis afsenderen ikke er med i kampen. */
export type MatchMailInvite = {
  ids: string[];
  match_id: string;
  from_name: string | null;
  match_date: string | null;
  match_time: string | null;
  court_name: string | null;
  level_range: string | null;
  free: number;
};

/** En spiller, der har skrevet for første gang. */
export type MatchMailDm = { sender_id: string; sender_name: string | null };

/** Appen har fundet fire spillere, og modtageren har ikke svaret endnu. Fristen er dansk tid. */
export type MatchMailProposal = {
  ids: string[];
  proposal_id: string;
  play_date: string | null;
  start_time: string | null;
  end_time: string | null;
  region: string | null;
  answer_date: string | null;
  answer_time: string | null;
  /** Så mange af de fire har allerede sagt ja. */
  accepted: number;
};

/** Spillere, der beder om en plads i modtagerens egen kamp. Navnene kommer fra deres profiler. */
export type MatchMailAsk = {
  ids: string[];
  match_id: string;
  names: string[];
  match_date: string | null;
  match_time: string | null;
  court_name: string | null;
  free: number;
};

export type MatchMailInput = {
  items: MatchMailItem[];
  proposals?: MatchMailProposal[];
  asks?: MatchMailAsk[];
  invites?: MatchMailInvite[];
  dms?: MatchMailDm[];
  firstName?: string | null;
  /** Falsk: adressen er aldrig bekræftet, så mailen må ikke rumme navne. */
  verified: boolean;
};

export type MatchMailOpts = { siteUrl: string; unsubLink: string; cvr: string; todayLabel?: string };

export type MatchMail = {
  subject: string;
  text: string;
  html: string;
  /** Notifikationer, mailen dækker (alt andet end beskeder). */
  itemIds: string[];
  /** Spillere, hvis første besked mailen dækker. */
  senderIds: string[];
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

/**
 * Et navn, en anden spiller selv har skrevet. Ligner det en adresse eller et link,
 * bruges det ikke: mailprogrammer gør "vind.dk" til et link, og mailen er fra os.
 */
export function personName(value: string | null | undefined): string {
  const name = plainTitle(value).slice(0, 60).trim();
  return !name || /[@/:]|www\.|\.\p{L}{2,}/iu.test(name) ? "En spiller" : name;
}

const firstNameOf = (value: string | null | undefined) => {
  const name = personName(value);
  return name === "En spiller" ? name : name.split(" ")[0];
};

/** "så Clara ved besked", eller "så spilleren ved besked", hvis navnet ikke kan bruges. */
const answerName = (value: string) => {
  const name = firstNameOf(value);
  return name === "En spiller" ? "spilleren" : name;
};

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
    // Er kampen aflyst, findes dens side ikke længere.
    const cancelled = types.some((t) => t.endsWith("_cancelled"));
    return {
      heading: upperFirst(when),
      place: String(lead.court_name || "").trim(),
      link: cancelled ? `${site}/dashboard/kampe` : linkFor(lead, site),
      button: cancelled ? "Find en anden kamp" : buttonFor(types),
      lines: lines.slice(-MAX_LINES_PER_GROUP),
      more: Math.max(0, lines.length - MAX_LINES_PER_GROUP),
    };
  });
}

const upperFirst = (value: string) => value.replace(/^./, (c) => c.toUpperCase());

const freeLabel = (free: number) => (free > 0 ? `${free} ${free === 1 ? "ledig plads" : "ledige pladser"}` : "");

/** Et kampforslag: fristen er det vigtigste, for siger én ikke ja i tide, falder det for alle fire. */
function proposalGroup(pr: MatchMailProposal, site: string): Group {
  // Tiden står på linjen under datoen: "Onsdag 23. september kl. 18:00–20:00" knækker på en telefon.
  const [start, end] = [pr.start_time, pr.end_time].map((t) => /^(\d{1,2}:\d{2})/.exec(String(t || ""))?.[1]);
  const accepted = Number(pr.accepted) || 0;
  return {
    heading: upperFirst(matchWhen(pr.play_date, null)),
    place: [start && end ? `Kl. ${start}–${end}` : "", String(pr.region || "").trim()].filter(Boolean).join(" · "),
    link: `${site}/dashboard/hjem?forslag=${encodeURIComponent(pr.proposal_id)}`,
    button: "Se og svar",
    lines: [{
      title: `Svar senest ${matchWhen(pr.answer_date, pr.answer_time)}`,
      body: `Alle fire skal sige ja, før kampen er på plads.${accepted > 0 ? ` ${accepted} har allerede sagt ja.` : ""}`,
    }],
    more: 0,
  };
}

/** Én blok pr. kamp, nogen gerne vil være med i. */
function askGroup(ask: MatchMailAsk, site: string): Group {
  const names = ask.names.map(personName);
  return {
    heading: upperFirst(matchWhen(ask.match_date, ask.match_time)),
    place: [String(ask.court_name || "").trim(), freeLabel(Number(ask.free) || 0)].filter(Boolean).join(" · "),
    link: `${site}/dashboard/kampe/2v2/${encodeURIComponent(ask.match_id)}`,
    button: "Se og svar",
    lines: names.slice(0, MAX_LINES_PER_GROUP).map((name) => ({ title: `${name} vil gerne være med`, body: "" })),
    more: Math.max(0, names.length - MAX_LINES_PER_GROUP),
  };
}

/** Én blok pr. kamp, man er inviteret til. */
function inviteGroup(inv: MatchMailInvite, site: string): Group {
  const when = matchWhen(inv.match_date, inv.match_time);
  const level = matchLevelLabel(inv.level_range);
  const free = Number(inv.free) || 0;
  return {
    heading: upperFirst(when),
    place: String(inv.court_name || "").trim(),
    link: `${site}/dashboard/kampe/2v2/${encodeURIComponent(inv.match_id)}`,
    button: "Se kampen",
    lines: [{
      title: `${personName(inv.from_name)} inviterer dig til padel`,
      body: [freeLabel(free), level].filter(Boolean).join(" · "),
    }],
    more: 0,
  };
}

/** Beskedens tekst er med vilje ikke med: den læses i appen. */
function dmGroup(dm: MatchMailDm, site: string): Group {
  return {
    heading: "",
    place: "",
    link: `${site}/dashboard/beskeder?med=${encodeURIComponent(dm.sender_id)}`,
    button: "Læs beskeden",
    lines: [{ title: `${personName(dm.sender_name)} har skrevet til dig`, body: "Du får kun mail om den første besked fra en spiller." }],
    more: 0,
  };
}

function inviteSubject(invites: MatchMailInvite[]): string {
  if (invites.length > 1) return `Du er inviteret til ${invites.length} kampe`;
  const when = matchWhen(invites[0].match_date, invites[0].match_time);
  return `${firstNameOf(invites[0].from_name)} inviterer dig til padel${when ? ` · ${when}` : ""}`;
}

function proposalSubject(proposals: MatchMailProposal[]): string {
  if (proposals.length > 1) return `Du har ${proposals.length} kampe at bekræfte`;
  const when = matchWhen(proposals[0].play_date, proposals[0].start_time);
  return `I er 4 – bekræft jeres kamp${when ? ` · ${when}` : ""}`;
}

function askSubject(asks: MatchMailAsk[]): string {
  const names = asks.flatMap((a) => a.names);
  const who = names.length === 1 ? firstNameOf(names[0]) : `${names.length} spillere`;
  if (asks.length > 1) return `${who} vil gerne være med i dine kampe`;
  const when = matchWhen(asks[0].match_date, asks[0].match_time);
  return `${who} vil gerne være med i din kamp${when ? ` · ${when}` : ""}`;
}

/** Det vigtigste først: nyt om ens egne kampe, så det, der venter på svar, så invitationer og beskeder. */
export function matchMailSubject(input: MatchMailInput): string {
  const { items, proposals = [], asks = [], invites = [], dms = [], verified } = input;
  if (!verified) {
    if (items.length) return "Der er nyt om din kamp";
    if (proposals.length) return "Vi har fundet en kamp til dig";
    return asks.length ? "Der er nyt om din kamp" : "Der er nyt til dig på PadelMakker";
  }
  if (!items.length && proposals.length) return proposalSubject(proposals);
  if (!items.length && asks.length) return askSubject(asks);
  if (!items.length && invites.length) return inviteSubject(invites);
  if (!items.length) {
    return dms.length === 1
      ? `${firstNameOf(dms[0].sender_name)} har skrevet til dig på PadelMakker`
      : `${dms.length} spillere har skrevet til dig på PadelMakker`;
  }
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
  const { items, proposals = [], asks = [], invites = [], dms = [], verified } = input;
  if (!items.length && !proposals.length && !asks.length && !invites.length && !dms.length) return null;

  const site = opts.siteUrl.replace(/\/+$/, "");
  const k = (url: string) => withKilde(url, MATCH_MAIL_KILDE);
  const subject = matchMailSubject(input);
  const name = String(input.firstName || "").trim();
  const greeting = verified && name ? `Hej ${name}` : "Hej";
  const prefsLink = k(`${site}/dashboard/notifikationer/indstillinger`);
  const reasons = [
    items.length ? "du er med i en kamp" : "",
    proposals.length ? "du har skrevet, hvornår du kan spille" : "",
    asks.length ? "du har oprettet en kamp" : "",
    invites.length ? "en spiller har inviteret dig til en kamp" : "",
    dms.length ? "en spiller har skrevet til dig for første gang" : "",
  ].filter(Boolean);
  const why = `Du får denne mail, fordi ${reasons.join(", og ")} på PadelMakker.`;

  const groups = [
    ...groupItems(items, site),
    ...proposals.map((pr) => proposalGroup(pr, site)),
    ...asks.map((a) => askGroup(a, site)),
    ...invites.map((i) => inviteGroup(i, site)),
    ...dms.map((d) => dmGroup(d, site)),
  ];
  let summary: string;
  let bodyHtml = "";
  const textParts: string[] = [];

  if (!verified) {
    const link = k(groups[0].link);
    summary = items.length
      ? "Der er nyt om en kamp, du er med i."
      : proposals.length
        ? "Vi har fundet en kamp til dig, og du skal svare i appen."
        : asks.length
          ? "Der er nyt om en kamp, du har oprettet."
          : "En spiller har kontaktet dig på PadelMakker.";
    const extra = "Log ind for at se det. Bekræft samtidig din e-mail i appen, så skriver vi mere i mailen næste gang.";
    bodyHtml = `<p style="margin:18px 0 18px;font-size:15px;line-height:1.55;color:${TEXT_MID}">${escapeHtml(extra)}</p>${buttonHtml(link, "Åbn PadelMakker")}`;
    textParts.push(extra, `Åbn PadelMakker: ${link}`);
  } else {
    const askers = asks.flatMap((a) => a.names);
    const own = groups.length - proposals.length - asks.length - invites.length - dms.length;
    summary = own === 1
      ? "Der er nyt om din kamp."
      : own > 1
        ? `Der er nyt om ${own} af dine kampe.`
        : proposals.length
          ? "Vi har fundet tre andre, der kan spille, når du kan."
          : asks.length
            ? `Sig ja eller nej i appen, så ${askers.length === 1 ? answerName(askers[0]) : "de"} ved besked.`
            : invites.length && dms.length
              ? "Du er inviteret til padel, og du har fået en ny besked."
              : invites.length
                ? "Der er en plads til dig. Tilmeld dig i appen, hvis du kan."
                : "Svar i appen, så kan I aftale en kamp.";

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
    <a href="${escapeHtml(prefsLink)}" style="color:${NAVY}">Skift hvad du får besked om</a> · <a href="${escapeHtml(opts.unsubLink)}" style="color:${NAVY}">Afmeld mails om kampe og beskeder</a>
    ${legalLineHtml(opts, site)}`,
  });

  const text = `${greeting}\n\n${summary}\n\n${textParts.join("\n\n")}\n\n${why}\n` +
    `Skift hvad du får besked om: ${prefsLink}\nAfmeld mails om kampe og beskeder: ${opts.unsubLink}\n\n` +
    `PadelMakker · CVR ${opts.cvr} · ${site}/privatlivspolitik`;

  return {
    subject,
    text,
    html,
    itemIds: [...items.map((it) => it.id), ...[...proposals, ...asks, ...invites].flatMap((g) => g.ids)],
    senderIds: dms.map((d) => d.sender_id),
  };
}
