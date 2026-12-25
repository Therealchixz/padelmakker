import { ArrowRight } from 'lucide-react';
import { LegalPageLayout } from '../components/LegalPageLayout';
import { TekstGruppe, TekstKort, TekstTal } from '../components/TekstKort';
import { landingEloScoreExample as ex } from '../lib/landingEloExplainer';

const SHORT = [
  'Vinder du, går din rating op. Taber du, går den ned.',
  'Slår du et stærkere hold, får du flere point. Taber du til et svagere hold, mister du flere.',
  'En stor sejr giver lidt mere end en tæt sejr.',
  'Ratingen ændres først, når modstanderholdet har bekræftet resultatet.',
  'Nye spillere starter omkring 1000 og flytter sig hurtigere i starten.',
  'Americano og Mexicano har deres egen Turnerings-ELO, som ikke påvirker din 2v2-ELO.',
];

/**
 * ELO forklaret: først et eksempel og den korte version i almindeligt dansk,
 * derefter hele udregningen for dem, der vil have detaljerne.
 */
export function EloExplainerPage() {
  return (
    <LegalPageLayout
      title="Sådan virker ELO på PadelMakker"
      lead="ELO er din rating. Den viser dit niveau ud fra dine resultater, så du kan finde kampe, der er jævnbyrdige."
      showSignupCta
    >
      <figure className="pm-tk pm-tk-elo">
        <figcaption>Eksempel</figcaption>
        <div className="pm-tk-elo-tal">
          <b>{ex.oldElo}</b>
          <ArrowRight size={24} aria-label="bliver til" />
          <b>{ex.newElo}</b>
          <span>+{ex.delta}</span>
        </div>
        <p>
          {ex.playerName} og hans makker vinder <strong>{ex.result.replace(/^Vundet /, '')}</strong> mod et hold, der er lidt
          stærkere end dem. Da modstanderne har bekræftet resultatet, går {ex.playerName} fra {ex.oldElo} til {ex.newElo} ELO.
        </p>
      </figure>

      <TekstKort title="Kort fortalt">
        <ul className="pm-tk-linjer">{SHORT.map((item) => <li key={item}>{item}</li>)}</ul>
      </TekstKort>

      <TekstGruppe id="elo-udregning" title="Hele udregningen">
        <div className="pm-tk">
          <h3>Din forventning</h3>
          <p>
            Før kampen beregnes, hvor sandsynligt det er, at du vinder, ud fra din egen rating mod{' '}
            <strong>modstanderholdets gennemsnit</strong>. Derfor kan du og din makker få forskellige point i samme kamp.
          </p>
          <h3>Selve ændringen</h3>
          <p>
            For hver spiller: <strong>ændring ≈ K × (resultat − forventning) × sejrsmargin</strong>. Resultat er 1 ved
            sejr, 0,5 ved uafgjort og 0 ved nederlag.
          </p>
          <p>
            Ved uafgjort er der ingen sejrsmargin, og forventningen er dit holds gennemsnit mod det andet holds. Derfor
            mister favoritterne lidt ELO, og det andet hold får lidt. Er holdene lige stærke, sker der næsten ingenting.
          </p>
        </div>

        <div className="pm-tk">
          <h3>K: hvor meget én kamp kan flytte</h3>
          <p>K afhænger af, hvor mange kampe du har spillet.</p>
          <TekstTal rows={[['0–9 kampe', 'K = 56'], ['10–29 kampe', 'K = 44'], ['30+ kampe', 'K = 32']]} />
        </div>

        <div className="pm-tk">
          <h3>Sejrsmargin</h3>
          <p>Forskellen i vundne partier over alle sæt giver et lille tillæg.</p>
          <TekstTal rows={[['0–4 partier', '× 1,00'], ['5–9 partier', '× 1,20'], ['10–14 partier', '× 1,40'], ['15+ partier', '× 1,60']]} />
        </div>

        <div className="pm-tk">
          <h3>Balance og bundgrænse</h3>
          <p>
            Point flyttes mellem spillerne, så de fire i en kamp tilsammen hverken får eller mister point (på nær afrunding).
            Nye profiler starter omkring 1000, og ingen kan komme under 100.
          </p>
          <h3>Turnerings-ELO</h3>
          <p>
            Når en Americano eller Mexicano er færdig, beregnes Turnerings-ELO ud fra slutstillingen (de samlede point), og
            ændringen gemmes i din turneringshistorik.
          </p>
        </div>
      </TekstGruppe>
    </LegalPageLayout>
  );
}
