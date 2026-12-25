import { Link } from 'react-router-dom';
import { LegalPageLayout } from '../components/LegalPageLayout';
import { TekstGruppe } from '../components/TekstKort';

/** Ét spørgsmål som fold-ud (details/summary): kort liste at skimme, svaret når man vil læse det. */
function Q({ title, children }) {
  return (
    <details className="pm-faq-item">
      <summary>{title}</summary>
      <div className="pm-faq-answer">{children}</div>
    </details>
  );
}

function Group({ id, title, children }) {
  return (
    <TekstGruppe id={id} title={title}>
      <div className="pm-tk pm-faq-list">{children}</div>
    </TekstGruppe>
  );
}

const groups = [
  { id: 'faq-kom-i-gang', label: 'Kom i gang' },
  { id: 'faq-kampe', label: 'Kampe' },
  { id: 'faq-konto', label: 'Konto' },
];

/** Ruller ned uden at lægge et skridt i historikken, så tilbage-pilen stadig går til siden før. */
function jumpTo(e, id) {
  const heading = document.getElementById(id);
  if (!heading) return;
  e.preventDefault();
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  heading.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
}

export function FaqPage() {
  return (
    <LegalPageLayout
      title="Ofte stillede spørgsmål"
      lead={<>Finder du ikke svaret, så skriv til <a href="mailto:kontakt@padelmakker.dk">kontakt@padelmakker.dk</a>.</>}
      nav={(
        <nav className="pm-tekst-nav" aria-label="Emner">
          {groups.map((g) => <a key={g.id} href={`#${g.id}`} onClick={(e) => jumpTo(e, g.id)}>{g.label}</a>)}
        </nav>
      )}
      showSignupCta
    >
      <Group id="faq-kom-i-gang" title="Kom i gang">
        <Q title="Koster PadelMakker noget?">
          <p>
            Nej, det er gratis at oprette profil og bruge appen. Baner bookes hos centrene, og deres priser og vilkår gælder dér.
          </p>
        </Q>

        <Q title="Hvordan opretter jeg en profil?">
          <p>
            Du svarer på fem korte spørgsmål, ét ad gangen, og skriver den kode, du får på SMS. Så er du inde. Du kan også starte med <strong>Google</strong>, så slipper du for at vælge
            en adgangskode. SMS-koden kræves stadig.
          </p>
        </Q>

        <Q title="Hvorfor skal jeg bekræfte telefon og e-mail?">
          <p>
            SMS-koden sikrer, at hver spiller er en rigtig person, så der ikke er falske profiler. Den kræves, før du kommer ind.
            E-mailen bekræfter du bagefter med det link, vi sender. Den bruges, hvis du glemmer din adgangskode, og til vigtige
            beskeder om din konto.
          </p>
        </Q>

        <Q title="Hvilke områder kan jeg vælge?">
          <p>
            De otte landsdele: Nordjylland, Vestjylland, Østjylland, Sydjylland, Fyn, Sjælland, Hovedstaden og Bornholm.
            Du vælger også din by, så forslag til makkere og kampe passer til, hvor du helst spiller.
          </p>
        </Q>

        <Q title="Får jeg notifikationer?">
          <p>
            Ja. Du får notifikationer i appen og på telefonen, hvis du tillader det eller har lagt PadelMakker på
            din hjemmeskærm. Det gælder fx kampinvitationer, beskeder og resultater, der skal bekræftes. Vi sender kun en e-mail, når
            din kamp bliver aflyst eller ændret, dagen før du skal spille, når vi har fundet en kamp til dig, som du skal
            bekræfte, når nogen beder om en plads i din kamp, når en spiller inviterer dig til en kamp, og første gang en
            spiller skriver til dig. Der er også en daglig mail om nye makkere og kampe, der passer dig. Du styrer det hele under notifikationsklokken.
          </p>
        </Q>
      </Group>

      <Group id="faq-kampe" title="Kampe og ELO">
        <Q title="Hvordan virker ELO?">
          <p>
            ELO er din rating. Når en 2v2-kamp er spillet og bekræftet af modstanderne, går din rating op ved sejr og ned ved
            nederlag. Slår du et stærkere hold, får du flere point. Du og din makker kan få forskellige point i samme kamp, fordi
            I hver især sammenlignes med modstandernes niveau.
          </p>
          <p>
            <Link to="/elo">
              Se et eksempel og hele udregningen
            </Link>
          </p>
        </Q>

        <Q title="Hvordan skriver vi stillingen ind, mens vi spiller?">
          <p>
            Åbn kampen, og tryk <strong>Skriv sæt 1</strong>, når det første sæt er slut. Tryk <strong>Gem sæt 1</strong>. Så
            får sættet et flueben, og det næste sæt kommer frem. Alle fire kan gøre det, og alle fire kan se stillingen.
          </p>
          <p>
            Er I færdige, så tryk <strong>Afslut kampen</strong>. Her ser du, hvem der har vundet, før du sender resultatet.
            Skal kampen ikke tælle, fx fordi en blev skadet, så vælg <strong>Luk kampen uden resultat</strong>.
          </p>
        </Q>

        <Q title="Hvordan bekræftes et kampresultat?">
          <p>
            Når resultatet er sendt, skal modstanderholdet bekræfte det, før ELO opdateres. Det holder ranglisten fair og
            fanger tastefejl.
          </p>
        </Q>

        <Q title="Hvad gør vi, hvis vi ikke når at spille færdig?">
          <p>
            Skriv, hvor langt I kom. Det hold, der fører i det sidste sæt, får sættet. Står det lige i sæt, er kampen
            uafgjort. Så mister favoritterne lidt ELO, og det andet hold får lidt.
          </p>
          <p>
            Det gør ikke noget, at I spiller længere, end I havde skrevet. Kampen bliver stående i to uger, så I kan nå at
            skrive resultatet ind.
          </p>
        </Q>

        <Q title="Hvad er forskellen på åbne og lukkede 2v2-kampe?">
          <p>
            <strong>Åbne</strong> kampe kan andre melde sig til direkte (eller på venteliste, hvis kampen er fuld).{' '}
            <strong>Lukkede</strong> kampe kræver, at opretteren godkender, hvem der spiller. Det er praktisk, når I
            allerede har aftalt holdene.
          </p>
        </Q>

        <Q title="Kan jeg spille med en makker, der ikke er på PadelMakker?">
          <p>
            Ja. Åbn kampen, og tryk <strong>Sæt en gæst på</strong>. Du skriver bare et navn. I kan stadig taste
            resultatet, men kampen tæller ikke i ELO, fordi gæsten ikke har en rating at spille imod.
          </p>
        </Q>

        <Q title="Hvad er Americano og Mexicano?">
          <p>
            To sjove turneringsformer for 4 til 16 spillere, hvor man skifter makker undervejs.
          </p>
          <ul>
            <li>
              <strong>Americano:</strong> Du spiller med en ny makker i hver runde. Hver kamp spilles til et fast
              antal point (16, 24 eller 32), og dine point lægges sammen. Flest point vinder.
            </li>
            <li>
              <strong>Mexicano:</strong> Samme idé, men efter hver runde sættes holdene ud fra stillingen, så du
              møder spillere på dit eget niveau, efterhånden som turneringen skrider frem.
            </li>
          </ul>
          <p>PadelMakker laver rundeplanen og holder stillingen for jer.</p>
          <p>
            Må I stoppe, før alle runder er spillet, kan den, der har oprettet turneringen, trykke{' '}
            <strong>Tiden er gået: slut nu</strong>. Skal den slet ikke tælle, så vælg <strong>Luk turneringen uden resultat</strong>.
          </p>
        </Q>

        <Q title="Tæller turneringer med i min almindelige ELO?">
          <p>
            Nej. Americano og Mexicano har deres egen <strong>Turnerings-ELO</strong>, som holdes adskilt fra din
            2v2-ELO, så de to ikke påvirker hinanden.
          </p>
        </Q>

        <Q title="Hvad er Liga?">
          <p>
            Liga er holdturneringer i appen. I opretter eller melder jer til med et hold, spiller efter et kampprogram og følger
            stillingen. Holdet har sin egen chat, så I kan aftale tider.
          </p>
        </Q>

        <Q title="Hvad er aktiv søgning?">
          <p>
            Når du markerer dig som klar til kamp, kan andre se, at du søger makker eller kamp lige nu. Det er praktisk, når I vil
            finde nogen samme dag uden at skrive rundt.
          </p>
        </Q>

        <Q title="Booker jeg banen direkte i PadelMakker?">
          <p>
            I appen kan du se ledige tider hos 150+ centre. Når du vil booke, sendes du videre til centrets eget system (fx
            Halbooking, MATCHi, Bookli eller Playtomic), så betaling og afbestilling følger deres regler.
          </p>
        </Q>
      </Group>

      <Group id="faq-konto" title="Konto og data">
        <Q title="Jeg kan ikke logge ind. Hvad gør jeg?">
          <p>
            Du kan logge ind med enten din e-mail eller dit telefonnummer og din adgangskode. Har du glemt adgangskoden, så tryk
            på «Glemt adgangskode?» på login-siden, så sender vi et link til din e-mail. Har du kun bekræftet dit telefonnummer og
            ikke din e-mail, så skriv til{' '}
            <a href="mailto:kontakt@padelmakker.dk">kontakt@padelmakker.dk</a>,
            så hjælper vi.
          </p>
        </Q>

        <Q title="Kan jeg slette min profil?">
          <p>
            Ja, det gør du selv: Åbn <strong>Profil</strong> i appen, tryk{' '}
            <strong>Rediger</strong>, og vælg <strong>Slet min konto</strong> nederst. Kan du
            ikke logge ind, så skriv til kontakt@padelmakker.dk. Læs mere i{' '}
            <Link to="/privatlivspolitik">privatlivspolitikken</Link>.
          </p>
        </Q>
      </Group>
    </LegalPageLayout>
  );
}
