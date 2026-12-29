# Login-mails i Supabase

Tre mails sendes af Supabase selv, og deres udseende ligger derfor inde i Supabase:

| Mail i Supabase | Subject | Fil |
| --- | --- | --- |
| Reset password | Vælg en ny adgangskode | [ny-adgangskode.html](login-mails/ny-adgangskode.html) |
| Change email address | Bekræft din e-mail | [skift-email.html](login-mails/skift-email.html) |
| Confirm sign up | Bekræft din e-mail | [bekraeft-email.html](login-mails/bekraeft-email.html) |

## Sådan ændres de

1. Ret teksten i `scripts/build-login-mails.mjs`, og kør `npm run mails:login`. Så har de samme
   ramme som appens andre mails. Emnet står i `scripts/push-login-mails.mjs`.
2. Når ændringen er merget til `main`, lægger `.github/workflows/deploy-login-mails.yml` dem ind i
   Supabase, læser dem igen og sætter de gamle tilbage, hvis noget ikke blev gemt rigtigt. Kun emne
   og tekst i de tre mails bliver rørt.

De gamle mails ligger 90 dage som filen `login-mails-foer` på kørslen under **Actions** på GitHub.

`{{ .ConfirmationURL }}` og `{{ .NewEmail }}` skal blive stående. Supabase skriver selv linket og
adressen ind.

## Med hånden

Supabase → **Authentication** → **Emails** → **Templates**: vælg mailen, skriv emnet i **Subject**,
erstat alt i **Body** (fanen **Source**) med filen, og tryk **Save**.
