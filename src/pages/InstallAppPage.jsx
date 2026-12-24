import { LegalPageLayout } from '../components/LegalPageLayout';
import { TekstKort, TekstTrin } from '../components/TekstKort';

export function InstallAppPage() {
  return (
    <LegalPageLayout
      title="Læg PadelMakker på telefonen"
      lead="PadelMakker ligger ikke i App Store eller Google Play. Du lægger siden på din hjemmeskærm og åbner den som en almindelig app. På iPhone er det også dét, der skal til, for at vi kan sende dig notifikationer på telefonen."
    >
      <TekstKort title="iPhone og iPad (Safari)">
        <TekstTrin
          steps={[
            <>Åbn <strong>padelmakker.dk</strong> i Safari.</>,
            <>Tryk på <strong>knappen Del</strong> (firkant med pil op). Kan du ikke se den, så tryk først på de tre prikker (•••).</>,
            <>Rul ned, og vælg <strong>“Føj til hjemmeskærm”</strong> (på engelsk “Add to Home Screen”).</>,
            <>Bekræft navnet, og tryk <strong>Tilføj</strong>.</>,
          ]}
        />
        <p>Nu ligger ikonet på hjemmeskærmen. Første gang du åbner det, skal du logge ind.</p>
      </TekstKort>

      <TekstKort title="Android (Chrome)">
        <TekstTrin
          steps={[
            <>Åbn <strong>padelmakker.dk</strong> i Chrome.</>,
            <>Tryk på <strong>⋮</strong> (menu), og vælg <strong>“Føj til startskærm”</strong> eller <strong>“Installer app”</strong>. Teksten kan være lidt anderledes på din telefon.</>,
            <>Bekræft installationen.</>,
          ]}
        />
      </TekstKort>

      <TekstKort title="Computer (Chrome, Edge)">
        <p>
          Tryk på det lille <strong>installér-ikon</strong> i adresselinjen, eller vælg “Installer PadelMakker” i menuen. Så
          åbner siden i sit eget vindue.
        </p>
      </TekstKort>

      <TekstKort title="Opdateringer">
        <p>Appen opdaterer sig selv, næste gang du åbner den. Du skal ikke hente noget.</p>
      </TekstKort>
    </LegalPageLayout>
  );
}
