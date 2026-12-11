// Unit fixtures only: these are not historical first-day publication proof.
import { readMore } from './dailyDigestLayout';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFinishedEdition, readNewsletterPreferences, renderFinishedEdition, stableJson, type FinishedEdition, type Row } from './finishedPublication';
import { bracketMadnessGames, regionLeaders } from './regionBoard';
import { NEWSLETTER_ASSETS_BASE, newsletterImageBase } from './newsletterImages';

// Unset, every newsletter picture comes from the live asset bucket; these tests
// turn them off (empty) and each picture test turns on the one it checks.
test('pictures default to the live asset bucket; the environment can name another copy or turn one off', () => {
  assert.equal(newsletterImageBase('board', {}), `${NEWSLETTER_ASSETS_BASE}/digest`);
  assert.equal(NEWSLETTER_ASSETS_BASE, 'https://yatstats-assets.s3.us-west-2.amazonaws.com/newsletter');
  assert.equal(newsletterImageBase('logo', {}), `${NEWSLETTER_ASSETS_BASE}/gazette/logo`);
  assert.equal(newsletterImageBase('bracket', { NEWSLETTER_BRACKET_MADNESS_BASE: 'https://copy.example.invalid/b/' }), 'https://copy.example.invalid/b');
  assert.equal(newsletterImageBase('banner', { NEWSLETTER_GAZETTE_BANNER_BASE: '' }), '');
});
for (const name of ['NEWSLETTER_BOARD_IMAGE_BASE', 'NEWSLETTER_GAZETTE_BANNER_BASE', 'NEWSLETTER_TEAM_LOGO_BASE', 'NEWSLETTER_BRACKET_MADNESS_BASE', 'NEWSLETTER_RUNS_LEADERBOARD_BASE'])
  if (process.env[name] === undefined) process.env[name] = '';

function fixture(): FinishedEdition {
  const game = { stats_date: '2026-03-25', season_key: '2027', region: 7, game_id: 501, week: 1,
    home_hsid: 5004, away_hsid: 7, home_label: 'Hamilton', away_label: 'Other School', home_innings: ['1', '0', '2'], away_innings: ['0', '1', '0'],
    home_runs: 3, away_runs: 1, through_inning: 3, is_final: false };
  return { version: 'finished-publication-v1',
    ready: { cadence: 'daily', period_start: '2026-03-25', period_end: '2026-03-25', season_key: '2027', week: 1,
      cutoff_at: '2026-03-26T11:00:00Z', ready_at: '2026-11-22T12:00:00Z', row_counts: { daily_stat_lines: 2, daily_game_stories: 1, daily_game_scores: 1 } },
    recipient: { firebase_uid: 'fixture-fan', email: 'fixture@example.invalid', first_name: 'Fixture', home_hsid: 5004, home_school_name: 'Hamilton', plan: 'fan', is_superfan: false },
    control: { enabled: false, approved_layout_version: null, approved_by: null },
    selection: { seasonKey: '2027', region: 7, favorites: ['YAT000001'], picks: [{ position: 1, hsid: 7, label: 'Other School' }, { position: 2, hsid: 99, label: 'Idle School' }] },
    rows: {
      daily_stat_lines: [{ stats_date: '2026-03-25', stat_line_id: '1', yatid: 'YAT000001', line: 'Saved batter (Club, MLB): 2-for-4, HR', sort_key: 'a' }],
      daily_game_stories: [{ stats_date: '2026-03-25', hsid: 5004, season_key: '2027', region: 7, game_id: 501, school_name: 'Hamilton',
        opponent_name: 'Other School', title: 'HAMILTON LEADS', story: 'Hamilton leads 3-1.', series_note: 'Game 1 of 3.', shout_outs: [] }],
      daily_game_scores: [game], weekly_player_lines: [], weekly_box_scores: [], newsletter_transactions: [],
    } };
}
const request = { cadence: 'daily' as const, date: '2026-03-25', email: 'fixture@example.invalid', seasonKey: '2027' };
function database(facts = fixture(), favoriteCards?: Row[]) {
  const queries: string[] = [];
  return { queries, async query(sql: string, values: any[] = []) {
    queries.push(sql);
    assert.match(sql, /^SELECT /, 'publication helper must be read-only');
    assert.doesNotMatch(sql, /\b(?:master_bracket|player_game_logs|stat_lines)\b/i, 'publication reader must not access raw or scoring data');
    if (sql.includes(' FROM edition_ready ')) return { rows: [facts.ready] };
    if (sql.startsWith('SELECT count(*)')) { const name = sql.match(/ FROM (\w+)/)![1]; return { rows: [{ count: facts.ready.row_counts[name] }] }; }
    if (sql.includes(' FROM newsletter_recipients ')) return { rows: [facts.recipient] };
    if (sql.includes(' FROM alumni_newsletter_control')) return { rows: [facts.control] };
    if (sql.includes(' FROM newsletter_favorites ')) return { rows: facts.selection.favorites.map(yatid => ({ yatid })) };
    if (sql.includes(' FROM user_scoreboard_schools ')) return { rows: facts.selection.picks };
    if (sql.includes(' FROM school_nearest_schools ')) return { rows: (facts.selection.nearby || []).map(neighbor_hsid => ({ neighbor_hsid })) };
    // Where names link (Pete, Dec 1 2026): saved school addresses, and favorites' schools.
    if (sql.includes(' FROM school_success ')) return { rows: values[0].map((hsid: number) => ({ hsid, microsite_url: `https://school-${hsid}.example.invalid` })) };
    if (sql.includes(' FROM yat_school_links ')) return { rows: [] };
    // Read-only canonical card metadata, never raw or scoring data.
    if (sql.includes('FROM public.flip_card_front_stage f')) {
      assert.match(sql,/^SELECT DISTINCT ON \(f\.yatid\) f\.yatid,/);
      assert.match(sql,/f\.yatid=ANY\(\$1::text\[\]\)/);
      if (sql.includes('f.status_label,')) return {rows:(favoriteCards || values[0].map((yatid:string)=>({yatid,status_label:'ACTIVE',level_label:'MLB'}))).filter((r:Row)=>values[0].includes(r.yatid))};
      assert.match(sql,/f\.highest_level_label/);
      return {rows:[{yatid:'YAT110830',highest_level_label:'MLB'},{yatid:'YAT113675',highest_level_label:'TRIPLE-A'}]};
    }
    if (sql.includes('FROM weekly_player_totals t ')) {
      assert.match(sql, /l\.period_start=t\.period_start AND l\.season_key=t\.season_key AND l\.yatid=t\.yatid/);
      assert.equal(values[0], facts.ready.period_start);
      assert.equal(values[2], facts.ready.season_key);
      return { rows: (facts.rows.weekly_player_totals || []).filter(row => values[1].includes(row.yatid)) };
    }
    for (const [name, rows] of Object.entries(facts.rows)) if (Array.isArray(rows) && sql.includes(' FROM ' + name + ' ')) {
      if (name === 'daily_stat_lines') return { rows: rows.filter(row => values[1].includes(row.yatid)) };
      return { rows };
    }
    throw new Error('Unexpected query: ' + sql);
  } };
}

