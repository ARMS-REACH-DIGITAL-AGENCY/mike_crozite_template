-- Index for read-only canonical player-profile lookup; no data changes.
CREATE INDEX IF NOT EXISTS indy_iscore_player_game_stats_source_player_idx
  ON public.indy_iscore_player_game_stats_raw (source_player_id, source_system);
