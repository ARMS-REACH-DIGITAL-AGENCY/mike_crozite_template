# INDY daily game lines from iScore: findings and plan

Written Nov 30 2026 for Pete. Pete's priority call: "important that we identify
and plan a solution. However the implementation is lower on our priority list."
INDY seasons start late (below), so this waits behind the bracket and the
newsletters. Nothing here is wired into the bracket yet.

## Why it matters

The bracket scores each school from its alumni's daily lines in
`player_game_logs`. Only the MLB Stats API feed writes that table
(`src/lib/mlb/liveGameLogs.ts`). An alum playing INDY adds nothing to his
school's runs until INDY daily lines reach the bracket.

## What we found (Nov 30 2026)

1. **iScore already gives us every INDY game's full box score, free.**
   - The public endpoint is
     `api.microservices.iscoresports.com/api/public/games/<game>/boxScore/gzip`.
     It needs no key; iScore Central's own game viewer uses it.
   - The nightly job (`/api/cron/indy-iscore-ingest`, 2:35 AM Arizona,
     `src/lib/indyIscore.ts`) already calls it for six leagues: ALPB, AAPB, FL,
     CPL, DBL, SFCBL.
   - Checked on a real game (High Point Rockers vs Gastonia Ghost Peppers,
     Sep 13 2026, Final). Every player has his full game line:
     - batting: PA, AB, H, 2B, 3B, HR, R, RBI, BB, SO, SB...
     - pitching: OUTS_PITCHED, H, R, ER, BB, SO, HR, W, L, SV...
2. **The job saved no player lines because of a bug.**
   - The players are in `gameStatState.players`, an object keyed by the
     player's iScore ID. The old reader (`pickRows`) only looked for lists.
   - The test copy of the database had 639 ATLANTIC LEAGUE games and 0 rows in
     `indy_iscore_player_game_stats_raw`.
   - **Fixed Nov 30** (`src/lib/indyIscoreBoxScore.ts`, with a test built from
     the real box score). Each player's batting and pitching line is now saved
     to `indy_iscore_player_game_stats_raw`, one row per player per kind:
     - the game totals ("overall");
     - his iScore team ID and side;
     - his team's and the opponent's abbreviations;
     - the game's status as iScore gives it.
3. **The job pulls only the 15 most recent games per league per run.** On
   the test copy, only the ATLANTIC LEAGUE had games stored. Check the other
   five leagues' season settings before INDY opening day.
4. **The Baseball Cube is not a source** for daily lines (Pete): season
   totals only, a backup at most.

## When it matters: 2027 opening days

| League | First game | Source |
|---|---|---|
| ATLANTIC LEAGUE (ALPB) | **Tuesday, April 20, 2027.** Five clubs open at home; the other five hold home openers Friday, April 23. | atlanticleague.com, "ALPB Announces 2027 Championship Season Schedule"; liducks.com |
| AMERICAN ASSOCIATION | Mid-May (not confirmed: sources say May 7 and May 16) | aabaseball.com schedule post |
| FRONTIER LEAGUE | Not found yet | |

The bracket starts Monday, Feb 1 2027, so April 20 falls in week 12 (the last
week of Round 4). INDY lines must flow into the bracket before then.

## Permission (do before going live)

iScore's API page (http://api.iscoresports.com/) says: "If you plan to
commercialize anything written against the API, email us at
support@iscoresports.com."

**Precedent: PrestoSports said the same.** Pete settled it in conversations
with their VP. He explained that we don't resell their stats or post their
feeds for commercial use; we use the data to create a fantasy game whose
purpose is to grow local high school programs and their fan bases, and our
mission is to support high school baseball. The VP's answer, in Pete's words:
"as long as you find a creative way to cook it up differently, we should be
okay."

### Draft email for Pete to send (approved wording, Nov 30 2026)

> **To:** support@iscoresports.com
> **Subject:** YAT?STATS: use of iScore box scores for a high school baseball fantasy game
>
> Hi iScore team,
>
> I'm Pete with YAT?STATS (yatstats.com). We build free hubs for high school
> baseball programs. Each one follows a school's alumni as they play at the
> next level: college, independent and affiliated pro ball.
>
> In February 2027 we're launching a fantasy bracket tournament. High schools
> compete against each other using the real daily stats of their alumni. The
> goal is to grow local high school programs and their fan bases by giving
> their communities a reason to follow every former player, wherever he plays.
>
> Several of those alumni play in leagues scored with iScore (Atlantic League,
> American Association, Frontier League and others). We'd like to use the
> final box scores of those games, read-only, a few times a day. The data
> would primarily be used inside YAT?STATS: to score the fantasy games, update
> each player's card, and write our newsletters for each school. It would also
> go into the daily email our users receive, where each of their favorite
> players' stats appears as a daily line, linescore style.
>
> We won't resell your data or republish your full box scores or raw feeds,
> and we won't offer them to anyone else. What our users see is our own
> presentation: fantasy runs, standings, stories about local players, and the
> daily lines of the players they follow.
>
> Your API page asks that commercial use be described to you first, so here it
> is. Is this use OK with you? If there's a preferred way for us to access the
> data, or a cost, we'd like to hear it.
>
> Thank you,
> Pete
> YAT?STATS

## Remaining steps (lower priority, before April 20 2027)

1. **Permission:** send the email above, or talk to iScore the way Pete did
   with Presto.
2. **Pull every final game since the last run** for all six leagues, not the
   15 most recent. Check each league's 2027 season ID in the league settings.
3. **Attach each iScore player ID to a YAT ID** in `yat_registry_ids` (one
   outside number = one person). Unmatched players are listed for Pete, never
   guessed. The roster snapshots on branch
   `fix/indy-international-roster-feeds-20261129` (unmerged) can help match.
4. **Turn the saved raw lines into daily lines for the bracket,** in the same
   shape the MLB lines have. A game counts once iScore shows it final (see
   `docs/newsletter-build-plan.md`: emails are built through the evening as
   games become certain).
5. **Run the iScore pull several times an evening from May to September,**
   not only at 2:35 AM, so INDY innings post the same night.

## Open question for Pete

INTERNATIONAL: no feed for those leagues was found in the code. Is one
planned?