test('finished reader selects YAT favorites and the actual home-game region without reading raw data or preferences', async () => {
  const facts = fixture();
  facts.rows.daily_stat_lines.push({ stats_date: '2026-03-25', stat_line_id: '2', yatid: 'YAT000002', line: 'Home player who was not favorited', sort_key: 'b' });
  facts.recipient.region = 1; // Obsolete preference must not become the 2027 game.
  const db = database(facts), read = await readFinishedEdition(db, request);
  assert.equal(read.selection.region, 7);
  assert.equal(read.rows.daily_stat_lines.length, 1);
  assert.equal(read.rows.daily_stat_lines[0].yatid, 'YAT000001');
  assert.ok(db.queries.every(sql => !sql.includes('playerid')));
  assert.equal(read.control.enabled, false);
});

test('missing ready row, missing YAT identity and incomplete period all block rendering', async () => {
  let calls = 0;
  await assert.rejects(readFinishedEdition({ query: async () => { calls++; return { rows: [] }; } }, request), /No finished edition_ready/);
  assert.equal(calls, 1);
  const noYat = database();
  const base = noYat.query.bind(noYat);
  noYat.query = async (sql, values) => sql.includes('newsletter_favorites') ? { rows: [{ yatid: null }] } : base(sql, values);
  await assert.rejects(readFinishedEdition(noYat, request), /YAT ID/);
  const incomplete = database(), read = incomplete.query.bind(incomplete);
  incomplete.query = async (sql, values) => sql.includes('count(*)') ? { rows: [{ count: 999 }] } : read(sql, values);
  await assert.rejects(readFinishedEdition(incomplete, request), /count differs/);
});

