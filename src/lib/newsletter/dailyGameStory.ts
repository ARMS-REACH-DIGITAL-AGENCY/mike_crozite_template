/**
 * The Daily Digest's game story above the scoreboard (Pete, Nov 30 2026: "those stories are so
 * boring... they need to be a little bit more creative"). One settled inning (Monday-Sunday =
 * innings 1-7) told like a sportswriter: the teams with their seeds and hometowns, who did it in
 * real life (name, club, level, line), what it did to the score, and what's at stake in the
 * series. Facts only: every name, line, score and series count comes from the stored game; the
 * wording varies from day to day (picked by the game and the day, so a rerun writes the same).
 * The 8th (the week's totals), the 9th (the clubs' W-L) and extra innings keep the bracket's
 * own story (src/components/bracket/dayStory.ts), which this file never changes.
 */
import { tagPlayer, tagSchool, tagTeam } from './newsletterLinks';
// hsid / yatid / teamid: who each name is, so the newsletters can link it (src/lib/newsletter/newsletterLinks.ts).
export type StoryTeam = { name: string; seed?: number | null; place?: string | null; nickname?: string | null; hsid?: number | null };
export type StoryStar = {
  name: string; kind: 'bat' | 'pit'; value: number; club: string; level: string;
  /** The day's line in the stat line's words: "2-for-4, HR, 2 RBI" / "6.0 IP, 3 H, 1 ER, 8 K, W". */
  line: string; homers?: number; featured?: boolean; yatid?: string | null; hsid?: number | null; teamid?: string | null;
};
export type DailyStoryFacts = {
  key: string;
  /** 0-6 = Monday-Sunday (innings 1-7). */
  k: number;
  school: StoryTeam; opponent: StoryTeam; schoolHome: boolean;
  /** "Round 3" (the board's header carries the game number). */
  stage: string; bracket: boolean; gameNo?: number;
  /** Bracket series wins before this game. */
  series?: { mine: number; theirs: number };
  mineBefore: number; theirsBefore: number; mine: number; theirs: number;
  myStars: StoryStar[]; theirStars: StoryStar[];
  /** The game is over (it ends at 4 a.m. Monday): the 8th, the 9th and any extra inning, then the
   * final. mineBefore/theirsBefore are the runs through the 7th. Told in the fantasy game's own
   * terms only (Pete, Nov 30 2026: no "the 9th is the alumni's real clubs"); the scoring is
   * explained in its own box under the scoreboard. */
  final?: { round: number; late: { inning: number; mine: number; theirs: number }[]; won: boolean | null };
  /**
   * The school's spot in its region's runs race entering the week (regionBoard.standingOf), for a
   * non-bracket game (Pete, Dec 1 2026: those stories are about the runs race, not the series).
   */
  board?: RunsBoard;
};
export type RunsBoard = { region: number; place: number; runs: number; ahead?: { name: string; hsid: number; runs: number; place: number } };

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const ORD = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
const NUM = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
const runs = (n: number) => (n === 1 ? 'a run' : `${NUM[n] || n} runs`);
const RUNS = (n: number) => (n === 1 ? 'ONE' : (NUM[n] || String(n)).toUpperCase());
const last = (name: string) => name.trim().replace(/\s+(Jr\.?|Sr\.?|II|III|IV)$/i, '').split(/\s+/).pop() || name;
const hash = (t: string) => [...t].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const pick = <T,>(xs: T[], seed: string) => xs[hash(seed) % xs.length];
const named = (t: StoryTeam) => tagSchool(t.hsid, (t.seed ? `No. ${t.seed} ` : '') + t.name + (t.place ? ` (${t.place})` : ''));
const who = (s: StoryStar) => tagPlayer(s.yatid, s.hsid, s.name);
const club = (s: StoryStar) => `the ${tagTeam(s.teamid, s.club)}${s.level ? ` (${s.level})` : ''}`;

// Only a day worth bragging about leads a story: OPS+ 120 and up, FIP- 80 and down.
const good = (s: StoryStar) => (s.kind === 'bat' ? s.value >= 120 : s.value <= 80);
const size = (s: StoryStar) => (s.kind === 'bat' ? s.value - 100 : 100 - s.value) + (s.featured ? 1000 : 0) + (s.level === 'MLB' ? 500 : 0);
const best = (xs: StoryStar[]) => xs.filter(good).sort((a, b) => size(b) - size(a))[0];

