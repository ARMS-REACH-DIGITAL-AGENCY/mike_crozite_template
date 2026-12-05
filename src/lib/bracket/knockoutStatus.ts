/** Pure projection of official completed bracket games. Never changes scores or schedules. */
export type FinalBracketGame = { round: number; week: number; home: number; away: number; winner: number };
export type Knockout = { round: number; week: number };
export function bracketStatus(games: FinalBracketGame[], throughWeek = Infinity) {
  const knockouts = new Map<number, Knockout>();
  const champions = new Set<number>(), seen = new Set<string>(), losses = new Map<string, number>();
  for (const g of [...games].sort((a,b)=>a.week-b.week)) {
    if (!Number.isInteger(g.round) || g.round < 1 || g.round > 10 || !Number.isInteger(g.week) || g.week < 1 || g.week > throughWeek || !g.home || !g.away || g.home === g.away || (g.winner !== g.home && g.winner !== g.away)) continue;
    const game = [g.round,g.week,Math.min(g.home,g.away),Math.max(g.home,g.away)].join('/');
    if (seen.has(game)) continue;
    seen.add(game);
    const loser = g.winner === g.home ? g.away : g.home;
    const key = g.round+'/'+loser;
    const n = (losses.get(key)||0)+1;
    losses.set(key,n);
    if(n===2 && !knockouts.has(loser)) {
      knockouts.set(loser,{round:g.round,week:g.week});
      if(g.round===10) champions.add(g.winner);
    }
  }
  return { knockouts, champions, alive:(hsid:number)=>!knockouts.has(hsid)&&!champions.has(hsid) };
}
// Same four-team shape as the existing bracket scoreboard; no network or filesystem asset.
export const FOUR_TEAM_BRACKET_PATH = 'M1 2H8V8H1M1 12H8V18H1M8 5H15V15H8M15 10H23';