test('daily scoreboard: home game first, then the region\'s top 7 scores (Pete, Nov 24 2026)', () => {
  const facts = fixture();
  const other = (game_id: number, away_seed: number, home_seed: number, away_runs: number, home_runs: number, region = 7) => ({
    stats_date: '2026-03-25', season_key: '2027', region, game_id, week: 1, home_hsid: 1000 + game_id, away_hsid: 2000 + game_id,
    home_label: 'Home ' + game_id, away_label: 'Away ' + game_id, home_seed, away_seed,
    home_innings: [String(home_runs)], away_innings: [String(away_runs)], home_runs, away_runs, through_inning: 1, is_final: false });
  facts.rows.daily_game_scores.push(
    other(502, 16, 1, 0, 0), other(503, 15, 2, 1, 1), other(504, 14, 3, 0, 0), other(505, 13, 4, 0, 0),
    other(506, 12, 5, 0, 0), other(507, 10, 7, 1, 0), other(508, 9, 8, 0, 0), other(510, 11, 6, 0, 0), other(509, 16, 1, 9, 9, 8));
  const result = renderFinishedEdition(facts);
  const keys = result.rowKeys.daily_game_scores as Array<{ slot: unknown; key: unknown[] }>;
  assert.deepEqual(keys.map(slot => slot.key[3]), [501, 503, 507, 502, 504, 505, 506, 510]);
  assert.equal(keys[0].slot, 'home');
  assert.equal((result.html.match(/data-slot="/g) || []).length, 8);
  assert.doesNotMatch(result.html, /ADD A TEAM/);
});

test('daily scoreboard uses the drawn board picture when it exists', () => {
  const before = process.env.NEWSLETTER_BOARD_IMAGE_BASE;
  process.env.NEWSLETTER_BOARD_IMAGE_BASE = 'https://boards.example.invalid/nl/digest/';
  try {
    const result = renderFinishedEdition(fixture());
    assert.match(result.html, /<img src="https:\/\/boards\.example\.invalid\/nl\/digest\/2026-03-25\/5004\.png" alt="Region 7 scoreboard: /);
    assert.doesNotMatch(result.html, /data-slot="/);
  } finally {
    if (before == null) delete process.env.NEWSLETTER_BOARD_IMAGE_BASE; else process.env.NEWSLETTER_BOARD_IMAGE_BASE = before;
  }
});

test('daily layout keeps saved values', () => {
  const facts = fixture(), result = renderFinishedEdition(facts, { baseUrl: 'https://isolated.example.invalid/5004?asof=2026-03-25' });
  assert.equal(result.rowKeys.daily_game_scores.length, 1);
  assert.match(result.html, /Saved batter \(Club, MLB\): 2-for-4, HR/);
  assert.doesNotMatch(result.html, /pipeline|approved_by|review-copy|commissioner/i);
  assert.match(result.html, /https:\/\/isolated\.example\.invalid\/5004\?asof=2026-03-25/);
  // Only the shared footer's four tours (Pete's own addresses) go to yatstats.com.
  assert.doesNotMatch(result.html.replace(/https:\/\/yatstats\.com\/(?:fans|programs|players|partners|privacy-policy|terms-and-conditions)\//g, ''), /https:\/\/yatstats\.com/);
  assert.equal(result.facts.presentation?.baseUrl, 'https://isolated.example.invalid/5004?asof=2026-03-25');
  assert.deepEqual(result.hashes, renderFinishedEdition(result.facts).hashes);
  assert.equal(result.hashes.html, createHash('sha256').update(result.html).digest('hex'));
  assert.equal(result.hashes.text, createHash('sha256').update(result.text).digest('hex'));
});

test('the supplied Daily Digest newspaper template retains its sections and changes no finished facts', () => {
  const facts = fixture(), original = stableJson(facts);
  const result = renderFinishedEdition(facts);
  assert.equal(stableJson(facts), original);
  assert.equal(stableJson(result.facts), original);
  assert.equal(result.layoutVersion, 'daily-digest-phone9-v1');
  // Pete, Nov 30 2026: no Fantasy Desk label; the Daily Double logo and its two cards; the
  // Gazette's Connect, Contribute and Remember; CONNECT. CONTRIBUTE. REMEMBER. to close.
  // Real stats first, then the turn into the fantasy game (Pete, Nov 30 2026).
  // Pete, Dec 1 2026: the green bars carry the logo and two-line titles; MORE TO READ is the
  // CLUBHOUSE BULLETIN BOARD; the shared footer closes.
  const sections = ['YOUR HOMETOWN. THEIR NEXT CHAPTER.', 'MY FAVORITES', 'Active Alumni<br>Fantasy Baseball<br>Bracket Tournament', 'data-slot="',
    'alt="The Daily Double: Did you know...?"', 'Clubhouse<br>Bulletin Board', '>Connect<', '>Contribute<', '>Remember<', 'CONNECT. CONTRIBUTE. REMEMBER.</div>', '(928)928-2228', 'info@yatstats.com', '>Unsubscribe<'];
  const sited = renderFinishedEdition(facts, { baseUrl: 'https://hamilton.az.yatstats.com/' });
  const documentBody = sited.html.slice(sited.html.indexOf('<body')).toLowerCase();
  let previous = -1;
  for (const heading of sections) { const index = documentBody.indexOf(heading.toLowerCase(), previous + 1); assert.ok(index > previous, 'Missing or reordered section: ' + heading); previous = index; }
  assert.equal((result.html.match(/data-slot="/g) || []).length, 1);
  assert.doesNotMatch(sited.html, /Fantasy Desk|is included in this edition|Inform\. Educate\. Entertain\./);
  assert.doesNotMatch(sited.text, /FANTASY DESK|is included in this edition/);
  // The founding partner: the gallery's sponsor card, linked to its funnel; Hamilton's flyer beside it.
  // Pete's arch design (Nov 30 2026): one picture in slices; each card's slice links to its card.
  assert.match(sited.html, /<img src="https:\/\/hamilton\.az\.yatstats\.com\/img\/newsletter\/daily-double\/pair-top\.jpg" alt="The Daily Double: Did you know\.\.\.\?"/);
  assert.match(sited.html, /<a href="https:\/\/www\.armsreachdigital\.agency\/pcmp"[^>]*><img src="https:\/\/hamilton\.az\.yatstats\.com\/img\/newsletter\/daily-double\/pair-partner\.jpg"/);
  assert.match(sited.html, /<a href="https:\/\/hamilton\.az\.yatstats\.com\/\?utm_source=daily_digest[^"]*"[^>]*><img src="https:\/\/hamilton\.az\.yatstats\.com\/img\/newsletter\/daily-double\/5004-left\.jpg"/);
  // Phones (Pete, Nov 30 2026): the cards one above the other under a burst one card wide.
  assert.match(sited.html, /<div class="dd-stack"[^>]*display:none[^>]*>[\s\S]*stack-top\.jpg[\s\S]*utm_source=daily_digest[^"]*"[^>]*><img src="[^"]*5004-stack-1\.jpg[\s\S]*pcmp"[^>]*><img src="[^"]*stack-partner\.jpg/);
  assert.match(sited.html, /@media\(max-width:600px\)\{\.dd-wide\{display:none!important\}\.dd-stack\{display:block!important/);
  assert.match(sited.html, /A Field That Will Forever Connect Generations[\s\S]*How To Contribute A Photo[\s\S]*The 2017 State Championship Team/);
  // READ MORE after the setup line goes to the tournament page (Pete, Nov 30 2026).
  assert.equal(readMore('... a 10-round tournament that culminates with a bang! Hamilton led.', 'https://blog.yatstats.com/tournament/how-it-works?school=x'),
    '... a 10-round tournament that culminates with a bang! <a href="https://blog.yatstats.com/tournament/how-it-works?school=x" style="font-weight:bold;color:#19583f;white-space:nowrap">READ MORE&nbsp;→</a> Hamilton led.');
  // The stories live on the blog; the Digest links to them (Pete, Nov 30 2026).
  for (const path of ['connect/woods', 'contribute/photo', 'remember/hamilton-2017-state-champions'])
    assert.ok(sited.html.includes(`href="https://blog.yatstats.com/${path}?school=https%3A%2F%2Fhamilton.az.yatstats.com%2F"`), path);
  assert.doesNotMatch(sited.html, /For 28 seasons, Coach Mike Woods/, 'the Digest links to the story instead of printing it');
  // Without a site address there are no pictures to show, and no placeholders either.
  assert.doesNotMatch(result.html, /The Daily Double: Did you know|>Connect<|is included in this edition/);
  // The simplified masthead (Pete, Nov 24 2026): white, no dateline, no
  // greeting; the favorites bar carries the date instead of SUPERFAN: the day
  // the stat lines happened, not the day it is sent (Pete, Dec 1 2026).
  assert.match(result.html, /<table role="presentation" class="masthead-table"[^>]*bgcolor="#ffffff"/);
  assert.doesNotMatch(result.html, /class="mast-dateline"|class="intro"|Good morning|SUPERFAN/);
  assert.match(result.html, />MY FAVORITES<\/td><td[^>]*>Wednesday, March 25, 2026<\/td>/);
  assert.doesNotMatch(result.html, /FAN FAVORITES|WHERE THEY YAT/);
  // The masthead is the school's Row 2, drawn per school (Pete, Nov 30 2026); no Daily Digest logo.
  assert.match(sited.html, /<img src="[^"]*\/newsletter\/digest\/masthead\/5004\.png" alt="[^"]*The Daily Digest Report"/);
  assert.doesNotMatch(sited.html, /daily-digest-logo/);
  const noPicture = renderFinishedEdition(facts, { baseUrl: 'https://hamilton.az.yatstats.com/', imageEnv: { NEWSLETTER_DIGEST_MASTHEAD_BASE: '' } });
  assert.match(noPicture.html, /The Daily Digest Report<\/div>/, 'without the picture, the same three lines in text');
  // A simulation links to the review site (login required), but its pictures load from the school's public address.
  const simulated = renderFinishedEdition(facts, { baseUrl: 'https://review.example.invalid/5004#sec-fantasy', assetBaseUrl: 'https://hamilton.az.yatstats.com/', simulation: true });
  assert.match(simulated.html, /<img src="https:\/\/hamilton\.az\.yatstats\.com\/img\/newsletter\/daily-double\/pair-top\.jpg"/);
  assert.doesNotMatch(simulated.html, /review\.example\.invalid\/img\/newsletter/);
  assert.match(result.html, /board-crown/);
  assert.doesNotMatch(result.html, /TEST REPLAY|DESIGN PROOF|Commissioner|needs_decision/);
});

test('no favorites and favorites with no appearances remain distinct; HTML is escaped and private text is rejected', () => {
  const facts = fixture();
  facts.rows.daily_stat_lines = []; facts.selection.favorites = [];
  assert.match(renderFinishedEdition(facts).text, /haven't picked any favorites/);
  facts.selection.favorites = ['YAT000001'];
  assert.match(renderFinishedEdition(facts).text, /None of your players were in action yesterday/);
  facts.rows.daily_game_stories[0].story = '<script>alert("x")</script>';
  assert.match(renderFinishedEdition(facts).html, /&lt;script&gt;/);
  assert.doesNotMatch(renderFinishedEdition(facts).html, /<script>/);
  facts.rows.daily_game_stories[0].story = 'Pipeline notes for commissioner review';
  assert.throws(() => renderFinishedEdition(facts), /Internal text/);
});

test('the Gazette follows the approved TEST 3 proof (Pete, Nov 24 2026; docs/newsletter-reference/)', () => {
  const facts = fixture();
  facts.ready = { ...facts.ready, cadence: 'weekly', period_start: '2026-03-23', period_end: '2026-03-29', cutoff_at: '2026-03-30T11:00:00Z', week: 1,
    row_counts: { weekly_player_lines: 3, weekly_box_scores: 1, weekly_player_totals: 5 } };
  facts.rows.daily_stat_lines = []; facts.rows.daily_game_stories = []; facts.rows.daily_game_scores = [];
  facts.selection.favorites = ['YAT000001', 'YAT000009', 'YAT000010', 'YAT000011', 'YAT000012'];
  facts.recipient = { ...facts.recipient, is_superfan: true };
  facts.presentation = { baseUrl: 'https://hamilton.az.yatstats.com/', schoolLocation: 'Chandler, AZ',
    gazette: { mastheadUrl: 'https://hamilton.az.yatstats.com/gazette-masthead.jpg', teamLogoBase: 'https://hamilton.az.yatstats.com/logo/' } };
  const line = (yatid: string, name: string, stats: Record<string, unknown>) => ({ period_start: '2026-03-23', hsid: 5004, yatid, player_name: name, team_name: 'Club', games: 1, line: name, stats });
  facts.rows.weekly_player_lines = [
    line('YAT000001', 'Cody Bellinger', { pitcher: false, teamid: '20', bat: [13, 11, 4, 0, 1, 0, 2, 0, 0], pit: 0, ops_plus: 183, fip_minus: null, club_wl: [3, 0] }),
    line('YAT000002', 'Beau Berge', { pitcher: false, teamid: null, bat: 0, pit: 0, ops_plus: null, fip_minus: null, club_wl: null }),
    line('YAT000003', 'Dom Hamel', { pitcher: true, teamid: '531', bat: 0, pit: [11, 0, 5, 0, 2, 6, 7, 7, 5.07], ops_plus: null, fip_minus: 132, club_wl: [1, 1] }),
  ];
  facts.rows.weekly_player_totals = [
    { period_start: '2026-03-23', yatid: 'YAT000001', player_name: 'Cody Bellinger', teamid: '20', bat: [13, 11, 4, 0, 1, 0, 2, 0, 0], pit: null, pitcher: false },
    { period_start: '2026-03-23', yatid: 'YAT000009', player_name: 'Kevin Ginkel', teamid: '29', bat: [0, 0, 0, 0, 0, 0, 0, 0, 0], pit: [9, 0, 2, 0, 6, 3, 1, 1, 0, 0], pitcher: true, ledger_stats: null },
    { period_start: '2026-03-23', yatid: 'YAT000010', player_name: 'Spencer Torkelson', teamid: '17', bat: [24,23,5,1,0,1,1,0,0], pit: null, pitcher: false,
      ledger_stats: { bat: [24,23,5,1,0,1,1,0,0], pit: 0, ops_plus: 93, fip_minus: null, club_wl: [5,1] } },
    { period_start: '2026-03-23', yatid: 'YAT000011', player_name: 'Paul Skenes', teamid: '22', bat: [0,0,0,0,0,0,0,0,0], pit: [9,0,2,0,6,3,1,1,0,0], pitcher: true,
      ledger_stats: { bat: 0, pit: [9,0,2,0,6,3,1,1,2.13], ops_plus: null, fip_minus: 55, club_wl: [2,4] } },
    { period_start: '2026-03-23', yatid: 'YAT000012', player_name: 'Idle Player', teamid: '23', bat: [0,0,0,0,0,0,0,0,0], pit: null, pitcher: false,
      ledger_stats: { bat: [0,0,0,0,0,0,0,0,0], pit: 0, ops_plus: 0, fip_minus: null, club_wl: [0,0] } },
  ];
  const table = (total: string) => ({ columns: [], rows: [], totals: ['Totals', '', '0', '0', '0', '0', '0', '0', '0', '0', '0', total] });
  facts.rows.weekly_box_scores = [{ period_start: '2026-03-23', season_key: '2027', region: 7, game_id: 385, home_hsid: 5004, away_hsid: 7,
    home_name: 'Hamilton', away_name: 'Other School', home_runs: 3, away_runs: 4,
    home_batting: table('160'), away_batting: table(''), home_pitching: { totals: ['Totals', '', '', '', '', '', '', '', '', '', '119'] }, away_pitching: table(''),
    home_story: { title: 'Hamilton falls to Other School, 4-3.', paragraphs: ['No. 1 Hamilton lost to No. 128 Other School 3-4 in Week 1 of Round 1 (March 23–March 29). Other School leads the series 1-0.', 'Leading the way for the Huskies: Cody Bellinger (MLB) went 4-for-11 with 1 triple, 2 walks.'] },
    away_story: { title: 'x', paragraphs: [] } }];
  const result = renderFinishedEdition(facts);
  assert.match(result.subject, /^YAT\?STATS Gazette \| Hamilton/);
  // Pete, Nov 25 2026: banner, the home team's weekly stats, the SuperFan's other favorites,
  // then the home team's article, closing with the sponsor's thank-you and "See you online!".
  const order = ['YAT?STATS Gazette', 'HAMILTON', 'Chandler, AZ', '>BATTERS<', '>PITCHERS<', 'See each day of the week in the stat drawer',
    'SuperFan Weekly Stats', 'Your 4 favorites from outside Hamilton.', 'HAMILTON\'S WEEK',
    '>Hamilton falls to Other School, 4-3<', 'Hi Fixture,', 'leads the series 1-0', 'Leading the way for the Huskies',
    'As always, this version of the YAT?STATS Gazette includes our three Connect, Contribute, and Remember Feature stories.', 'And finally, a special thanks needs to go out to your home team', '>peteismyagent.com</a>', 'See you online!'];
  let at = -1;
  for (const piece of order) { const k = result.html.indexOf(piece.replace(/'/g, '&#x27;'), at + 1) >= 0 ? result.html.indexOf(piece.replace(/'/g, '&#x27;'), at + 1) : result.html.indexOf(piece, at + 1); assert.ok(k > at, 'Missing or out of order: ' + piece); at = k; }
  // The stat drawer's grid (Pete, Nov 25 2026): each row's cells as text, "|" between cells.
  const cells = result.html.replace(/<td[^>]*>/g, '|').replace(/<[^>]+>/g, '');
  // Bellinger (a favorite) in bold with his logo; W-L* is the last column, after OPS.
  assert.match(result.html, /<tr align="center" style="font-weight:800;color:#000"><td [^>]*><img src="https:\/\/hamilton\.az\.yatstats\.com\/logo\/20" width="17" height="17"[^>]*><span [^>]*>Bellinger<\/span>/);
  assert.match(cells, /\|Bellinger\|183\|11\|4\|0\|1\|0\|2\|0\|0\|\.462\|\.545\|1\.007\|3-0/);
  // No logo: a 17px spacer; no favorite: not bold.
  assert.match(result.html, /<tr align="center"><td [^>]*><span style="display:inline-block;width:17px;height:17px;margin-right:3px;vertical-align:middle"><\/span><span [^>]*>Berge<\/span><\/td><td [^>]*>—<\/td><td>0</);
  // Pitcher: IP from outs, then the drawer's formats: WHIP .000, K/BB, FIP; team OPS+ / FIP- from the stored game.
  assert.match(cells, /\|Hamel\|132\|3\.2\|6\|7\|7\|0\|5\|0\|2\|3\.000\|0\.40\|5\.07\|1-1/);
  assert.match(cells, /\|BATTERS\|160\|11\|4\|0\|1\|0\|2\|0\|0\|\.462\|\.545\|1\.007\|4-1/);
  assert.match(cells, /\|PITCHERS\|119\|3\.2\|6\|7\|7\|0\|5\|0\|2\|3\.000\|0\.40\|5\.07\|4-1/);
  assert.match(cells, /\|BATTERS\|OPS\+\|AB\|H\|2B\|3B\|HR\|BB\|HBP\|SF\|OBP\|SLG\|OPS\|W-L\*/);
  assert.match(cells, /\|PITCHERS\|FIP-\|IP\|H\|R\|ER\|HR\|BB\|HBP\|K\|WHIP\|K\/BB\|FIP\|W-L\*/);
  assert.ok(result.text.includes('BATTERS | OPS+ | AB | H | 2B | 3B | HR | BB | HBP | SF | OBP | SLG | OPS | W-L*'));
  assert.ok(result.text.includes('PITCHERS | FIP- | IP | H | R | ER | HR | BB | HBP | K | WHIP | K/BB | FIP | W-L*'));
  assert.ok(result.text.includes('Bellinger | 183 | 11 | 4 | 0 | 1 | 0 | 2 | 0 | 0 | .462 | .545 | 1.007 | 3-0'));
  assert.match(result.html, /W-L\* — Win–loss record of the team\(s\) each alumnus was rostered with during the selected week, not individual pitching decisions\./);
  assert.ok(result.text.includes('W-L* — Win–loss record of the team(s) each alumnus was rostered with during the selected week, not individual pitching decisions.'));
  // Email clients must allocate space from content, not fixed website widths.
  const grids = [...result.html.matchAll(/<table class="dr"[^>]*>[\s\S]*?<\/table>/g)].map(m => m[0]);
  assert.ok(grids.length >= 2);
  for (const grid of grids) {
    assert.match(grid, /table-layout:fixed/);
    assert.match(grid, /width="25%"/);
    assert.doesNotMatch(grid, /overflow:hidden/);
  }
  // Favorites: only those outside the home school (Bellinger is already in bold above).
  const favTable = result.html.slice(result.html.indexOf('SuperFan Weekly Stats'), result.html.indexOf('S WEEK'));
  assert.doesNotMatch(favTable, /Bellinger/);
  // Same frozen ledger for tournament favorites, ordinary counting stats only outside the field.
  assert.match(cells, /\|Ginkel\|—\|3\.0\|3\|1\|1\|0\|2\|0\|6\|1\.667\|3\.00\|—\|—/);
  assert.match(cells, /\|Torkelson\|93\|23\|5\|1\|0\|1\|1\|0\|0\|\.250\|\.391\|\.641\|5-1/);
  assert.match(cells, /\|Skenes\|55\|3\.0\|3\|1\|1\|0\|2\|0\|6\|1\.667\|3\.00\|2\.13\|2-4/);
  assert.match(cells, /\|Player\|—\|0\|0\|0\|0\|0\|0\|0\|0\|\.000\|\.000\|\.000\|0-0/);
  assert.ok(result.text.includes('Torkelson | 93 | 23 | 5 | 1 | 0 | 1 | 1 | 0 | 0 | .250 | .391 | .641 | 5-1'));
  assert.ok(result.text.includes('Ginkel | — | 3.0 | 3 | 1 | 1 | 0 | 2 | 0 | 6 | 1.667 | 3.00 | — | —'));
  assert.ok(result.text.includes('Skenes | 55 | 3.0 | 3 | 1 | 1 | 0 | 2 | 0 | 6 | 1.667 | 3.00 | 2.13 | 2-4'));
  assert.doesNotMatch(result.html, /TEST REPLAY|pipeline|commissioner/i);
  assert.equal(result.layoutVersion, 'gazette-drawer-v3');
  // Pete, Nov 24 2026: the favorites' transactions that week, in MLB's words.
  facts.rows.newsletter_transactions = [{ effective_date: '2026-03-27', transaction_type: 'Optioned', description: 'Cincinnati Reds optioned C Will Banfield to Louisville Bats.' }];
  const withTx = renderFinishedEdition(facts);
  assert.ok(withTx.html.indexOf("YOUR FAVORITES' TRANSACTIONS") > withTx.html.indexOf('SuperFan Weekly Stats'));
  // Not a SuperFan: no favorites' stats and no transactions.
  const plainFan = renderFinishedEdition({ ...facts, recipient: { ...facts.recipient, is_superfan: false } }).html;
  assert.doesNotMatch(plainFan, /SuperFan Weekly Stats|YOUR FAVORITES&#x27; TRANSACTIONS|YOUR FAVORITES' TRANSACTIONS/);
  assert.match(withTx.html, />Mar 27<\/td><td [^>]*>Cincinnati Reds optioned C Will Banfield to Louisville Bats\.<\/td>/);
  assert.match(withTx.text, /Mar 27: Cincinnati Reds optioned C Will Banfield to Louisville Bats\./);
  const db = database(facts);
  return readFinishedEdition(db, { ...request, cadence: 'weekly', date: '2026-03-23' }).then(read => {
    assert.equal(read.rows.weekly_player_lines.length, 3);
    assert.deepEqual(read.selection.favorites, ['YAT000001', 'YAT000009', 'YAT000010', 'YAT000011', 'YAT000012']);
    assert.equal(read.rows.weekly_player_totals?.length, 5);
    assert.equal(read.rows.weekly_player_totals?.find(row=>row.yatid==='YAT000010')?.ledger_stats.ops_plus,93);
    assert.equal(read.rows.weekly_player_totals?.find(row=>row.yatid==='YAT000009')?.ledger_stats,null);
    assert.deepEqual(read.rows.remember_highest_levels,[{yatid:'YAT110830',highest_level_label:'MLB'},{yatid:'YAT113675',highest_level_label:'TRIPLE-A'}]);
  });
});

test('SuperFan weekly reader removes retired, coaches, high school and unverified zero rows; favorites are preserved',async()=>{
  const facts=fixture();
  facts.ready={...facts.ready,cadence:'weekly',period_start:'2026-03-23',period_end:'2026-03-29',cutoff_at:'2026-03-30T11:00:00Z',row_counts:{weekly_player_lines:0,weekly_box_scores:0}};
  facts.recipient={...facts.recipient,is_superfan:true};
  facts.rows.daily_stat_lines=[];facts.rows.daily_game_stories=[];facts.rows.daily_game_scores=[];
  const cards=[
    {yatid:'YAT900001',status_label:'ACTIVE',level_label:'TRIPLE-A'},
    {yatid:'YAT900002',status_label:'RETIRED',level_label:'MLB'},
    {yatid:'YAT900003',status_label:'RETIRED - COACH',level_label:'HIGH SCHOOL'},
    {yatid:'YAT900004',status_label:'COACH',level_label:'HIGH SCHOOL'},
    {yatid:'YAT900005',status_label:'COMMIT',level_label:'HIGH SCHOOL'},
    {yatid:'YAT900006',status_label:'ACTIVE',level_label:'HIGH SCHOOL'},
    {yatid:'YAT900007',status_label:'UNKNOWN',level_label:null},
    {yatid:'YAT900008',status_label:'ACTIVE',level_label:'NCAA-D1'},
    {yatid:'YAT900009',status_label:'FREE AGENT',level_label:null,highest_level_label:'SINGLE-A'},
    {yatid:'YAT900010',status_label:'RED SHIRT',level_label:'NCAA-D2'},
  ];
  facts.selection.favorites=cards.map(c=>c.yatid);
  facts.rows.weekly_player_totals=cards.map(c=>({yatid:c.yatid,games:0,bat:[0,0,0,0,0,0,0,0,0]}));
  const read=await readFinishedEdition(database(facts,cards),{...request,cadence:'weekly',date:'2026-03-23'});
  assert.deepEqual(read.selection.favorites,cards.map(c=>c.yatid),'saved favorites remain unchanged');
  assert.deepEqual(read.rows.weekly_player_totals?.map(r=>r.yatid),['YAT900001','YAT900008','YAT900009','YAT900010']);
});

test('the Digest lists the favorites\' transactions under My Favorites (Pete, Nov 24 2026)', () => {
  const facts = fixture();
  facts.rows.newsletter_transactions = [{ effective_date: '2026-03-25', transaction_type: 'Optioned', description: 'Cincinnati Reds optioned C Will Banfield to Louisville Bats.' }];
  const result = renderFinishedEdition(facts);
  const fav = result.html.indexOf('MY FAVORITES'), tx = result.html.indexOf('>TRANSACTION<'), desk = result.html.indexOf('class="section fantasy"');
  assert.ok(fav > 0 && tx > fav && desk > tx, 'Transactions sit between My Favorites and the game story');
  assert.match(result.html, /Cincinnati Reds optioned C Will Banfield to Louisville Bats\./);
  assert.match(result.text, /TRANSACTIONS\nMar 25: Cincinnati Reds optioned C Will Banfield to Louisville Bats\./);
  facts.rows.newsletter_transactions = [];
  assert.doesNotMatch(renderFinishedEdition(facts).html, />TRANSACTION</);
});

test('each favorite is two tight lines in one table, with no Next Game (Pete, Nov 24 2026)', () => {
  const facts = fixture();
  const first = facts.rows.daily_stat_lines[0];
  facts.rows.daily_stat_lines.push({ ...first, stat_line_id: '1b', line: 'second line', sort_key: 'a2',
    next_game_date: 'Wednesday | October 14, 2026', next_game_home_away: 'vs.', next_game_opponent: 'Peoria Javelinas' });
  facts.ready.row_counts = { ...facts.ready.row_counts, daily_stat_lines: 2 };
  const result = renderFinishedEdition(facts);
  assert.doesNotMatch(result.html, /Next Game|Peoria Javelinas/i);
  assert.doesNotMatch(result.text, /Next Game|Peoria Javelinas/i);
  // One favorites table: its header and both players' two lines.
  assert.equal((result.html.match(/<table role="presentation" class="fav"/g) || []).length, 1);
  assert.equal((result.html.match(/class="fav-name"/g) || []).length, 2);
  assert.equal((result.html.match(/class="fav-team"/g) || []).length, 2);
  // No colored page behind the favorites or the scoreboard.
  assert.match(result.html, /<body bgcolor="#ffffff"/);
});

test('each favorite (Pete, Dec 1 2026): name with the day\'s line under it; team, tiny level and SEASON line right; another school\'s player gets his school', () => {
  const facts = fixture();
  const home = Number(facts.recipient.home_hsid);
  const base = facts.rows.daily_stat_lines[0];
  facts.rows.daily_stat_lines = [
    { ...base, player_name: 'Pete Crow-Armstrong', hsid: 2623, team_name: 'Chicago Cubs', level: 'MLB', line: '1-4 | 2B, K\n.280/.372/.570' },
    { ...base, player_name: 'Carson Tucker', hsid: home, team_name: 'San Antonio Missions', level: 'DOUBLE-A', line: '2-5 | 2 2B, RBI, 2 R, K\n.270/.329/.363' },
  ];
  facts.links = { schools: {}, schoolNames: { '2623': 'Mount Lebanon (Pittsburgh, PA)', [String(home)]: 'Home School (Town, AZ)' } };
  const html = renderFinishedEdition(facts).html;
  // The name never wraps, and the day's line sits right under it, not bold.
  // A long line wraps under its stats, not under the hits (Pete, Dec 2 2026): "2-5 |" in its own cell.
  assert.match(html, /class="fav-name" style="[^"]*white-space:nowrap[^"]*"><span class="fav-text" style="font-weight:bold;[^"]*">Carson Tucker<\/span><table[^>]*><tr><td[^>]*white-space:nowrap[^>]*><span class="fav-text fav-stat">2-5&nbsp;\|&nbsp;<\/span><\/td><td[^>]*white-space:normal[^>]*><span class="fav-text fav-stat">2 2B, RBI, 2 R, K<\/span><\/td><\/tr><\/table>/);
  // Right: team, then "DOUBLE-A SEASON" tiny and light, then the season line (Pete, Dec 1 2026).
  assert.match(html, />San Antonio Missions<\/span><div style="font-size:9px;[^"]*"><span class="fav-text" style="color:#9aa39d">DOUBLE-A SEASON<\/span><\/div><span class="fav-text fav-slash"[^>]*>\.270\/\.329\/\.363<\/span>/);
  // The school line only for another school's player; never the fan's own school.
  // ... right under the team (Pete, Dec 2 2026 markup).
  assert.match(html, />Chicago Cubs<\/span><div class="fav-school" style="[^"]*">Mount Lebanon \(Pittsburgh, PA\)<\/div><div style="font-size:9px;/);
  assert.doesNotMatch(html, /Home School \(Town, AZ\)/);
  assert.match(html, />SEASON - Batters: AVG\/OBP\/SLG;&nbsp; Pitchers: ERA\/WHIP\/FIP</);
  // The plain-text part carries the school too.
  assert.match(renderFinishedEdition(facts).text, /1-4 \| 2B, K\n\.280\/\.372\/\.570\nMount Lebanon \(Pittsburgh, PA\)/);
  // A player who also belongs to the home school (one person, many schools) gets no school line.
  facts.links = { ...facts.links, homePlayers: [String(facts.rows.daily_stat_lines[0].yatid)] };
  assert.doesNotMatch(renderFinishedEdition(facts).html, /class="fav-school"/);
});

test('the scoreboard: home game first, then the 7 closest schools\' games, nearest first, none twice (Pete, Nov 25 2026)', () => {
  const facts = fixture();
  const g = (game_id: number, home_hsid: number, away_hsid: number, region = 7, runs = 0) => ({
    stats_date: '2026-03-25', season_key: '2027', region, game_id, week: 1, home_hsid, away_hsid,
    home_label: 'Home ' + home_hsid, away_label: 'Away ' + away_hsid, home_innings: [String(runs)], away_innings: ['0'], home_runs: runs, away_runs: 0, through_inning: 1, is_final: false });
  // Neighbors nearest first: 23, 9655, 13562 (who plays 9655), 1450 (another region), 999 (no game today).
  facts.selection.nearby = [23, 9655, 13562, 1450, 999];
  facts.rows.daily_game_scores.push(g(601, 23, 8001), g(602, 9655, 13562), g(603, 1450, 8003, 2), g(604, 8004, 8005, 7, 9));
  const keys = (renderFinishedEdition(facts).rowKeys.daily_game_scores as Array<{ key: unknown[] }>).map(k => k.key[3]);
  assert.deepEqual(keys, [501, 601, 602, 603], 'home, then 23, then 9655 v 13562 once, then 1450; the high-scoring stranger is not shown');
});

test('the Gazette shows the school\'s banner and its final board of the week (Pete, Nov 25 2026: Week 4 TEST 2 proof)', () => {
  const facts = fixture();
  facts.ready = { ...facts.ready, cadence: 'weekly', period_start: '2026-03-23', period_end: '2026-03-29', cutoff_at: '2026-03-30T11:00:00Z', week: 1,
    row_counts: { weekly_player_lines: 0, weekly_box_scores: 1 } };
  facts.rows.daily_stat_lines = []; facts.rows.daily_game_stories = []; facts.rows.daily_game_scores = [];
  facts.presentation = { baseUrl: 'https://hamilton.az.yatstats.com/', schoolLocation: 'Chandler, AZ' };
  facts.rows.weekly_player_lines = [];
  facts.rows.weekly_box_scores = [{ period_start: '2026-03-23', season_key: '2027', region: 7, game_id: 385, home_hsid: 5004, away_hsid: 7,
    home_name: 'Hamilton', away_name: 'Other School', home_runs: 3, away_runs: 4, home_batting: {}, away_batting: {}, home_pitching: {}, away_pitching: {},
    home_story: { title: 'Hamilton falls to Other School, 4-3.', paragraphs: ['Leading the way for the Huskies: nobody yet.'] }, away_story: { title: 'x', paragraphs: [] } }];
  const saved = { banner: process.env.NEWSLETTER_GAZETTE_BANNER_BASE, board: process.env.NEWSLETTER_BOARD_IMAGE_BASE, madness: process.env.NEWSLETTER_BRACKET_MADNESS_BASE, leaders: process.env.NEWSLETTER_RUNS_LEADERBOARD_BASE };
  process.env.NEWSLETTER_GAZETTE_BANNER_BASE = 'https://img.example.invalid/nl/gazette/banner/';
  process.env.NEWSLETTER_BOARD_IMAGE_BASE = 'https://img.example.invalid/nl/digest';
  try {
    const html = renderFinishedEdition(facts,{gazetteEditionBannerReady:true}).html;
    const banner = html.indexOf('src="https://img.example.invalid/nl/gazette/banner/masthead-v5/2026-03-23/2026-03-30/5004.png"');
    for (const options of [{}, {gazetteEditionBannerReady:false}]) {
      const oldProof=renderFinishedEdition(facts,options).html;
      assert.match(oldProof,/class="gazette-masthead" aria-label="YAT\?STATS Gazette"/);
      assert.doesNotMatch(oldProof,/gazette\/banner\/5004\.png|gazette\/banner\/masthead-v5\//);
    }
    const board = html.indexOf('src="https://img.example.invalid/nl/digest/2026-03-29/5004.png"');
    assert.ok(banner >= 0 && banner < html.indexOf('>BATTERS<'), 'banner immediately precedes stats');
    assert.doesNotMatch(html,/class="gazette-school"|border-top:5px solid #19583f|YAT-A-BOY/);
    assert.match(html,/class="gazette-masthead"[^>]*alt="YAT\?STATS Gazette[^>]*HAMILTON[^>]*\(Chandler, AZ\)/);
    // The article, its close (promo, sponsor, See you online!), then the local board (Pete, Nov 29 2026).
    assert.ok(html.indexOf('Leading the way') < html.indexOf('See you online!') && html.indexOf('See you online!') < board, 'board after Hamilton\'s Week and its close');
    assert.doesNotMatch(html, /Bracket Madness/);
    // Bracket Madness (Pete, Nov 29 2026): one board per region, the fan's own region (7) first,
    // drawn for the school, then the other 7 in order; the edition closes with See you online!
    process.env.NEWSLETTER_BRACKET_MADNESS_BASE = 'https://img.example.invalid/nl/gazette/bracket';
    const withMadness = renderFinishedEdition(facts).html;
    // Regions in order 1 to 8 (Pete, Nov 29 2026); the fan's own region (7) is drawn for the school.
    const at = ['Bracket Madness<br>Around the Country', ...[1, 2, 3, 4, 5, 6].map(r => `/bracket/2026-03-29/region-${r}.png`), '/bracket/2026-03-29/5004.png', '/bracket/2026-03-29/region-8.png']
      .map(piece => withMadness.indexOf(piece));
    assert.ok(at.every((k, i) => k > board && (i === 0 || k > at[i - 1])), 'Bracket Madness order: ' + at);
    assert.doesNotMatch(withMadness, /region-7\.png|pair-|Season-Long Tournament/);
    // It Ain't Over: the Total Runs Leaderboards after Bracket Madness, the fan's pair first.
    process.env.NEWSLETTER_RUNS_LEADERBOARD_BASE = 'https://img.example.invalid/nl/gazette/leaders';
    const withLeaders = renderFinishedEdition(facts, { baseUrl: 'https://hamilton.az.yatstats.com/' }).html;
    // Two regions per leaderboard, 1-2 to 7-8 (the fan's pair, 7-8, drawn for the school), with Connect, Contribute and Remember between them.
    const lat = ['Bracket Madness<br>Around the Country', "IT AIN&#39;T OVER UNTIL IT&#39;S OVER!", 'TOTAL RUNS THROUGH MARCH 29', '/leaders/2026-03-29/pair-1-2.png', 'A Field That Will Forever Connect Generations',
      '/leaders/2026-03-29/pair-3-4.png', 'How to Contribute a Photo', '/leaders/2026-03-29/pair-5-6.png', 'The 2017 State Championship Team', '/leaders/2026-03-29/5004.png']
      .map(piece => withLeaders.indexOf(piece));
    assert.ok(lat.every((k, i) => k >= 0 && (i === 0 || k > lat[i - 1])), 'leaderboard order: ' + lat);
    assert.doesNotMatch(withLeaders, /Knocked-out schools/);
    // Pete's stories (Nov 30 2026): pictures from the school's own site; never a placeholder.
    assert.match(withLeaders, /src="https:\/\/hamilton\.az\.yatstats\.com\/img\/newsletter\/features\/hamilton-connect-coach-woods\.jpg"/);
    assert.match(withLeaders, /src="https:\/\/hamilton\.az\.yatstats\.com\/img\/newsletter\/features\/contribute-photo\/step-8\.jpg"/);
    assert.doesNotMatch(withLeaders, /placeholder/);
  } finally {
    for (const [k, v] of [['NEWSLETTER_GAZETTE_BANNER_BASE', saved.banner], ['NEWSLETTER_BOARD_IMAGE_BASE', saved.board], ['NEWSLETTER_BRACKET_MADNESS_BASE', saved.madness], ['NEWSLETTER_RUNS_LEADERBOARD_BASE', saved.leaders]] as const) if (v == null) delete process.env[k]; else process.env[k] = v;
  }
});

test('Bracket Madness picks the home game, then upsets biggest first, then the best seeds, up to 8 (Pete, Nov 25 2026)', () => {
  const g = (game_id: number, home_seed: number, away_seed: number, winner: 'home' | 'away', home_hsid = 1000 + game_id, away_hsid = 2000 + game_id) =>
    ({ game_id, home_seed, away_seed, home_hsid, away_hsid, winner_hsid: winner === 'home' ? home_hsid : away_hsid });
  const rows = [g(1, 1, 128, 'home'), g(2, 64, 65, 'away'), g(3, 2, 127, 'away'), g(4, 8, 121, 'away', 5004), g(5, 30, 99, 'home'),
    ...Array.from({ length: 8 }, (_, i) => g(10 + i, 3 + i, 120 - i, 'home'))];
  assert.deepEqual(bracketMadnessGames(rows, 5004).map(r => r.game_id), [4, 3, 2, 1, 10, 11, 12, 13]);
  assert.deepEqual(bracketMadnessGames(rows, null).map(r => r.game_id), [3, 4, 2, 1, 10, 11, 12, 13]);
});

test('Total Runs Leaderboard: site order, shared places, top 10 plus the home school, and a line for the rest', () => {
  const runs = [30, 25, 25, 20, 19, 18, 17, 16, 15, 14, 14, 13, 12, 12, 12, 5, 1];
  const stands = runs.map((rf, i) => ({ hsid: 100 + i, region: 3, seed: i + 1, rf, ra: 0, w: 0 }));
  stands.push({ hsid: 999, region: 4, seed: 1, rf: 99, ra: 0, w: 0 });
  const plain = regionLeaders(stands, 3, null);
  assert.deepEqual(plain.rows.map(r => r.place), [1, 2, 2, 4, 5, 6, 7, 8, 9, 10]);
  assert.equal(plain.summary, '1 team with 14 runs; 1 team with 13 runs; 5 more teams');
  const home = regionLeaders(stands, 3, 115);
  assert.equal(home.rows.length, 11);
  assert.deepEqual([home.rows[10].hsid, home.rows[10].place], [115, 16]);
  assert.equal(home.summary, '1 team with 14 runs; 1 team with 13 runs; 4 more teams');
});


test('rehearsal reads the exact same live preference query on each new edition; copied QA favorites never participate', async()=>{
  const saved=fixture(), live=fixture();
  saved.recipient.email='wrong@example.invalid'; saved.selection.favorites=['YAT000099'];
  saved.rows.daily_stat_lines.push({stats_date:request.date,stat_line_id:'2',yatid:'YAT000002',line:'Second favorite played',sort_key:'b'});
  live.recipient={...live.recipient,plan:'superfan',is_superfan:true};
  const qa=database(saved), prod=database(live);
  const load=(r: Parameters<typeof readNewsletterPreferences>[1])=>readNewsletterPreferences(prod,r);
  const first=await readFinishedEdition(qa,request,load);
  assert.equal(first.recipient.is_superfan,true);
  assert.deepEqual(first.selection.favorites,['YAT000001']);
  assert.deepEqual(first.rows.daily_stat_lines.map(r=>r.yatid),['YAT000001']);
  live.selection.favorites=['YAT000002'];
  const second=await readFinishedEdition(qa,request,load);
  assert.deepEqual(second.selection.favorites,['YAT000002']);
  assert.deepEqual(second.rows.daily_stat_lines.map(r=>r.yatid),['YAT000002']);
  assert.equal(prod.queries.filter(q=>q.includes('newsletter_favorites')).length,2);
  assert.ok(!qa.queries.some(q=>/newsletter_recipients|newsletter_favorites|user_scoreboard_schools/.test(q)));
  assert.deepEqual(saved.selection.favorites,['YAT000099']);
  await assert.rejects(readFinishedEdition(qa,request,async()=>{throw Error('live unavailable')}),/live unavailable/);
  await assert.rejects(readFinishedEdition(qa,request,async()=>({recipient:{...live.recipient,email:'wrong@example.invalid'},favorites:[],picks:[]})),/does not match/);
});

test('live weekly review selects updated favorites from the same production query, without QA fallback',async()=>{
  const saved=fixture(), live=fixture();
  saved.ready={...saved.ready,cadence:'weekly',period_start:'2026-03-23',period_end:'2026-03-29',cutoff_at:'2026-03-30T11:00:00Z',row_counts:{weekly_player_lines:0,weekly_box_scores:0}};
  saved.rows.weekly_player_totals=[{yatid:'YAT000002'}];
  live.selection.favorites=['YAT000002'];
  live.recipient={...live.recipient,is_superfan:true};
  const qa=database(saved),prod=database(live);
  const weekly=await readFinishedEdition(qa,{...request,cadence:'weekly',date:'2026-03-23'},r=>readNewsletterPreferences(prod,r));
  assert.deepEqual(weekly.selection.favorites,['YAT000002']);
  assert.deepEqual(weekly.rows.weekly_player_totals,[{yatid:'YAT000002'}]);
  assert.ok(!qa.queries.some(q=>/newsletter_recipients|newsletter_favorites|user_scoreboard_schools/.test(q)));
});


test('duplicate email resolves one edition with all account favorites and highest current entitlement', async () => {
  const facts = fixture();
  const fan = {...facts.recipient, firebase_uid:'fan-a', email:' FIXTURE@example.invalid ', home_hsid:7};
  const superfan = {...facts.recipient, firebase_uid:'fan-b', plan:'superfan', is_superfan:true};
  const accounts = [fan,superfan];
  const base = database(facts);
  const db = {query: async (sql:string, values:any[]=[]) => {
    if(sql.includes(' FROM newsletter_recipients ')) { assert.deepEqual(values,['fixture@example.invalid']); return {rows:accounts}; }
    if(sql.includes(' FROM newsletter_favorites ')) { assert.deepEqual([...values[0]].sort(),['fan-a','fan-b']);return {rows:[{yatid:'YAT000001'},{yatid:'YAT000002'},{yatid:'YAT000001'}]};}
    if(sql.includes(' FROM user_scoreboard_schools ')) { assert.deepEqual(values,['fan-b']);return {rows:[]}; }
    return base.query(sql,values);
  }};
  facts.rows.daily_stat_lines.push({stats_date:request.date,stat_line_id:'2',yatid:'YAT000002',line:'Second account favorite',sort_key:'b'});
  for(const firebaseUid of [undefined,'fan-a','fan-b']) {
    const edition = await readFinishedEdition(db,{...request,email:' FIXTURE@EXAMPLE.INVALID ',firebaseUid});
    assert.equal(edition.recipient.firebase_uid,'fan-b');
    assert.equal(edition.recipient.home_hsid,5004);
    assert.equal(edition.recipient.plan,'superfan');
    assert.equal(edition.recipient.is_superfan,true);
    assert.deepEqual(edition.selection.favorites,['YAT000001','YAT000002']);
    assert.equal(edition.rows.daily_stat_lines.length,2);
    accounts.reverse();
  }
  await assert.rejects(readNewsletterPreferences(db,{...request,firebaseUid:'unrelated'}),/does not belong/);
  const weekly=await readNewsletterPreferences(db,{...request,cadence:'weekly'});
  assert.deepEqual(weekly.favorites,['YAT000001','YAT000002']);
  assert.equal(weekly.recipient.is_superfan,true);
});

test('Connect and Contribute go to every fan; Remember only to its own school (Pete, Nov 30 2026)', async () => {
  const { gazetteFeatures } = await import('./gazetteFeatures');
  const other = gazetteFeatures(1450), ham = gazetteFeatures(5004);
  assert.equal(other.connect?.title, 'A Field That Will Forever Connect Generations');
  assert.equal(other.contribute?.title, 'How to Contribute a Photo');
  assert.equal(other.remember, undefined);
  assert.equal(ham.remember?.title, 'The 2017 State Championship Team');
});

// Pete, Dec 1 2026: a school without its own announcement gets the default program card,
// linked to its ACTIVE ALUMNI NEWS page (the school's address + #sec-news).
test('the default program card links to the school\'s Active Alumni News page', () => {
  const facts = fixture();
  facts.recipient = { ...facts.recipient, home_hsid: 2623, home_school_name: 'Dobson — Mesa, AZ' };
  facts.rows.daily_game_stories = []; facts.rows.daily_game_scores = [];
  const html = renderFinishedEdition(facts, { baseUrl: 'https://dobson.az.yatstats.com/' }).html;
  assert.match(html, /<a href="https:\/\/dobson\.az\.yatstats\.com\/[^"#]*#sec-news"[^>]*><img src="[^"]*2623-dd-left\.png"/);
  assert.match(html, /See Active Alumni News\./);
  assert.doesNotMatch(html, /teamSearch=C2623/);
});

test('December 4: current-level slash line is displayed first and weekly transactions use dated rows',()=>{
  const facts=fixture();
  facts.rows.daily_stat_lines=[{...facts.rows.daily_stat_lines[0],player_name:'Nolan Gorman',team_name:'Memphis Redbirds',level:'TRIPLE-A',line:'2-4\nMLB|.184/.272/.308\nTRIPLE-A|.182/.328/.430'}];
  facts.rows.newsletter_transactions=[{effective_date:'2026-03-23',transaction_type:'Optioned',description:'Earlier move.'},{effective_date:'2026-03-25',transaction_type:'Recalled',description:'Latest move.'}];
  const result=renderFinishedEdition(facts);
  const current=result.html.indexOf('TRIPLE-A SEASON'), prior=result.html.indexOf('MLB SEASON');
  assert.ok(current >= 0 && prior > current, 'both saved season lines must be present, current level first');
  assert.match(result.html,/>DATE<\/td><td[^>]*>TRANSACTION<\/td>/);
  assert.match(result.html,/>Mar 23<\/td><td[^>]*>Earlier move\./);
  assert.match(result.html,/>Mar 25<\/td><td[^>]*>Latest move\./);
  assert.match(result.html,/white-space:nowrap;color:#f5c842">CONNECT\. CONTRIBUTE\. REMEMBER\./);
});
