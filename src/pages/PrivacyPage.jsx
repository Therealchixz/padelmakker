import { LegalPageLayout } from '../components/LegalPageLayout';
import { LEGAL_INFO } from '../lib/legalInfo';
import { theme } from '../lib/platformTheme';

const h2 = { fontSize: '17px', fontWeight: 700, color: theme.text, margin: '24px 0 12px' };
const p = { color: theme.textMid };
const li = { marginBottom: '8px' };

export function PrivacyPage() {
  return (
    <LegalPageLayout title="Privatlivspolitik">
      <h2 style={h2}>Dataansvarlig</h2>
      <p style={p}>
        Dataansvarlig for behandlingen af personoplysninger i forbindelse med {LEGAL_INFO.brand} er{' '}
        <strong style={{ color: theme.text }}>{LEGAL_INFO.legalName}</strong>, CVR-nr. {LEGAL_INFO.cvr},{' '}
        der driver tjenesten på{' '}
        <a href={LEGAL_INFO.siteUrl} style={{ color: theme.accent, fontWeight: 600 }}>
          {LEGAL_INFO.siteUrl.replace(/^https:\/\//, '')}
        </a>
        . Kontakt ved spørgsmål om privatliv:{' '}
        <a href={`mailto:${LEGAL_INFO.email}`} style={{ color: theme.accent, fontWeight: 600 }}>
          {LEGAL_INFO.email}
        </a>
        .
      </p>

      <h2 style={h2}>Hvilke oplysninger vi behandler</h2>
      <ul style={{ margin: 0, paddingLeft: '1.25rem', color: theme.textMid }}>
        <li style={li}>
          <strong style={{ color: theme.text }}>Konto og login:</strong> e-mail, adgangskode (krypteret hos vores
          autentificeringsleverandør), telefonnummer til SMS-bekræftelse, sessions og login-metode (e-mail eller Google).
        </li>
        <li style={li}>
          <strong style={{ color: theme.text }}>Profil:</strong> navn, region, by, niveau, spillestil, bane-side,
          tilgængelighed, bio, valgt avatar (emoji eller uploadet billede), et valgfrit link til din Rankedin-profil og
          andre felter du selv udfylder.
        </li>
        <li style={li}>
          <strong style={{ color: theme.text }}>Aktivitet:</strong> kampe, resultater, ranking/ELO-historik,
          Americano-deltagelse, makkersøgning, beskeder/notifikationer i appen og præferencer for notifikationer.
        </li>
        <li style={li}>
          <strong style={{ color: theme.text }}>Gæster på en kamp:</strong> sætter du en ven uden konto på en kamp, gemmer vi kun
          det navn, du skriver. Brug gerne kun fornavnet. Du kan fjerne gæsten igen, så længe kampen ikke er gået i gang.
        </li>
        <li style={li}>
          <strong style={{ color: theme.text }}>Billeder fra kampe:</strong> spillerne i en 2v2-kamp kan lægge billeder op,
          når kampen er spillet. Kun kampens spillere, den, der oprettede kampen, og vores administratorer kan se dem. Vi
          fjerner oplysninger om sted og telefon fra billedet, før det sendes. Du kan altid slette dine egne billeder, og er
          du med på et billede, du ikke vil have liggende, så skriv til os, og vi fjerner det.
        </li>
        <li style={li}>
          <strong style={{ color: theme.text }}>Push-notifikationer:</strong> hvis du tilmelder dig browser-push,
          gemmer vi et teknisk abonnement (endpoint og nøgler) så vi kan sende relevante beskeder — du kan til enhver tid
          framelde dig i appen eller i browseren.
        </li>
        <li style={li}>
          <strong style={{ color: theme.text }}>Teknisk og sikkerhed:</strong> IP-adresse, browser/enhedsoplysninger,
          tidsstempler og logdata hos hosting og database, som er nødvendige for drift, sikkerhed, misbrugsforebyggelse og
          fejlretning (herunder captcha ved login/opret).
        </li>
      </ul>

      <h2 style={h2}>Formål og retsgrundlag</h2>
      <p style={p}>
        Vi behandler oplysninger for at levere tjenesten (brugerkonto, matching, kampe, baner-overblik, events),
        verificere identitet (SMS/e-mail), forbedre sikkerhed og fejlfinde, samt kommunikere med dig om kontoen og
        notifikationer du har bedt om. Behandlingen sker efter GDPR — typisk som nødvendig for at opfylde aftalen med dig
        (art. 6 stk. 1 litra b), samtykke hvor det kræves (fx push, litra a), og berettiget interesse i sikker drift og
        misbrugsforebyggelse (art. 6 stk. 1 litra f).
      </p>

      <h2 style={h2}>Beskeder om nye makkere og kampe</h2>
      <p style={p}>
        At blive sat i forbindelse med andre spillere er selve formålet med {LEGAL_INFO.brand}. Derfor er besked om nye
        makkere og kampe i dit område slået til, når du opretter en profil — det står på oprettelsessiden, før du
        opretter dig. Vi sender højst én sådan mail om dagen, og du hører aldrig om den samme spiller to gange inden for
        syv dage.
      </p>
      <p style={p}>
        Vi sender også en mail, når en af dine egne kampe bliver aflyst eller ændret, dagen før du skal spille, når en
        spiller inviterer dig til en kamp, og første gang en spiller skriver til dig. Resten af samtalen og alt andet om dine
        kampe får du kun som notifikation. Mailen kan rumme navnet på den spiller, der har ændret kampen, inviteret dig eller
        skrevet til dig, men aldrig selve beskeden. Vi gemmer, hvem du har fået sådan en mail om, så du kun får én. Har du ikke
        bekræftet din e-mail, står der kun, at der er nyt.
      </p>
      <p style={p}>
        Behandlingen sker for at levere det, du har oprettet dig for (art. 6 stk. 1 litra b) og ud fra en berettiget
        interesse i at gøre tjenesten brugbar (litra f). Du kan til enhver tid sige fra: hver mail har et
        afmeldingslink, der virker med ét klik og uden login, og du kan slå det fra under{' '}
        <strong style={{ color: theme.text }}>Profil → Notifikationer</strong>. Vi bruger ikke din e-mailadresse til
        reklame for andre produkter og videregiver den ikke til andre end de databehandlere, der er nævnt nedenfor.
      </p>
      <p style={p}>
        Links i vores mails og links til kampe, som spillere deler, har et lille mærke, der fortæller hvor de kom fra
        (fx den daglige mail eller en delt kamp). Når du trykker på et link og er logget ind, gemmer vi, hvor du kom
        fra, og hvornår. Vi bruger det kun til at
        se, om mailene er nyttige, så vi kan sende færre og bedre mails. Vi måler ikke, om du åbner mailen, og følger
        dig ikke rundt på andre sider. Oplysningen slettes sammen med din konto.
      </p>

      <h2 style={h2}>Underleverandører (databehandlere)</h2>
      <p style={p}>
        Vi bruger betroede leverandører, der behandler data på vores vegne og kun efter vores instruks:
      </p>
      <ul style={{ margin: '0 0 12px', paddingLeft: '1.25rem', color: theme.textMid }}>
        <li style={li}>
          <strong style={{ color: theme.text }}>Supabase</strong> — database, autentificering, API og fil-lagring.
        </li>
        <li style={li}>
          <strong style={{ color: theme.text }}>Vercel</strong> — hosting af webappen, levering af sider til din browser og besøgstal (se nedenfor).
        </li>
        <li style={li}>
          <strong style={{ color: theme.text }}>Twilio</strong> — udsendelse af SMS-koder til telefonbekræftelse (via
          Supabase Auth).
        </li>
        <li style={li}>
          <strong style={{ color: theme.text }}>Resend</strong> — udsendelse af e-mails fra tjenesten (bekræftelse,
          nulstilling af adgangskode og beskeder om dine egne kampe samt nye makkere og kampe). Resend modtager din e-mailadresse og
          mailens indhold for at kunne levere den.
        </li>
        <li style={li}>
          <strong style={{ color: theme.text }}>Google</strong> — hvis du vælger “Log ind med Google”; Google behandler
          oplysninger efter deres egne vilkår som selvstændig dataansvarlig for den del.
        </li>
        <li style={li}>
          <strong style={{ color: theme.text }}>OpenFreeMap</strong> — kortene i appen. Din browser henter kortet direkte fra
          OpenFreeMap, som derfor kan se din IP-adresse og hvilket område du ser på, men ikke hvem du er.
        </li>
        <li style={li}>
          <strong style={{ color: theme.text }}>Cloudflare Turnstile</strong> — sikkerhedscheck (captcha) ved login og
          oprettelse, når det er aktiveret.
        </li>
      </ul>

      <h2 style={h2}>Besøgstal og din by</h2>
      <p style={p}>
        Vi tæller, hvor mange der besøger de forskellige sider, med Vercel Web Analytics. Det sker uden cookies, og vi kan
        ikke se, hvem du er. Vi sender kun sidens navn; numre på kampe og spillere bliver skåret væk først. Tallene
        bruges kun til at gøre siden bedre (berettiget interesse, art. 6 stk. 1 litra f).
      </p>
      <p style={p}>
        Første gang du åbner forsiden eller banesiderne, gætter vi på din by ud fra din netforbindelse (IP-adressen), så
        du ser baner i nærheden. Gættet gemmes ikke hos os. Vælger du selv en by, husker din egen browser den.
      </p>

      <h2 style={h2}>Opslag din browser foretager</h2>
      <p style={p}>
        To tjenester hentes direkte fra din browser og ser derfor din IP-adresse:
      </p>
      <ul style={{ margin: '0 0 12px', paddingLeft: '1.25rem', color: theme.textMid }}>
        <li style={li}>
          <strong style={{ color: theme.text }}>Rankedin</strong> — kun når du selv trykker “Se Rankedin-profil” på en
          spillers profil. Så vises spillerens side fra rankedin.com i appen, og Rankedin behandler besøget efter deres
          egne vilkår. Vi sender ikke dine oplysninger til Rankedin.
        </li>
        <li style={li}>
          <strong style={{ color: theme.text }}>Have I Been Pwned</strong> — når du opretter dig: kontrol af, om den adgangskode du vælger er
          dukket op i et kendt datalæk. Din adgangskode forlader <em>ikke</em> din enhed: vi sender kun de første fem
          tegn af et tjeksum af den og sammenligner svaret lokalt. Tjenesten kan hverken se adgangskoden eller hvem du er.
        </li>
      </ul>
      <p style={p}>
        Database og autentificering hos Supabase er konfigureret til hosting inden for <strong style={{ color: theme.text }}>EU/EØS</strong>.
        Vercel leverer indhold fra deres netværk; personoplysninger i appen lagres primært hos Supabase, ikke hos
        bookingcentre, når du klikker videre til eksterne bookingsider.
      </p>

      <h2 style={h2}>Eksterne bookinglinks</h2>
      <p style={p}>
        Når du booker bane hos et center (fx via Halbooking, MATCHi, Bookli, Playtomic eller centrets egen side), gælder det
        pågældende centres privatlivspolitik. PadelMakker modtager typisk ikke dine betalingsoplysninger fra disse systemer.
      </p>

      <h2 style={h2}>Opbevaring</h2>
      <ul style={{ margin: 0, paddingLeft: '1.25rem', color: theme.textMid }}>
        <li style={li}>
          <strong style={{ color: theme.text }}>Aktiv konto:</strong> profil, kampe og tilknyttede data opbevares, så
          længe du har en konto og bruger tjenesten.
        </li>
        <li style={li}>
          <strong style={{ color: theme.text }}>Sletning:</strong> når du beder om sletning eller vi lukker din konto,
          sletter eller anonymiserer vi personoplysninger, der ikke skal gemmes længere — som udgangspunkt inden for{' '}
          <strong style={{ color: theme.text }}>30 dage</strong>, medmindre længere opbevaring er påkrævet ved lov eller
          nødvendig for at håndtere tvister.
        </li>
        <li style={li}>
          <strong style={{ color: theme.text }}>Dokumentation for accept:</strong> vi gemmer tidspunktet for, at du
          accepterede handelsbetingelser og privatlivspolitik, og hvilken version du accepterede. Det er vi forpligtet
          til efter GDPR art. 7, og det opbevares så længe du har en konto.
        </li>
        <li style={li}>
          <strong style={{ color: theme.text }}>Tekniske logs:</strong> server- og sikkerhedslogs opbevares typisk i op til{' '}
          <strong style={{ color: theme.text }}>90 dage</strong>, medmindre længere periode er nødvendig ved sikkerhedshændelser.
        </li>
        <li style={li}>
          <strong style={{ color: theme.text }}>Backups:</strong> kan indeholde slettede data i en kort periode, indtil
          backup-cyklusser er roteret.
        </li>
      </ul>

      <h2 style={h2}>Aldersgrænse</h2>
      <p style={p}>
        Tjenesten er rettet mod personer på mindst <strong style={{ color: theme.text }}>{LEGAL_INFO.minAgeYears} år</strong>.
        Opretter du konto som forælder/værge for en mindreårig, er du ansvarlig for, at brugen sker i overensstemmelse med
        gældende regler.
      </p>

      <h2 style={h2}>Dine rettigheder</h2>
      <p style={p}>
        Efter GDPR har du blandt andet ret til indsigt, berigtigelse, sletning, begrænsning af behandling og
        dataportabilitet (hvor det gælder). Du kan klage til{' '}
        <a href="https://www.datatilsynet.dk" style={{ color: theme.accent, fontWeight: 600 }}>
          Datatilsynet
        </a>
        . Kontakt os på{' '}
        <a href={`mailto:${LEGAL_INFO.email}`} style={{ color: theme.accent, fontWeight: 600 }}>
          {LEGAL_INFO.email}
        </a>{' '}
        for anmodninger — vi svarer som udgangspunkt inden for en måned.
      </p>

      <h2 style={h2}>Ændringer</h2>
      <p style={{ marginBottom: 0, color: theme.textMid }}>
        Vi kan opdatere denne politik; væsentlige ændringer fremgår af datoen øverst. Ved fortsat brug efter opdatering
        accepterer du den gældende version, medmindre loven kræver særskilt samtykke.
      </p>
    </LegalPageLayout>
  );
}
