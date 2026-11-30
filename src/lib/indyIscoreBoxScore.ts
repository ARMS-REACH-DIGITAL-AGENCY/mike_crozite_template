// Every player's line from one iScore box score (Pete, Nov 30 2026).
//
// iScore's public box score (api.microservices.iscoresports.com/api/public/games/<game>/boxScore/gzip)
// keeps each player's game stats under gameStatState.players, an object keyed by the player's
// iScore ID: { playerId, teamId, teamSide: 'HOME' | 'AWAY', stats: { batting, pitching, ... } },
// each with an "overall" block (batting: PA, AB, H, 2B, 3B, HR, R, RBI, BB, SO, SB...; pitching:
// OUTS_PITCHED, H, R, ER, BB, SO, HR, W, L, SV...). The old reader looked for a list of rows and
// found none, so no INDY player line was ever saved. Pure: no database, no network.
// See docs/indy-iscore-game-lines.md.
export type IscorePlayerLine = {
  sourcePlayerId: string;
  sourceTeamId: string | null;
  teamSide: 'HOME' | 'AWAY' | null;
  statType: 'batting' | 'pitching';
  /** The player's game totals ("overall"), exactly as iScore reports them. */
  stats: Record<string, number>;
};

type AnyRecord = Record<string, unknown>;
const isRecord = (v: unknown): v is AnyRecord => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

/** The game's identity and state as the box score gives it (iScore's own values, not interpreted). */
export function iscoreBoxScoreGame(payload: unknown): { gameId: string | null; gameStatusId: number | null; scheduledDate: string | null; leagueName: string | null } {
  const info = isRecord(payload) && isRecord(payload.gameInformation) ? payload.gameInformation : {};
  const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
  return {
    gameId: str(info.gameGuid),
    gameStatusId: typeof info.gameStatusId === 'number' ? info.gameStatusId : null,
    scheduledDate: str(info.scheduledDate),
    leagueName: str(info.leagueName),
  };
}

/** One line per player per kind (batting, pitching) that the box score has for him. */
export function iscoreBoxScoreLines(payload: unknown): IscorePlayerLine[] {
  const state = isRecord(payload) && isRecord(payload.gameStatState) ? payload.gameStatState : null;
  const players = state && isRecord(state.players) ? state.players : null;
  if (!players) return [];
  const lines: IscorePlayerLine[] = [];
  for (const [key, raw] of Object.entries(players)) {
    if (!isRecord(raw) || !isRecord(raw.stats)) continue;
    const sourcePlayerId = typeof raw.playerId === 'string' && raw.playerId ? raw.playerId : key;
    const side = raw.teamSide === 'HOME' || raw.teamSide === 'AWAY' ? raw.teamSide : null;
    for (const statType of ['batting', 'pitching'] as const) {
      const block = raw.stats[statType];
      const overall = isRecord(block) && isRecord(block.overall) ? block.overall : null;
      if (!overall) continue;
      const stats: Record<string, number> = {};
      for (const [stat, value] of Object.entries(overall)) if (typeof value === 'number' && Number.isFinite(value)) stats[stat] = value;
      lines.push({ sourcePlayerId, sourceTeamId: typeof raw.teamId === 'string' ? raw.teamId : null, teamSide: side, statType, stats });
    }
  }
  return lines;
}
