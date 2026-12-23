-- =============================================================================
-- Billeder fra kampe: kun for dem, der var med (ejeren 23. dec. 2026).
-- Lageret "match-photos" var offentligt, så enhver med linket kunne se et billede.
-- Nu er det lukket: appen henter et link, der kun virker en time, og kun til
-- kampens spillere, opretteren og admin. Tabellen var tom, da det blev lavet om.
-- =============================================================================

-- Adressen gemmes ikke længere; den laves, når billedet vises.
ALTER TABLE public.match_photos ALTER COLUMN url DROP NOT NULL;

-- Ét billede i lageret hører til præcis én kamp.
CREATE UNIQUE INDEX IF NOT EXISTS match_photos_storage_path_key
  ON public.match_photos (storage_path);

-- Man skal have spillet kampen, og filen skal ligge i ens egen mappe. Ellers kunne
-- man skrive stien til en andens billede og på den måde få lov at se det.
ALTER POLICY "match_photos_insert_own" ON public.match_photos
  TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND split_part(storage_path, '/', 1) = (SELECT auth.uid())::text
    AND EXISTS (
      SELECT 1 FROM public.match_players mp
      WHERE mp.match_id = match_photos.match_id
        AND mp.user_id = (SELECT auth.uid())
    )
  );

-- Ens egne billeder, og admin kan fjerne et billede, der ikke hører til i appen.
ALTER POLICY "match_photos_delete_own" ON public.match_photos
  TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT public.is_admin()));

-- Lageret. Beskyttet, så migrationen ikke fejler, hvis lageret mangler
-- (fx en tom testdatabase) eller rettighederne ikke rækker.
DO $$
DECLARE
  v_upload constant text := $p$bucket_id = 'match-photos' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text$p$;
  v_delete constant text := $p$bucket_id = 'match-photos' AND ((storage.foldername(name))[1] = (SELECT auth.uid())::text OR (SELECT public.is_admin()))$p$;
  v_read constant text := $p$bucket_id = 'match-photos' AND EXISTS (SELECT 1 FROM public.match_photos p WHERE p.storage_path = objects.name)$p$;
BEGIN
  IF to_regclass('storage.objects') IS NULL OR to_regclass('storage.buckets') IS NULL THEN
    RETURN;
  END IF;
  BEGIN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES ('match-photos', 'match-photos', false, 6291456, ARRAY['image/jpeg', 'image/png', 'image/webp'])
    ON CONFLICT (id) DO UPDATE
      SET public = false,
          file_size_limit = EXCLUDED.file_size_limit,
          allowed_mime_types = EXCLUDED.allowed_mime_types;

    -- Læg op: kun i sin egen mappe.
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'match_photos_upload_own') THEN
      EXECUTE format('CREATE POLICY "match_photos_upload_own" ON storage.objects FOR INSERT TO authenticated WITH CHECK (%s)', v_upload);
    END IF;

    -- Se: kun når man også må se rækken i match_photos (spiller, opretter eller admin).
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'match_photos_read_participants') THEN
      EXECUTE format('CREATE POLICY "match_photos_read_participants" ON storage.objects FOR SELECT TO authenticated USING (%s)', v_read);
    END IF;

    -- Slet: egne filer, eller admin.
    IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'match_photos_delete_storage_own') THEN
      EXECUTE format('ALTER POLICY "match_photos_delete_storage_own" ON storage.objects TO authenticated USING (%s)', v_delete);
    ELSE
      EXECUTE format('CREATE POLICY "match_photos_delete_storage_own" ON storage.objects FOR DELETE TO authenticated USING (%s)', v_delete);
    END IF;
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'Lagerets regler blev ikke ændret: %', SQLERRM;
  END;
END $$;
