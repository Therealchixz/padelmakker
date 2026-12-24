import { LegalPageLayout } from '../components/LegalPageLayout';

export function CampaignRulesPage() {
  return (
    <LegalPageLayout title="Regler for Første 200" legal>
      <p>
        De første 200 spillere med udfyldt profil og bekræftet e-mail og telefon deltager i lodtrækning om en padel-præmie. Kampagnen gælder både
        eksisterende og nye brugere — pladserne fordeles efter hvem der først opfylder kravene.
      </p>

      <h2>Hvem kan deltage?</h2>
      <ul>
        <li>Du har bekræftet e-mail og telefonnummer med SMS (eller er undtaget af admin for SMS).</li>
        <li>Din profil er udfyldt: navn, fødselsår og spillestil. Spilledag er ikke et krav.</li>
        <li>Du accepterer at deltage i lodtrækningen, når du er kvalificeret.</li>
      </ul>

      <h2>Hvordan får jeg en plads?</h2>
      <p>
        Når du opfylder kravene, tilmeldes du automatisk og får et lodnummer (1–200). Eksisterende kvalificerede
        brugere tæller med fra start — sorteret efter hvornår profilen blev oprettet.
      </p>

      <h2>Præmie og lodtrækning</h2>
      <p>
        Præmien er en padel-pakke (bolde og greb). Det præcise indhold annonceres inden lodtrækning. Vinderen
        kontaktes via appen/e-mail. Lodtrækningen gennemføres, når de 200 pladser er fyldt eller kampagnen
        afsluttes.
      </p>

      <h2>Månedens mester</h2>
      <p>
        Månedens mester (top 1 på månedlig rangliste) er annonceret som &quot;Kommer snart&quot; og aktiveres
        først, når der er nok aktive spillere på platformen.
      </p>

      <h2>Spørgsmål?</h2>
      <p>
        Skriv til{' '}
        <a href="mailto:kontakt@padelmakker.dk">
          kontakt@padelmakker.dk
        </a>
        .
      </p>
    </LegalPageLayout>
  );
}
