# Login-mails i Supabase

Tre mails sendes af Supabase selv, og deres udseende ligger derfor inde i Supabase og ikke i
koden. Sådan skifter man dem:

1. Åbn Supabase → **Authentication** → **Emails** → **Templates**
2. Vælg mailen i venstre kolonne nedenfor
3. Skriv emnet i **Subject**, og erstat alt i **Body** (kildekoden) med filen
4. Tryk **Save changes**

| Mail i Supabase | Subject | Fil |
| --- | --- | --- |
| Confirm sign up | Bekræft din e-mail | [bekraeft-email.html](login-mails/bekraeft-email.html) |
| Change email address | Bekræft din e-mail | [skift-email.html](login-mails/skift-email.html) |
| Reset password | Vælg en ny adgangskode | [ny-adgangskode.html](login-mails/ny-adgangskode.html) |

`{{ .ConfirmationURL }}` og `{{ .NewEmail }}` skal blive stående. Supabase skriver selv linket og
adressen ind.

Filerne laves af `scripts/build-login-mails.mjs`, så de har samme ramme som appens andre mails:
`npm run mails:login`.
