# AGENTS.md

## Cursor Cloud specific instructions

### Project overview

PadelMakker is a Danish padel sports PWA (React + Vite + Tailwind CSS) that uses Supabase as its backend (auth, database, API). It is deployed on Vercel.

### Running the dev server

```bash
npm run dev
```

The dev server starts on `http://localhost:5173/` by default. Use `--host 0.0.0.0` to expose on all interfaces.

### Building

```bash
npm run build
```

### Linting & type-checking

- **ESLint** (flat config: `eslint.config.js`): `npm run lint` — includes `eslint-plugin-react` and `eslint-plugin-react-hooks`. JavaScript and TypeScript under the repo are linted; `dist/` and `node_modules/` are ignored.

  **Advarsler er en spærre, ikke en anbefaling.** `npm run lint` kører med
  `--max-warnings 4` og fejler ved den femte. Tallet er ikke vilkårligt: det er
  præcis de fire advarsler der står tilbage med vilje i `KampeTab.jsx`
  (requestJoin, cancelJoinRequest, startMatch og buildMatchPrimaryAction —
  begrundelsen står ved hook'en). **Hæv aldrig tallet for at få CI grøn.**
  Enten hører din nye advarsel til en reel fejl, eller også fortjener den en
  forklaring i koden og en `eslint-disable-next-line` med begrundelse.

  Grunden til spærren: `eslint .` afslutter med kode 0 uanset hvor mange
  advarsler der er. Repoet nåede 37 — heriblandt fem reelle fejl, der havde
  været live i over en måned — mens CI var grøn hver eneste gang. Værktøjet
  fandt dem; ingen hørte efter. Tallet skal ned mod 0 når `KampeTab` deles op.
- **TypeScript**: `tsconfig.json` has `checkJs: false` and `noEmit: true`; use `npm run typecheck` (`tsc --noEmit`) for `.ts`/`.tsx` only.

Prettier is not configured.

### Testing

- **Unit tests:** `npm run test:unit`
- **Notification/RPC drift audit:** `npm run audit:notifications` (fails on high-severity static findings, e.g. legacy SQL overloads in `supabase/sql/`)
- **E2E (Playwright):** `npm run test:e2e` — public flows always; logged-in dashboard tests when `VITE_SUPABASE_*` + `PLAYWRIGHT_TEST_EMAIL`/`PASSWORD` are set (see `tests/e2e/README.md`)
- **Pre-release bundle:** `npm run test:release` (lint, typecheck, unit, audit, build, e2e)

CI runs lint, typecheck, unit, `audit:notifications`, and `build` on every PR. E2E runs in a separate workflow; add GitHub secrets for authenticated E2E.

No Jest/Vitest beyond Node’s built-in test runner.

### Phone SMS verification (Twilio)

New signups require a **verified phone number** (SMS OTP via Supabase Auth).

1. Enable **Phone** under **Authentication → Providers**.
2. Configure **Twilio** in Phone settings **or** deploy `supabase/functions/send-auth-sms` and wire the **Send SMS** auth hook (see `supabase/sql/phone_sms_twilio_setup.md`).
3. Edge function secrets: `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_MESSAGING_SERVICE_SID` (or `TWILIO_PHONE_NUMBER`), `SEND_SMS_HOOK_SECRET`.

Flow: `/opret` (fem spørgsmål, ejeren 25. dec. 2026) → `/opret/bekraeft-telefon` (SMS) → appen (eller den delte kamp, man kom fra). E-mailen bekræftes senere fra påmindelsen i appen (ejeren 4. nov. 2026). Mangler der noget, eller hører e-mailen til en anden profil: `/profil/fuldfoer`.

- Nummeret til en SMS-kode: `normalizeSignupPhone` (strengere end login). Svarene og det ventende nummer ligger i `src/lib/signupDraft.js`, kun i fanen, og adgangskoden gemmes aldrig. Går man tilbage fra koden uden at skifte nummer, sendes der ikke en ny SMS (højst én i minuttet): de nye svar lægges i det ventende nummer og gemmes, når koden er skrevet.
- Oprettelsens spørgsmål og hvad der skal være udfyldt: `src/lib/signupSteps.js`. Skærmene: `src/components/opret/ProfilTrin.jsx` (css `opret-profil.css`). Selve oprettelsen: `OnboardingPage.jsx`.
- Supabase siger ikke fejl, når nummeret er optaget: svaret har `identities: []`, og der sendes ingen SMS. Begynder man forfra med et ubekræftet nummer, beholder Supabase den gamle adgangskode og de gamle svar (`answersToSave` i `AuthContext`).
- Regionen udfyldes ud fra byen med `regionForPlace`. Den kan altid rettes.

### Google login (OAuth)

Enable **Google** in Supabase Dashboard → **Authentication** → **Providers**.

Under **Authentication** → **URL configuration**, add redirect URLs:

- `http://localhost:5173/login` and `http://localhost:5173/opret` (local dev)
- `https://<your-production-domain>/login` and `https://<your-production-domain>/opret`

The app uses `signInWithOAuth` with PKCE; no extra env vars beyond `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.

### Supabase SQL og deploy (obligatorisk for agents)

**Når du tilføjer eller ændrer produktions-SQL** (`supabase/sql/` eller RPC/schema):

1. **Kør det med det samme** via Supabase MCP `apply_migration` på project `hzmrsqrerkoftcppfklu` (ikke vent på brugeren).
2. **Slå den registrerede version op** — `apply_migration` sætter sit *eget* tidsstempel:
   `select version, name from supabase_migrations.schema_migrations order by version desc limit 1;`
3. **Tilføj migrationsfilen med præcis den version**: `supabase/migrations/<version>_<name>.sql`.
   Brug **ikke** `npm run db:migration:new` efter et MCP-kald — det sætter et nyt tidsstempel, og så matcher fil og database aldrig.
4. **Verificer** at intet er i drift begge veje:
   `select count(*) from supabase_migrations.schema_migrations;` skal matche `ls supabase/migrations/*.sql | wc -l`.
5. **Commit + push** begge (`supabase/sql/` + `supabase/migrations/`).
6. **Opdatér SQL-indekset**: `npm run db:sql-index` (CI fejler ellers).

> **Hvad kører egentlig i produktionen?** `supabase/sql/` er et arkiv, ikke en
> sandhed: 56 af 137 funktioner er defineret i flere filer dér, én i syv.
> `supabase/migrations/` er det `supabase db push` udfører, så den SIDSTE
> migration der definerer en funktion, er den der kører.
> [`supabase/sql/INDEX.md`](supabase/sql/INDEX.md) udpeger for hver funktion den
> gældende migration og den arkivfil der er identisk med den. Slå op dér frem for
> at læse filer i `supabase/sql/` på må og få.
>
> **Historikken er lagt sammen (20. sep. 2026).**
> `supabase/migrations/` rummer nu én fil:
> `00000000000000_baseline_schema.sql`, dumpet direkte fra produktionen. De 150
> gamle filer ligger i [`supabase/migrations_archive/`](supabase/migrations_archive/README.md)
> — bevaret til opslag, køres aldrig igen.
>
> **Hvorfor:** historikken kunne ikke afspilles. 23 af 42 tabeller blev lavet i
> hånden før april 2026, så en frisk database fejlede på migration nummer to.
> Og selv med skemaet på plads pegede historikken et andet sted hen end
> virkeligheden — `admin_adjust_elo` returnerer `integer` i produktion, men to
> migrations erklærer `void`. En gendannelse der *ser* vellykket ud men giver et
> forkert resultat er farligere end ingen.
>
> Med baseline som eneste opskrift bliver en frisk database identisk med
> produktionen **per konstruktion**. Regenerér den med workflowen
> `dump-schema-baseline.yml`; nye ændringer bliver almindelige migrations oven på.

> **Hvorfor det er vigtigt.** `supabase db push` afviser at køre, hvis databasen kender en version
> der ikke har en lokal fil — og en lokal fil uden en registreret version bliver *anvendt på
> produktion* ved næste push. Begge dele opstår, når SQL køres via MCP og filen bagefter navngives
> med et nyt tidsstempel. Det brækkede `apply-supabase-migrations.yml` fra 27. august til
> 19. september uden at nogen opdagede det, fordi workflowet fejler tavst i baggrunden.
> Ryddet op i 20260918234636-serien; se `scripts/check-migration-drift.mjs`.

**Rækkefølge når en migration fjerner adgang** (fx `REVOKE` på en kolonne): deploy frontend
**først**, så den ikke længere beder om feltet, og kør migrationen bagefter. Omvendt rækkefølge
får hver forespørgsel til at fejle med `permission denied for column`, mens den gamle app stadig
kører hos brugerne.

Ved merge til `main` kører GitHub Actions automatisk:

- `apply-supabase-migrations.yml` → `supabase db push` (nye migrations)
- `deploy-supabase-functions.yml` → edge functions
- Vercel → frontend (GitHub-integration; ingen ekstra step)

**Afslut PRs:** Efter grøn CI merges `auto-merge-cursor-prs.yml` PRs fra `cursor/*` til `main`. Sæt PR til **ready for review** (ikke draft). Eller tilføj label `auto-merge` på andre branches.

Krav i GitHub repo: secret `SUPABASE_ACCESS_TOKEN` (samme som edge-function deploy).

### Supabase dependency

The app requires two environment variables for full functionality:
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

Without these, the app loads the UI with placeholder Supabase credentials and data operations will fail. The UI itself renders fully without a Supabase connection.

### Navigation: "tilbage" (dec. 2026)

Telefonens tilbage, et træk mod højre, browserens pil og sidens egen pil skal føre samme sted hen. Alt går gennem `src/lib/backStack.js`:

- Tilbage-pil på en underside: brug `BackButton` (den giver også træk med fingeren). `fallback` er siden, man lander på, når der ikke er en forrige. Åbn aldrig listen med `navigate(...)` fra en tilbage-pil; så bliver den et nyt skridt frem.
- Vinduer og ark: `AppModal` og `BottomSheet` kender tilbage. Et hjemmelavet vindue skal kalde `useCloseOnBack(open, onClose)`. Skal man svare, før vinduet må lukkes: `closeOnBack={false}`.
- Et ark fra bunden er `BottomSheet` (eller `ChoiceSheet` til ét svar fra en liste). Det glider op og kan trækkes ned (`src/lib/useSheet.js`, reglerne i `sheetDrag.js`). Skal et ark have sin egen ramme, så kald `useSheet(open, onClose)`, sæt `sheetRef` og `backdropRef` på, og mærk toppen med `data-sheet-top`. Er noget ikke gemt: `asks`. Mens der gemmes: `onClose={undefined}`.
- En side med ens egne svar (Rediger profil, "Besked om nye makkere/kampe") bygges af delene i `src/components/AnswerList.jsx` og `styles/svar-liste.css`. Ligger svarene samlet i ét felt i databasen, så gem dem med `useSavedChoices`, så to hurtige valg ikke skriver hinanden over. Et svar åbner altid et ark dér, hvor man står; skift aldrig side for at åbne et ark på den næste side (det blinker). Skal siden skiftes først, som ved "Tilmeld mig" på Hjem, venter vinduet på `afterSlide()`. "Hvornår kan du spille?" er `WhenSheet`
- Filteret til en liste er `FilterSheet`: giv den rækker (`src/lib/filterRows.js`), hvor svarets type siger, om det er ét valg, flere valg eller en kontakt. Et nyt filter på Kampe eller Makkere er en ny række, ikke nye felter på siden. Et ark må gerne åbne et `ChoiceSheet` oven på sig selv: begge ligger i samme lag, og det sidst åbnede er øverst, også for Escape og telefonens tilbage.
- En spiller flyttes på 2v2 kun gennem `moveToSeat` i `KampeTab.jsx`: den nye plads (`movePlayerToSeat`) vises med det samme, og det, der hentes imens, vises ikke. Databasen vælger selv side efter profilen, når holdet skiftes (`match_players_fill_court_side`), så siden sendes altid med bagefter.
- Regionen i `makker_search_prefs`/`match_search_prefs` er dér, man vil have besked fra. Den må aldrig skrives i `profiles.area` (undtagen når profilen ingen region har). Skifter man region i profilen, så brug `buildRegionPatch`
- En fast (sticky) toplinje skal have en højde i hele pixels, også når titlen fylder to linjer. Ellers tegner iPhone en sort streg under den
- Et vindue ser ens ud overalt: `AppModal` med `title`, og indholdet i `.pm-vindue` med `.pm-knap` (`src/styles/vindue.css`). Ja/nej er `ConfirmDialog`, anmeld/indberet er `ReasonDialog`, resultater er `ResultatTavle`. Sider omkring log ind bruger `AuthShell`, delte links bruger `DeltSide`.
- Kampbilleder ligger i et lukket lager. Brug kun `src/lib/matchPhotos.js` (links i en time, billedet tegnes altid om før upload); aldrig `getPublicUrl` på `match-photos`. Slet filen før rækken, ellers kan den ikke nås.
- Spillerprofilen (`PlayerProfileModal`) tegner kun; reglerne for, hvad der står, ligger i `src/lib/playerProfileView.js` (og `venuesNearBoth.js`). De korte svar står i `src/lib/aboutTags.js` og gemmes som navne i `profiles.about_tags`: et svar må omdøbes eller fjernes uden en databaseændring. En besked skrives klar i chatten med `prepareChatMessage` (`playerChat.js`).
- Profilbilleder går altid gennem `AvatarPicker`, som åbner `AvatarCropper` ("Tilpas billedet"). Regnestykkerne står i `src/lib/avatarCrop.js`, og den gemte fil er et kvadrat på 512 px.
- Admin bruger de samme vinduer og knapper. Det, admin har for sig selv, ligger i `src/styles/admin.css` (siden) og `src/styles/admin-vinduer.css` (vinduerne), så almindelige spillere ikke henter det. Læg ikke `.pm-admin-` i `responsive.css`.
- Formular i flere trin: `useStepsOnBack(step, goTo)`. Opret-formularerne (2v2, Americano/Mexicano, Liga, profil) deler `useOpretTrin` og `<OpretTrin>` i `src/components/opret/`; felterne ligger i `OpretDele.jsx` samme sted. Formular, der kan gå tabt: `useLeaveGuard`. Lyt aldrig i `onInputCapture`; så forsvinder det første bogstav.
- Ny udgave: en åben app starter selv forfra, når man vender tilbage efter mindst 30 sekunder (`src/lib/autoUpdate.js`), men kun når `backStack().isClear()`, intet er skrevet, og ingen `[role="dialog"]` er åben. Noget nyt, der kan gå tabt, skal derfor være et lag i `backStack.js` eller en `dialog`. Ellers starter appen kun selv forfra, når en kodefil mangler (`staleChunkReload.js`).
- Skærme på samme adresse (opret-formularen, "Kampe i gang") er deres eget skridt via `location.state.skaerm`.
- Alle kort er `PmMap` (`src/components/PmMap.jsx`): MapLibre med gratis kort fra OpenFreeMap. Farverne lyst/mørkt står i `src/lib/mapStyle.js`, reglerne for spillernes mærker i `mapPins.js`, og kortmotoren hentes kun gennem `mapLibrary.js`. Sæt mærker på med `addPin`, og fortæl med `setPinSpaces`, hvor de står, så byernes navne viger. Giv altid `onFail` (nogle telefoner kan ikke tegne kortet). Kortserveren skal stå i `connect-src` i `vercel.json`.
- Vandrette træk, der betyder noget andet (grafer): `data-no-swipe-back`. Et kort, man kan trække i, er undtaget af sig selv.
- Undersider glider ind fra højre og ud igen på telefonen (`src/lib/pageSlide.js`, `src/components/AppRouter.jsx`, `src/styles/sideskift.css`). Fanerne skifter med det samme. En ny underside glider af sig selv, når `parentPath` i `backStack.js` kender den. Har en side sin egen bevægelse (samtaler), må adressen ikke skifte imens, ellers ses den to gange.

### Notifikationer (dec. 2026)

- En række i `notifications` eller `messages` er nok. Databasen lægger den selv i køen `push_outbox`, og `dispatch-push` sender den til telefonen. **Appen og de andre funktioner sender aldrig selv.** `send-push` er pensioneret og svarer kun gamle, åbne apps.
- Reglerne for telefonen (ringer eller stille, nattetid, hvor længe den gælder, hvilken side den åbner) står ét sted: `supabase/functions/dispatch-push/pushRules.js`. En ny type skal stå dér, i `resolveNotificationClickTarget` (klokken skal føre samme sted hen) og i `src/lib/notificationLook.js` (ikonet). `tests/unit/pushRules.test.mjs` fejler, hvis en af dem mangler.
- Kom en besked ikke frem, så se `push_outbox`: `state` (waiting, sending, sent, skipped, failed) og `reason` (fx `quiet_hours`, `user_prefs`, `no_device`). Rækkerne ryddes op af sig selv.
- Listen er `NotificationList` både i klokken og på siden. Kun det, der venter på et svar, har en knap. Indstillingerne er en side med ens egne svar på `/dashboard/notifikationer/indstillinger`.
- Mail sendes kun om det vigtigste: `get_due_match_emails` vælger (kun ulæst, kl. 8–22, aldrig tekst, som andre har skrevet), og `send-match-emails/content.ts` skriver den. Det er: egen kamp aflyst eller ændret, dagen før, kampforslag og "vil gerne være med", der venter på svar, invitation til en kamp og en ny spillers første besked. En ny mail skal også stå på oprettelsen (`ProfilTrin`), i FAQ, i privatlivspolitikken og på `/afmeld`.
- Links i mails går altid til padelmakker.dk, også "Afmeld" (`/afmeld?t=…`). Et fremmed domæne ligner spam. Kun `List-Unsubscribe`-feltet bruger funktionen direkte.
- Kommer man fra "I er 4" (`?forslag=`), venter "Bekræft resultat" til bagefter, så man ikke godkender det forkerte.
- En telefon hører til den, der er logget ind (`src/lib/pushDevice.js`). Slå aldrig notifikationer til af sig selv ved start; `syncPushSubscription` holder kun styr på en telefon, der allerede er slået til.

### Key directories

- `src/padelmakker-platform.jsx` — App shell: auth loading, toast, routes
- `src/pages/` — Forside (`LandingPage`), login, onboarding, reset password
- `src/dashboard/` — Dashboard layout + faner (`HomeTab`, `KampeTab`, `ProfilTab`, …) og delte modaler
- `src/lib/` — Supabase, tema, ELO-hjælpere, notifikations-RPC, m.m.
- `src/components/EloGraph.jsx` — ELO-graf på profil
- `src/lib/supabase.js` — Supabase client setup
- `src/lib/AuthContext.jsx` — Authentication context provider
- `src/api/base44Client.js` — CRUD entity helpers for Supabase tables
- `src/components/PadelMatchResultInput.tsx` — Match result input component (TypeScript)
