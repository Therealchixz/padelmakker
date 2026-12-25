// Opdigtede kampe til en prøvemail ({ "testTo": "x@y.dk", "testMail": "forslag" }), så
// ejeren kan se mailen i en rigtig indbakke. Bruges aldrig i en almindelig kørsel.

import type { MatchMailInput } from "./content.ts";

export type TestMail = "forslag" | "anmodning";
export const TEST_MAILS: readonly TestMail[] = ["forslag", "anmodning"];

const TEST_ID = "00000000-0000-4000-8000-000000000000";

function dateInDenmark(now: Date, days: number): string {
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Copenhagen" }).format(now);
  const d = new Date(`${today}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function testMailInput(kind: TestMail, now = new Date()): MatchMailInput {
  const input: MatchMailInput = { items: [], firstName: "Mette", verified: true };
  if (kind === "forslag") {
    return {
      ...input,
      proposals: [{
        ids: [], proposal_id: TEST_ID, play_date: dateInDenmark(now, 3), start_time: "18:00", end_time: "20:00",
        region: "Region Nordjylland", answer_date: dateInDenmark(now, 1), answer_time: "16:00", accepted: 2,
      }],
    };
  }
  return {
    ...input,
    asks: [{
      ids: [], match_id: TEST_ID, names: ["Clara Eksempel"], match_date: dateInDenmark(now, 2), match_time: "19:00",
      court_name: "Eksempel Padel", free: 2,
    }],
  };
}
