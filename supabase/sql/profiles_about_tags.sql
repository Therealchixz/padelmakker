-- Korte svar om en selv som spiller (ejeren 27. dec. 2026: profilerne var tomme).
--
-- Kun korte navne gemmes (fx kort_varsel). Teksten staar i appen (src/lib/aboutTags.js), saa et
-- svar kan omdoebes eller fjernes uden en ny databaseaendring. Appen viser kun navne, den kender.
--
-- NULL betyder "ikke svaret". Kolonnen maa ikke vaere NOT NULL: admin_restore_deleted_profile
-- laegger gamle profiler tilbage fra et billede, der ikke har kolonnen.

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS about_tags text[];

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'profiles_about_tags_short' AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_about_tags_short
      CHECK (about_tags IS NULL OR (cardinality(about_tags) <= 12 AND length(array_to_string(about_tags, ',')) <= 300));
  END IF;
END $$;

COMMENT ON COLUMN public.profiles.about_tags IS 'Korte svar om en selv som spiller. Navnene staar i src/lib/aboutTags.js.';

-- profiles har kolonne-vise laeserettigheder (email er skjult); nye kolonner skal derfor gives
-- eksplicit. Opdatering er allerede tilladt paa tabellen, og RLS sikrer, at man kun kan rette sin
-- egen profil.
GRANT SELECT (about_tags) ON public.profiles TO authenticated;