function deed(s: StoryStar, seed: string): string {
  if (s.kind === 'pit') return pick([
    `${who(s)} carved up hitters for ${club(s)}: ${s.line}.`,
    `${who(s)} took the ball for ${club(s)} and dealt: ${s.line}.`,
    `On the mound for ${club(s)}, ${who(s)} was nails: ${s.line}.`,
  ], seed);
  if (s.homers) return pick([
    `${who(s)} went deep for ${club(s)}: ${s.line}.`,
    `${who(s)} left the yard for ${club(s)}: ${s.line}.`,
    `${who(s)} launched one for ${club(s)}: ${s.line}.`,
  ], seed);
  return pick([
    `${who(s)} swung a hot bat for ${club(s)}: ${s.line}.`,
    `${who(s)} was a tough out for ${club(s)}: ${s.line}.`,
    `${who(s)} did damage for ${club(s)}: ${s.line}.`,
  ], seed);
}

// What a half-inning's runs did to the game, from the scoring side's view.
function effect(before: number, oppBefore: number, after: number, opp: number) {
  if (after > opp) return before > oppBefore ? `to stretch the lead to ${after}-${opp}` : before === oppBefore ? `to take a ${after}-${opp} lead` : `to go ahead ${after}-${opp}`;
  if (after === opp) return `to tie it ${after}-${after}`;
  return `to cut it to ${opp}-${after}`;
}

/** Where the newsletters put the READ MORE link (Pete, Nov 30 2026): right after these words. */
export const SETUP_BANG = 'culminates with a bang!';
/** The Digest story's first line, on every day (the 8th, the 9th and extras too). A school out of
 * the bracket plays a non-bracket game, and its story is the regional runs race (Pete, Dec 1 2026). */
export function dailySetupLine(school: StoryTeam, opponent: StoryTeam, stage: string, over = false, bracket = true, region?: number): string {
  const ours = tagSchool(school.hsid, school.nickname ? `${school.name} ${school.nickname}` : school.name) + (school.nickname ? '' : ' alumni');
  // The runs race first, so the line still ends on the words READ MORE follows.
  if (!bracket) return `In our alumni fantasy baseball tournament, your ${ours} are out of the bracket but still chasing ${region ? `the Region ${region} Total Runs title` : 'the regional Total Runs title'}, where every run counts. `
    + `This week they ${over ? 'played' : 'are playing'} ${named(opponent)} in a non-bracket ${stage} matchup of a season-long, 10-round tournament that ${SETUP_BANG}`;
  return `In our alumni fantasy baseball tournament, your ${ours} ${over ? 'played' : 'are playing'} ${named(opponent)} this week in ${stage} of a season-long, 10-round tournament that ${SETUP_BANG}`;
}
/** Where a school stood on its region's runs leaderboard entering the week. */
export function boardLine(S: string, b: RunsBoard): string {
  const gap = b.ahead ? b.ahead.runs - b.runs : 0;
  return `${S} entered the week ${ORD(b.place)} in Region ${b.region} with ${b.runs} runs` + (b.ahead ? `, ${gap === 1 ? 'one run' : `${gap} runs`} behind the ${tagSchool(b.ahead.hsid, b.ahead.name + ' Alumni')} in ${ORD(b.ahead.place)}.` : ', the most in the region.');
}

