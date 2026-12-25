# Aftaler med ejeren

- **Forklar alt i hverdagssprog.** Ejeren har ingen kodningsviden. Undgå fagudtryk, eller forklar dem kort. Fortæl hvad der virker, hvad der ikke virker, og præcis hvad ejeren selv skal gøre (trin for trin), hvis noget.
- **Merge selv.** Når du har lavet en ændring: opret PR, vent til alle checks er grønne og der ingen merge-konflikter er, sæt PR til "ready for review" og merge den (squash) uden at spørge først. Er noget rødt, så ret det først. Kan det ikke rettes, så forklar ejeren hvorfor.

# Design-skills (ejeren 4. nov. 2026)

Brug design-skillsene i `.claude/skills/`, når du designer eller ændrer hjemmesiden og appen:

- **impeccable**: samlede vurderinger (`critique`), tekniske tjek (`audit`) og pudsning af eksisterende sider og app-skærme.
- **design-taste-frontend** (taste-skill): kunstnerisk retning for offentlige sider (forside, events, om, FAQ) og nye skærme. PadelMakker har allerede et brand, så kør altid `draw.mjs` med `--keep palette,type`.
- **Emil Kowalskis skills**: `animate`, `review-animations`, `improve-animations`, `find-animation-opportunities`, `remove-animations`, `choreograph` og `animation-performance` til bevægelse. `mobile-native` gør, at appen føles som en app på telefonen. `break-ui` tester sider med ekstreme data. `emil-design-eng` og `apple-design` dækker detaljer og finish.

Ejerens valg går altid forud for en skills egen husstil. Ejeren valgte 15. nov. 2026 designet "H" fra Claude Design-lærredet "PadelMakker – tre retninger" (bygges i etaper). Det afløser papir/ler-designet fra 4. nov. 2026:

- farver: lys blågrå bund (`--pm-bg`), hvide kort (`--pm-surface`), mørk navy (`--pm-ink`, `--pm-text`), blå til knapper og links (`--pm-accent-solid`, `--pm-accent`) og lime (`--pm-lime`, altid med mørk tekst `--pm-on-lime`) til "spil nu / det er dit". De gamle navne `--pm-clay`, `--pm-paper` og `--pm-ball` findes stadig, men peger nu på blå, lys bund og lime
- former (ejeren 17. nov. 2026): knapper, valg-knapper, faner og mærker er helt runde (`--pm-radius-pill`), kort og ark 22px (`--pm-radius-lg`), felter og små bokse inde i kort 14px (`--pm-radius-sm`), ikonknapper er cirkler. Lime kun til skærmens hovedhandling
- valg (ejeren 24. dec. 2026): den grå, runde kasse med valg (`PillTabs`) må kun stå på én linje. Kan svarene fylde flere linjer, så brug runde knapper for sig (`ChipGroup`). Region vælges på én linje med en liste (`AnswerRow` og `ChoiceSheet`)
- Rediger profil (ejeren 24. dec. 2026, forslag "A"): en liste med ens egne svar i fire grupper. Et tryk på en linje viser valgene (`ChoiceSheet`, `ChipGroup` eller et vindue, når man skriver), og svaret gemmes med det samme. Ingen side med alle valg fremme på én gang
- "Besked om nye makkere" og "Besked om nye kampe" (ejeren 24. dec. 2026: "der er også mange valg på skærmen"): samme liste med ens egne svar som Rediger profil, og øverst "Giv mig besked" til og fra
- notifikationer (ejeren 25. dec. 2026: "tjek også notifikations-designet"): ét hvidt kort pr. dag, et rundt ikon pr. linje, teksten må fylde to linjer, og kun det, der venter på et svar, har en knap. Tandhjulet åbner indstillingerne, som er samme liste med ens egne svar som Rediger profil
- filter (ejeren 25. dec. 2026: "skal vi rydde lidt op her?"): det samme ark på Kampe og Makkere (`FilterSheet`). En linje for hvert valg med ens eget svar, "Nulstil" og "Vis 5 kampe" nederst, og ingen forklarende tekster. Det, man har valgt, står på siden og fjernes med ét tryk
- ark fra bunden (ejeren 24. dec. 2026): de skal føles som i en rigtig app. De glider op, følger fingeren, lukker, når man trækker dem ned, og glider ud igen. Det gælder alle ark, og "Luk" bliver stående. Er noget ikke gemt, spørger arket først
- skrift: Bricolage Grotesque (fed, almindelige store/små bogstaver) til overskrifter og store tal, Schibsted Grotesk til tekst. Ingen versaler-overskrifter og ingen `tabular-nums` (giver huller i "19:30")
- det gamle baggrundsfoto på forsiden (ikke en tegnet bane)
- padel-ikonet "B" (skrå, fyldt ketsjer) som standardbillede
- den fælles toplinje (`ScreenHeader`) på appens hovedsider, sammen med bundmenuen Hjem · Kampe · Spil · Makkere · Profil (ejeren 15. nov. 2026; "Kort" omdøbt til "Kampe" 17. nov. 2026), hvor Spil er en lime knap. "Kampe" viser kampene først, uden landkort (ejeren 22. dec. 2026): øverst "Find kamp | Mine kampe", så Alle · 2v2 · Americano/Mexicano · Liga, og derunder én liste delt op efter dag med det samme kort (`KampeCard`) overalt; "Profil" er den tidligere Mere-side og rummer alt derfra. Beskeder har en knap i toplinjen på alle hovedsider. Adresserne er uændrede (`/dashboard/kampe`, `/dashboard/mere`)
- opret kamp, turnering og liga (ejeren 23. dec. 2026, forslag "B"): ét spørgsmål ad gangen med mørk top, lime trin-streger og én lime knap, og til sidst "Sådan ser de andre den" med "Ret" ud for hvert valg. Tiden starter på den nærmeste halve time, man kan bladre frem i kalenderen, prisen skrives frit, og banerne ligner rigtige padelbaner. Kvitteringen bagefter (`OpretKvittering`) fortsætter trinnene: mørk top med lime flueben, kortet fra Kampe og "Send til makkere" som den lime knap
- opret profil (ejeren 25. dec. 2026): samme ramme som Opret kamp, fem spørgsmål ét ad gangen (navn, log ind, niveau, by og tider), og til sidst "Sådan ser de andre dig" med ens egne svar på linjer, man trykker på for at rette. Koden fra SMS'en har samme mørke top. Rammerne om det, der mangler, bliver først røde, når man har prøvet at gå videre
- Americano/Mexicano for alle ens makkere (ejeren 24. dec. 2026, forslag "A"): man vælger runder, så det passer til den tid, man har banen, og skriver selv navnene på under "Hvem er med?". Makkere uden appen er bare et navn ("Uden appen", lys cirkel med kant), og så tæller turneringen ikke i ELO. Spillere fra appen skal altid selv sige ja, og turneringen kan ikke starte, før alle har svaret
- ELO i 2v2 kræver fire brugere (ejeren 24. dec. 2026): er der bare én gæst på banen, tæller kampen ikke i ELO, og det får alle spillerne at vide. Ellers kunne man samle ELO ved at invitere svage gæster
- kort (ejeren 24. dec. 2026, forslag "A"): roligt og skarpt som i Apples kort, men i appens egne farver, lyst og mørkt. Spillerne er runde mærker med niveau, det bedste match er lime, og zoomer man ud, samles de til et tal. Bynavne må ikke være dækket. Det samme kort på Makkere, kampsiderne og Baner, og ingen forklarende tekst på kortet
- bunden på forsiden og de offentlige sider (ejeren 24. dec. 2026: den gamle så primitiv ud): mørk navy flade med runde hjørner foroven, logo, mail som knap, to grupper links ("Spil" og "Hjælp") og jura med CVR nederst. Log ind og oprettelse har kun én lille linje med hjælp og jura
- tekstsiderne (ejeren 24. dec. 2026: "skal de andre sider opdateres?"): FAQ, Hjælp, Om, ELO, Læg på telefonen, regler og jura står i hvide kort på den lyse bund (`TekstKort`, `LegalPageLayout`), ligesom Baner. Turneringer bruger kortet fra Kampe. Kommer man fra appen, har siden en tilbage-pil i stedet for "Gå til appen"
- ordet er "makker" (ejeren 24. dec. 2026): skriv "makker" og "makkere" i teksterne, aldrig "ven" og "venner". Det er det, appen handler om
- appen henter selv den nyeste udgave, når man vender tilbage til den (ejeren 24. dec. 2026, "uden det bliver for meget"): ingen besked og ingen knap, og aldrig midt i noget (`src/lib/autoUpdate.js`)
- profilbillede (ejeren 24. dec. 2026: appen skar selv noget af): når man har valgt et billede, viser "Tilpas billedet" den runde ramme, præcis som billedet bliver. Man flytter det med fingeren og zoomer, og "Vis hele billedet" tager det hele med
- velkommen (ejeren 23. dec. 2026, forslag "A"): ét spørgsmål, "Hvornår vil du spille din første kamp?". Er der en kamp, der passer, vises den. Ellers åbner "Opret kamp" med dagen valgt. Rundturen startes fra Profil
- ingen forklarende småtekster omkring listerne med ledige baner (ejeren 24. dec. 2026), fx "Hentet kl.", "Vi viser tiderne fra kl. 17 først" og "Alt er optaget hos". Knappen siger det selv: "Se alle 38"
- størrelser (ejeren 24. dec. 2026): appen må ikke føles skaleret op, og teksten må ikke være for lille. Tekst, man skal læse, er mindst 13px (linjehøjde 1.38), små mærker og tidspunkter 12px (1.34), og kun bundmenu og tal i små cirkler må være 11px. Skal noget være lettere at ramme, så gør trykfladen større (`pm-hit-44`), ikke knappen
- kun rigtige tal og navne på offentlige sider; eksempeldata mærkes "Eksempel"

Design H bygges skærm for skærm efter prototyperne på Claude Design-lærredet. Ejeren bad 17. nov. 2026 om, at design-ændringer lægges ind uden at spørge først: lav en PR, vent til alle checks er grønne, og merge den selv (samme regel som "Merge selv" øverst). Fortæl bagefter i hverdagssprog, hvad der er ændret, og hvad der ikke er set tegnet op.

Spørg ejeren, før du laver store om-designs eller skifter farver, skrift eller billeder.
