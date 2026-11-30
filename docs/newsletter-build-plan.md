# Newsletter build plan: pictures, stories and emails before 4 a.m.

Pete's decisions, Nov 30 2026. Read this before changing the newsletter jobs
(`src/app/api/cron/fan-daily-pilot`, `newsletter-banners`, `bracket-results`)
or the picture code (`src/lib/newsletter/newsletterImages*.ts`).

## Why

Today one job at 4:00 AM Arizona (`fan-daily-pilot`, a 5-minute limit) does
everything, one step after another: it scores the day, draws every school's
scoreboard picture, then sends every email. At season size (1,024 schools) the
drawing alone can pass 5 minutes, and then no email goes out. A picture that
fails is still linked from the email (a broken image).

## The rules

1. **Pictures that never change are drawn ahead, once.** These are the
   Gazette banner and the Digest masthead (Row 2: crest, CITY,ST, SCHOOL
   NAME, THE DAILY DIGEST REPORT).
   - Drawn when a fan signs up with a school that doesn't have them yet.
     That's hours or days before the fan's first email.
   - Redrawn only when the school's logo changes.
   - The 1,024 tournament schools are drawn ahead of the season. This writes
     to S3, so it needs Pete's OK to run.
   - No pre-drawing all 17,172 schools.
2. **A midnight preflight** (Arizona) checks that everything the next
   editions need is in S3: banners, mastheads, team logos and Daily Double
   cards. It draws whatever is missing. This replaces the 3:40 AM banner job.
3. **Emails are built in batches through the evening**, as soon as a score
   can't change. A fantasy game's day is certain when both of these are true:
   - no rostered player on either school's fantasy roster is missing stats
     for that day;
   - every college and professional team with a rostered player has
     finished all its games that day.

   As soon as a game is certain, its story is written and its scoreboard
   pictures are drawn. A school's board shows its own game plus its 7
   nearest schools' games, so the board is complete once all 8 are certain.
   Once a fan's whole edition is certain, the email is built and waits.
4. **Each picture and story carries a stamp of the numbers it was made
   from.** It is redone only if those numbers change, for example from the
   overnight INDY files or a stat correction in a live feed.
5. **At 4:00 AM the job only checks and sends.** It compares the stamps with
   the final numbers and redoes the few that changed. Any scoreboard picture
   still missing goes out as the same games in a plain table, never as a
   broken image.

## What "certain" can be checked against today

| Level | Schedule | Stats arrive | Certain when |
|---|---|---|---|
| MLB, TRIPLE-A, DOUBLE-A, HIGH-A, SINGLE-A, ROOKIE (and the Fall League) | MLB Stats API (`team_schedules`, every 10 min) | `player_game_logs`, every 10 min | His team's games are final |
| INDY | INDY schedule feed (`v_indy_team_schedule_feed`) | ALPB 2:25 AM, iScore 2:35 AM | Those files are in |
| NCAA-D1, NCAA-D2, NCAA-D3, NAIA, NJCAA, CCCAA, NWAC | PrestoSports API live feeds | PrestoSports API live feeds | His team's games are final in Presto's live feed |

College works exactly like MLB (Pete, Nov 30 2026): "ONCE A COLLEGE SCORE IS
FINAL WE WILL KNOW 99% OF THE TIME BECAUSE WE WILL HAVE ACCESS TO PRESTO'S API
LIVE FEEDS." A college game is certain as soon as Presto's live feed shows it
final and the player's line is in, the same evening, not at 4:00 AM. The
evening builder reads college finals from the Presto feeds once they are
connected (`docs/yat-key-transition.md`: the PrestoSports API goes live after
the YAT ID key transition). INTERNATIONAL has no live source named yet; ask
Pete.

## Not a source: The Baseball Cube (Pete, Nov 30 2026)

The bracket tournament's daily scores never rely on The Baseball Cube (TBC).
It is at most a backup, and even then what it gives us today is not enough:
each player's season totals as they stand at the end of the day. There are no
daily box scores, only a guess at a day's line from the change between two
daily files. Daily lines come from the live feeds: MLB Stats API, the INDY
feeds, and the PrestoSports API for college.

## Status

- 2026-11-30: plan agreed with Pete. PR #938 moves the masthead out of the
  4 a.m. job and into the ahead-of-time drawing with the banners. The signup
  trigger, the midnight preflight and the evening batches come in their own
  PR.