export function dailyGameStory(f: DailyStoryFacts): { title: string; story: string } {
  if (f.final) return finalStory(f, f.final);
  const seed = `${f.key}/${f.k}/${f.school.name}`;
  const day = DAYS[f.k] || '', inning = ORD(f.k + 1);
  // The story names the schools as links; the headline and the wording's seed use the plain names.
  const S = tagSchool(f.school.hsid, f.school.name), O = tagSchool(f.opponent.hsid, f.opponent.name);
  const SP = f.school.name, OP = f.opponent.name;
  const m = f.mineBefore + f.mine, t = f.theirsBefore + f.theirs;
  const myHalf = f.schoolHome ? 'bottom' : 'top', theirHalf = f.schoolHome ? 'top' : 'bottom';
  const myStar = best(f.myStars), theirStar = best(f.theirStars);
  const sentences: string[] = [];

  // The setup, for a reader who has never seen the email (Pete, Nov 30 2026: "in our alumni
  // fantasy baseball tournament, your Hamilton Huskies are playing Campo Verde this week").
  sentences.push(dailySetupLine(f.school, f.opponent, f.stage, false, f.bracket, f.board?.region));

  // The runs, in batting order (visitors first), each with the real-life day behind it.
  const halves = [
    { mineSide: !f.schoolHome, n: f.schoolHome ? f.theirs : f.mine },
    { mineSide: f.schoolHome, n: f.schoolHome ? f.mine : f.theirs },
  ];
  let a = f.mineBefore, b = f.theirsBefore;
  for (const h of halves) {
    if (!h.n) continue;
    const [before, oppBefore] = h.mineSide ? [a, b] : [b, a];
    if (h.mineSide) a += h.n; else b += h.n;
    const [after, oppAfter] = h.mineSide ? [a, b] : [b, a];
    const side = h.mineSide ? S : O, sideP = h.mineSide ? SP : OP, star = h.mineSide ? myStar : theirStar, half = h.mineSide ? myHalf : theirHalf;
    const what = `${runs(h.n)} in the ${half} of the ${inning} ${effect(before, oppBefore, after, oppAfter)}`;
    sentences.push(star
      ? `${deed(star, seed + sideP)} ${pick([`That was good for ${what}.`, `${side} cashed it in: ${what}.`, `On the ${side} board: ${what}.`], seed + sideP + 'r')}`
      : pick([`${side} pushed across ${what}.`, `${side} scratched out ${what}.`], seed + sideP + 'r'));
  }
  if (!f.mine && !f.theirs) {
    sentences.push(pick([`Zeros on both sides of the board in the ${inning}.`, `Nobody blinked in the ${inning}: no runs for either side.`, `A ${day} standoff: zeros in the ${inning}.`], seed + 'zero'));
    const star = myStar || theirStar;
    if (star) sentences.push(`${deed(star, seed + 'z')} ${star === myStar ? `It kept ${S} right there.` : `It kept ${O} right there.`}`);
  } else if (!f.mine && myStar) {
    sentences.push(`${deed(myStar, seed + 'mine')} Nothing crossed for ${S} yet, but that's the kind of day that adds up.`);
  }

  // The score (Pete, Nov 30 2026: no "days of real games to play").
  sentences.push(m === t ? (m ? `It's ${m}-${t} after ${f.k + 1}.` : `Still 0-0 after ${f.k + 1}.`) : `${m > t ? S : O} leads ${Math.max(m, t)}-${Math.min(m, t)} after ${f.k + 1}.`);
  // A non-bracket game: the runs race, never the series (Pete, Dec 1 2026).
  if (!f.bracket && f.board) sentences.push(`${pick(['Every run counts.', 'The Total Runs race is what matters here.', 'Keep an eye on the leaderboard.'], seed + 'b')} ${boardLine(S, f.board)}`);
  if (f.bracket && f.series) {
    const { mine, theirs } = f.series;
    sentences.push(f.gameNo === 3 ? `Series tied 1-1: this one decides who moves on.`
      : mine === 1 && f.gameNo === 2 ? `${S} won Game 1; a win here sweeps the series.`
      : theirs === 1 && f.gameNo === 2 ? `${O} won Game 1; ${S} needs this one to force a Game 3.`
      : `Game 1 of a best-of-three: first to two moves on.`);
  }

  // The headline.
  const star = f.mine ? myStar : f.theirs && !f.mine ? theirStar : myStar || theirStar;
  const SS = SP.toUpperCase(), OO = OP.toUpperCase();
  let title: string;
  if (f.mine && !f.theirs) {
    const what = m > t && f.mineBefore <= f.theirsBefore ? 'TAKES THE LEAD' : m === t ? `TIES IT IN THE ${inning.toUpperCase()}` : m > t ? `ADDS ${RUNS(f.mine)}` : `CHIPS AWAY`;
    title = star ? (star.kind === 'pit' ? `${last(star.name).toUpperCase()} DEALS, ${SS} ${what}` : star.homers ? `${last(star.name).toUpperCase()} GOES DEEP, ${SS} ${what}` : `${last(star.name).toUpperCase()} SPARKS ${SS}`) : `${SS} ${what}`;
  } else if (f.theirs && !f.mine && m > t) {
    // The fan's school is still ahead: the headline stays with it.
    title = `${SS} STILL LEADS ${m}-${t}`;
  } else if (f.theirs && !f.mine) {
    const what = t > m && f.theirsBefore <= f.mineBefore ? 'TAKES THE LEAD' : t === m ? 'TIES IT' : t > m ? `ADDS ${RUNS(f.theirs)}` : 'CHIPS AWAY';
    title = star ? `${last(star.name).toUpperCase()} AND ${OO} ${what === 'TIES IT' ? 'TIE IT' : what.replace(/^TAKES/, 'TAKE').replace(/^ADDS/, 'ADD').replace(/^CHIPS/, 'CHIP')}` : `${OO} ${what}`;
  } else if (f.mine && f.theirs) {
    title = pick([`RUNS TRADED IN THE ${inning.toUpperCase()}`, `${SS} AND ${OO} SWAP RUNS`], seed + 't');
  } else {
    title = star && star.kind === 'pit' ? `${last(star.name).toUpperCase()} HOLDS THE LINE` : pick([`ZEROS ON ${day.toUpperCase()}`, `A ${day.toUpperCase()} STANDOFF`, `NOBODY BLINKS IN THE ${inning.toUpperCase()}`], seed + 't');
  }
  return { title, story: sentences.join(' ') };
}

