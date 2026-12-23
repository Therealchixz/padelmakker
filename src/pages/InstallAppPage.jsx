import { LegalPageLayout } from '../components/LegalPageLayout';
import { theme } from '../lib/platformTheme';

export function InstallAppPage() {
  return (
    <LegalPageLayout title="Læg PadelMakker på telefonen" showUpdated={false}>
      <p style={{ marginTop: 0, color: theme.textMid }}>
        PadelMakker ligger ikke i App Store eller Google Play. Du lægger siden på din hjemmeskærm og åbner den som en
        almindelig app. På iPhone er det også dét, der skal til, for at vi kan sende dig notifikationer på telefonen.
      </p>

      <h2 style={{ fontSize: '17px', fontWeight: 700, color: theme.text, margin: '28px 0 12px' }}>iPhone og iPad (Safari)</h2>
      <ol style={{ margin: 0, paddingLeft: '1.25rem', color: theme.textMid, lineHeight: 1.65 }}>
        <li style={{ marginBottom: '8px' }}>Åbn <strong style={{ color: theme.text }}>padelmakker.dk</strong> i Safari.</li>
        <li style={{ marginBottom: '8px' }}>Tryk på <strong style={{ color: theme.text }}>knappen Del</strong> (firkant med pil op). Kan du ikke se den, så tryk først på de tre prikker (•••).</li>
        <li style={{ marginBottom: '8px' }}>Rul ned og vælg <strong style={{ color: theme.text }}>“Føj til hjemmeskærm”</strong> (på engelsk “Add to Home Screen”).</li>
        <li style={{ marginBottom: '8px' }}>Bekræft navnet (fx “PadelMakker”) og tryk <strong style={{ color: theme.text }}>Tilføj</strong>.</li>
      </ol>
      <p style={{ fontSize: '14px', color: theme.textLight, marginTop: '12px' }}>
        Nu ligger ikonet på hjemmeskærmen. Første gang du åbner det, skal du logge ind.
      </p>

      <h2 style={{ fontSize: '17px', fontWeight: 700, color: theme.text, margin: '28px 0 12px' }}>Android (Chrome)</h2>
      <ol style={{ margin: 0, paddingLeft: '1.25rem', color: theme.textMid, lineHeight: 1.65 }}>
        <li style={{ marginBottom: '8px' }}>Åbn <strong style={{ color: theme.text }}>padelmakker.dk</strong> i Chrome.</li>
        <li style={{ marginBottom: '8px' }}>
          Tryk på <strong style={{ color: theme.text }}>⋮</strong> (menu) og vælg{' '}
          <strong style={{ color: theme.text }}>“Føj til startskærm”</strong>,{' '}
          <strong style={{ color: theme.text }}>“Installer app”</strong>. Teksten kan være lidt anderledes på din telefon.
        </li>
        <li style={{ marginBottom: '8px' }}>Bekræft installationen.</li>
      </ol>

      <h2 style={{ fontSize: '17px', fontWeight: 700, color: theme.text, margin: '28px 0 12px' }}>Computer (Chrome, Edge)</h2>
      <p style={{ color: theme.textMid }}>
        Tryk på det lille <strong style={{ color: theme.text }}>installér-ikon</strong> i adresselinjen, eller vælg “Installer
        PadelMakker” i menuen. Så åbner siden i sit eget vindue.
      </p>

      <h2 style={{ fontSize: '17px', fontWeight: 700, color: theme.text, margin: '28px 0 12px' }}>Opdateringer</h2>
      <p style={{ marginBottom: 0, color: theme.textMid }}>
        Appen opdaterer sig selv, næste gang du åbner den. Du skal ikke hente noget.
      </p>
    </LegalPageLayout>
  );
}
