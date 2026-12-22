-- match_players fik to veje til profiles (user_id og added_by). Saa kan API'et
-- ikke selv vaelge, naar appen skriver match_players(..., profiles(...)), og
-- admin-sidens kampliste fejler ("more than one relationship was found").
-- added_by peger derfor paa auth.users (samme id), som API'et ikke kan se.
ALTER TABLE public.match_players DROP CONSTRAINT IF EXISTS match_players_added_by_fkey;
ALTER TABLE public.match_players
  ADD CONSTRAINT match_players_added_by_fkey
  FOREIGN KEY (added_by) REFERENCES auth.users(id) ON DELETE SET NULL;

NOTIFY pgrst, 'reload schema';