// The game's last chapter: the late innings, the final and where the series stands.
function finalStory(f: DailyStoryFacts, fin: NonNullable<DailyStoryFacts['final']>): { title: string; story: string } {
  const S = tagSchool(f.school.hsid, f.school.name), O = tagSchool(f.opponent.hsid, f.opponent.name);
  const SS = f.school.name.toUpperCase(), OO = f.opponent.name.toUpperCase();
  const seed = `${f.key}/final/${f.school.name}`;
  const myHalf = f.schoolHome ? 'bottom' : 'top', theirHalf = f.schoolHome ? 'top' : 'bottom';
  const sentences = [dailySetupLine(f.school, f.opponent, f.stage, true, f.bracket, f.board?.region)];
  let a = f.mineBefore, b = f.theirsBefore;
  sentences.push(a === b ? `It was ${a}-${b} after seven.` : `${a > b ? S : O} led ${Math.max(a, b)}-${Math.min(a, b)} after seven.`);
  const scoring: string[] = [];
  for (const inn of fin.late) {
    const halves = [{ mineSide: !f.schoolHome, n: f.schoolHome ? inn.theirs : inn.mine }, { mineSide: f.schoolHome, n: f.schoolHome ? inn.mine : inn.theirs }];
    for (const h of halves) {
      if (!h.n) continue;
      const [before, oppBefore] = h.mineSide ? [a, b] : [b, a];
      if (h.mineSide) a += h.n; else b += h.n;
      const [after, oppAfter] = h.mineSide ? [a, b] : [b, a];
      const answer = halves[0].n > 0 && h === halves[1];
      scoring.push(answer
        ? `${h.mineSide ? S : O} answered in the bottom half ${effect(before, oppBefore, after, oppAfter)}.`
        : `${h.mineSide ? S : O} ${pick(['pushed across', 'scratched out', 'added'], seed + inn.inning + h.mineSide)} ${runs(h.n)} in the ${h.mineSide ? myHalf : theirHalf} of the ${ORD(inn.inning)} ${effect(before, oppBefore, after, oppAfter)}.`);
    }
  }
  sentences.push(scoring.length ? scoring.join(' ') : `Neither side scored after that.`);
  const extra = fin.late.some(i => i.inning >= 10);
  const won = fin.won ?? (a > b);
  sentences.push(`Final${extra ? ` in ${fin.late.length + 7} innings` : ''}: ${won ? `${S} ${a}, ${O} ${b}` : `${O} ${b}, ${S} ${a}`}.`);
  // A non-bracket game: what the week's runs did for the school in the runs race (Pete, Dec 1 2026).
  if (!f.bracket) {
    if (f.board) sentences.push(`${boardLine(S, f.board)} This week's ${runs(a)} make it ${f.board.runs + a}.`);
    else sentences.push(`That's ${runs(a)} toward the regional Total Runs race.`);
    return { title: `${SS} ${a === 1 ? 'ADDS A RUN' : `ADDS ${a} RUNS`}${f.board ? ` IN THE REGION ${f.board.region} TOTAL RUNS RACE` : ''}`, story: sentences.join(' ') };
  }
  // The series after this game.
  const w = (f.series?.mine || 0) + (won ? 1 : 0), l = (f.series?.theirs || 0) + (won ? 0 : 1);
  const clinchedNow = (won && w === 2 && (f.series?.mine || 0) < 2) || (!won && l === 2 && (f.series?.theirs || 0) < 2);
  let series: string;
  if (w >= 2 && won && clinchedNow) series = f.bracket ? `${S} wins the series ${w}-${l} and moves on to Round ${fin.round + 1}.` : `${S} wins the series ${w}-${l}.`;
  else if (l >= 2 && !won && clinchedNow) series = f.bracket ? `${O} wins the series ${l}-${w}. ${S} plays on in the Most Runs Tournament, where every run still counts.` : `${O} wins the series ${l}-${w}.`;
  else if (w + l >= 3) series = `The series ends ${Math.max(w, l)}-${Math.min(w, l)}, ${w > l ? S : O}.`;
  else series = w === l ? `The series is tied ${w}-${l}.` : `${w > l ? S : O} leads the series ${Math.max(w, l)}-${Math.min(w, l)}.`;
  sentences.push(series);
  const title = clinchedNow ? `${won ? SS : OO} WINS THE SERIES` : won ? `${SS} WINS, ${a}-${b}` : `${OO} WINS, ${b}-${a}`;
  return { title, story: sentences.join(' ') };
}
