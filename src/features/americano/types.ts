/** 4–16 spillere. 5–8 er de klassiske værdier; 4 og 9–16 kræver den nye round-robin generator. */
export type AmericanoPlayerSlots = 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16
export type AmericanoPoints = 16 | 24 | 32
/** cancelled: lukket uden resultat. Den tæller ikke med og vises ikke i appen. */
export type AmericanoStatus = 'registration' | 'playing' | 'completed' | 'cancelled'

/** 1 = normal længde; 2 = dobbelt. Fra før 24. dec. 2026, hvor man ikke kunne vælge antallet af runder. */
export type AmericanoOpponentPasses = 1 | 2

export type AmericanoTournamentFormat = 'americano' | 'mexicano'

export type AmericanoTournament = {
  id: string
  creator_id: string
  name: string
  tournament_date: string
  time_slot: string
  court_id: string | null
  /** Navnet, når banen ikke er i courts (fx skrevet selv). */
  court_name?: string | null
  player_slots: AmericanoPlayerSlots
  courts_per_round?: number | null
  points_per_match: AmericanoPoints
  opponent_passes?: AmericanoOpponentPasses | null
  /** Det valgte antal runder. Tom på turneringer fra før 24. dec. 2026 (se plannedRounds). */
  rounds?: number | null
  format?: AmericanoTournamentFormat | null
  description: string | null
  status: AmericanoStatus
  created_at: string
  updated_at: string
  completed_at?: string | null
  level_min?: number | null
  level_max?: number | null
  duration_minutes?: number | null
  price_per_person?: number | null
  payment_method?: string | null
  enforce_level_interval?: boolean | null
  is_public?: boolean | null
  has_waitlist?: boolean | null
  /** Tiden løb ud, før alle runder var spillet. */
  ended_early?: boolean | null
}

export type AmericanoParticipant = {
  id: string
  tournament_id: string
  /** null, når spilleren har slettet sin konto (så er display_name "Slettet spiller"). */
  user_id: string | null
  display_name: string
  joined_at: string
  /** En ven uden appen: kun et navn, ingen user_id. */
  is_guest?: boolean | null
  /** false: opretteren har sat spilleren på, og han eller hun har ikke svaret endnu. */
  accepted?: boolean | null
  /** Måtte stoppe undervejs og er ikke med i de næste runder. */
  stopped?: boolean | null
}

export type AmericanoMatchRow = {
  id: string
  tournament_id: string
  round_number: number
  court_index: number
  team_a_p1: string
  team_a_p2: string
  team_b_p1: string
  team_b_p2: string
  team_a_score: number | null
  team_b_score: number | null
  /** Sand, når resultatet er gemt. */
  results_locked?: boolean | null
}

/** Til insert før generering (uden scores) */
export type AmericanoMatchInsert = {
  tournament_id: string
  round_number: number
  court_index: number
  team_a_p1: string
  team_a_p2: string
  team_b_p1: string
  team_b_p2: string
}
