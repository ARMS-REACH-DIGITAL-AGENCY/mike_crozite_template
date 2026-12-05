import { toSlugFromDisplay } from '@/lib/slug';
import { OFFICIAL_LEVELS } from '../officialLevels';
/**
 * The Gazette's three feature stories (Pete, Nov 30 2026), word for word as Pete wrote them.
 * Connect and Contribute are national: every fan gets them (Connect is about a player on the
 * platform connecting with his community, wherever he's from). Remember is the school's own:
 * only schools with a Remember story get one (Hamilton today); the others show no block.
 * Pictures live in public/img/newsletter/features and are served by the school's own site.
 */
export type FeatureStory = {
  /** Its address on the blog: blog.yatstats.com/<section>/<slug> (Pete, Nov 30 2026). */
  slug: string;
  kicker?: string; title: string; byline?: string;
  /** Optional search-result copy; never changes the editorial headline or newsletter. */
  seoTitle?: string;
  seoDescription?: string;
  /** Existing representative artwork used only for social sharing and search. */
  socialImage?: string;
  image?: { path: string; alt: string };
  /** Magazine style (Pete, Nov 30 2026): the picture sits smaller inside the story, beside the text,
   * after this many paragraphs, instead of across the top. */
  inset?: number;
  paragraphs: string[];
  /** Illustrated steps, two pictures to a row. */
  steps?: { title: string; text: string; images: { path: string; caption: string }[]; formula?: string }[];
  closing?: string[];
  /** Where the story's link and button go (Pete, Dec 1 2026), resolved by featureHref():
   * 'school': the fan's own school site; 'hamilton': hamilton.az.yatstats.com (a national story's home);
   * 'alltime': the fan's school's All-Time Next-Level List; 'contribute': its Connect & Contribute page;
   * 'woods': Coach Mike Woods' profile. */
  link?: { label: string; href: FeatureHref; hash?: string; team?: string };
  button?: { label: string; href: FeatureHref };
  /** More links under the story (the tournament page: the full rules, the sweepstakes rules). */
  links?: { label: string; url: string }[];
  /** The Daily Digest's picture when the story has none of its own. */
  digestImage?: { path: string; caption: string };
  /** A list of players, each linked to his profile (Pete, Dec 1 2026: the 2017 champions who
   * played at the next level). site: the school site his profile is on. */
  roster?: { heading: string; site: string; hsid: number; players: { name: string; yatid: string; level: string }[] };
  /** A video the story's picture opens, with a play caption under it (Pete, Dec 1 2026). */
  video?: { url: string; label: string };
};
export type FeatureHref = 'school' | 'hamilton' | 'alltime' | 'contribute' | 'woods';
export type FeatureSet = { connect?: FeatureStory; contribute?: FeatureStory; remember?: FeatureStory };

const P = 'img/newsletter/features/';
const STEP = (n: number, caption: string) => ({ path: `${P}contribute-photo/step-${n}.jpg`, caption });

const CONTRIBUTE_PHOTO: FeatureStory = {
  slug: 'photo',
  seoTitle: 'How to Contribute a High School Baseball Photo',
  seoDescription: 'Learn how to upload a high school baseball photo, select a player, crop the image and submit it through the YAT?STATS Connect & Contribute Portal.' ,
  kicker: 'YAT?STATS NEWS / HOW TO CONTRIBUTE', title: 'How to Contribute a Photo',
  paragraphs: ['Every player has a story. Your photographs help preserve it. Here is how to contribute a high school photo using the Connect & Contribute Portal.'],
  steps: [
    { title: 'Get started', text: "Open the menu in the upper-left corner of your school's YAT?STATS hub. Select CONNECT & CONTRIBUTE PORTAL, then choose the type of photo you want to contribute. In this example, we select HIGH SCHOOL PHOTO.",
      images: [STEP(1, 'Open the menu and select Connect & Contribute Portal.'), STEP(2, 'Select the type of photo to contribute.')] },
    { title: '1 · Upload your photo', text: 'Tap UPLOAD + and choose a photograph from your phone or computer.',
      images: [STEP(3, 'Tap UPLOAD + in the Photo Contribution drawer.'), STEP(4, 'Choose a photograph from your device.')] },
    { title: '2 · Select the player', text: 'Search by player name, high school or current team. Select the correct player from the results. If more than one player has the same name, check the school before selecting.',
      images: [STEP(5, 'Search for and select the correct player.')] },
    { title: '3 · Verify position', text: 'Drag the photograph into position and use the zoom slider to adjust the framing. The frame shows exactly what will appear on the site.',
      images: [STEP(6, 'Drag and zoom the photograph to position it.')] },
    { title: '4 · Approve & submit', text: 'Review the finished preview to see how your photograph will look on the player card. Confirm the placement by checking Looks right. This is where my photo goes. Tap SUBMIT. If you are not signed in, sign in or register when prompted. Each photograph is checked automatically; most go live right away.',
      images: [STEP(7, 'Review the finished player card before approving.'), STEP(8, 'Check the approval box, then tap SUBMIT.')] },
  ],
  closing: ['Help complete their baseball journey, one photograph at a time.', 'CONNECT. CONTRIBUTE. REMEMBER.'],
  // Pete, Dec 1 2026: to the school's Connect & Contribute page.
  button: { label: 'Start contributing', href: 'contribute' },
  digestImage: { path: `${P}contribute-photo-thumb.jpg`, caption: 'The finished player card, ready to approve.' },
};

// Connect, national (Pete, Nov 30 2026: this one happens to be Hamilton's Coach Woods).
const CONNECT: FeatureStory = {
    slug: 'woods',
    seoTitle: 'Coach Mike Woods and Hamilton High School Baseball',
    seoDescription: 'Celebrate Coach Mike Woods and the Hamilton Huskies baseball community in Chandler, Arizona, ahead of the December 12, 2026 field dedication and alumni game.',
    kicker: 'YAT?STATS NEWS | Hamilton, Arizona', title: 'A Field That Will Forever Connect Generations',
    image: { path: `${P}hamilton-connect-coach-woods.jpg`, alt: 'Mike Woods, Head Coach, Hamilton Huskies' },
    inset: 1,
    paragraphs: [
      'For 28 seasons, Coach Mike Woods built something far greater than a championship baseball program. He built a community.',
      'While ten state championships will forever be part of his remarkable legacy, perhaps his greatest accomplishment was his ability to connect people — and keep them connected long after their playing days ended.',
      'Through baseball, Woods brought together generations of players, parents, coaches and families who shared a common bond. His commitment to maintaining relationships with former players serves as a powerful reminder of the importance of staying connected to the people and places that helped shape our lives.',
      'On December 12, 2026, the Hamilton baseball community will come together to honor that legacy with the dedication of its baseball field in his name, followed by the annual alumni game.',
      'Players may move away, pursue careers, raise families and begin new chapters in their lives. But there will always be something special about coming home.',
      'Coach Woods understood that.',
      'And now, the field bearing his name will forever serve as a place where generations of Huskies can reconnect, share their stories and remember where it all began.',
      "Help us celebrate Coach Woods' legacy. Share your favorite photograph, story or memory with the Hamilton baseball community at hamilton.az.yatstats.com.",
    ],
    closing: ['CONNECT. CONTRIBUTE. REMEMBER.', 'YAT?STATS NEWS — Beyond the Game. Behind the Stats.'],
    link: { label: 'hamilton.az.yatstats.com →', href: 'hamilton' },
    // Pete, Dec 1 2026: the story's button goes to Coach Woods' profile.
    button: { label: "See Coach Woods' profile", href: 'woods' },
};

// Remember, per school.
const REMEMBER: Record<number, FeatureStory> = {
  5004: {
    slug: 'hamilton-2017-state-champions',
    seoTitle: 'Hamilton Huskies Baseball: 2017 State Championship Team',
    seoDescription: 'Remember the 2017 Hamilton Huskies state baseball champions and explore the 23 players who went on to college or professional baseball.' ,
    kicker: 'YAT?STATS NEWS | Hamilton, Arizona', title: 'The 2017 State Championship Team',
    image: { path: `${P}hamilton-remember-2017-state-champions.jpg`, alt: 'Hamilton Huskies, 2017 State Champions' },
    paragraphs: ['23 Players who played on that team went on to play at the next level.'],
    // The 23 (Pete, Dec 1 2026): the same players the site's 2017 team filter shows (on the 2017
    // varsity roster, played past high school, coaches not counted), highest level first.
    roster: { heading: 'They played at the next level', site: 'https://hamilton.az.yatstats.com/', hsid: 5004, players: [
      { name: 'Dom Hamel', yatid: 'YAT110830', level: 'MLB' },
      { name: 'Drew Swift', yatid: 'YAT103290', level: 'TRIPLE-A' },
      { name: 'Shane Murphy', yatid: 'YAT109588', level: 'TRIPLE-A' },
      { name: 'J.D. McLaughlin', yatid: 'YAT113675', level: 'TRIPLE-A' },
      { name: 'Nick Brueser', yatid: 'YAT101844', level: 'SINGLE-A' },
      { name: 'Cole Bellinger', yatid: 'YAT100884', level: 'SINGLE-A' },
      { name: 'Chaz DeLuca', yatid: 'YAT113192', level: 'NCAA-D1' },
      { name: 'Brayden Merritt', yatid: 'YAT104628', level: 'NCAA-D1' },
      { name: 'Colton Snelling', yatid: 'YAT101548', level: 'NCAA-D1' },
      { name: 'Britt Graham', yatid: 'YAT109043', level: 'NCAA-D1' },
      { name: 'Trey Goodrich', yatid: 'YAT000008', level: 'NCAA-D1' },
      { name: 'Kyle Hasler', yatid: 'YAT110490', level: 'NCAA-D1' },
      { name: 'Michael Brueser', yatid: 'YAT116028', level: 'NCAA-D1' },
      { name: 'Andrey Arnette', yatid: 'YAT000033', level: 'NCAA-D2' },
      { name: 'Dustin Bermudez', yatid: 'YAT123904', level: 'NCAA-D2' },
      { name: 'Ryan Turner', yatid: 'YAT141432', level: 'NAIA' },
      { name: 'Ricky Ramsdell', yatid: 'YAT000011', level: 'NJCAA' },
      { name: 'Ryan Luse', yatid: 'YAT000012', level: 'NJCAA' },
      { name: 'Zach Montero', yatid: 'YAT000035', level: 'NJCAA' },
      { name: 'Seth Sas', yatid: 'YAT000034', level: 'NJCAA' },
      { name: 'Hayden Baker', yatid: 'YAT105909', level: 'NJCAA' },
      { name: 'Jacob Thiele', yatid: 'YAT000031', level: 'NJCAA' },
      { name: 'Jose Valenzuela', yatid: 'YAT000009', level: 'NJCAA' },
    ] },
    // The last out (Pete's corrected link, Dec 1 2026): the team picture opens it.
    video: { url: 'https://youtu.be/q6MKuGiOEGw', label: 'Watch the last out: 2017 Hamilton v Pinnacle State Championship Game' },
    link: { label: "See the 2017 team on Hamilton's All-Time Next-Level List →", href: 'alltime', team: '2017' },
  },
};

/** Career-high labels are different from current assignments. The approved
 * 23-member roster is editorial membership; only its levels refresh. The
 * embedded levels are verified career-high fallbacks for legacy/manual cards
 * that do not yet have highest_level_label, and for older archived editions.
 */
export type RememberCareerHigh = { yatid: string; highest_level_label: unknown };
const careerLevels: readonly string[] = OFFICIAL_LEVELS.filter(l=>l !== 'HIGH SCHOOL');
export function withRememberCareerHighs(story: FeatureStory, rows: readonly RememberCareerHigh[] = []): FeatureStory {
  if (!story.roster) return story;
  const known = new Map<string,string>();
  for (const row of rows) {
    const label=String(row.highest_level_label ?? '').trim().toUpperCase();
    if (careerLevels.includes(label)) known.set(row.yatid,label);
  }
  const rank=(level:string)=>{const i=careerLevels.indexOf(level);return i<0?careerLevels.length:i;};
  const players=story.roster.players.map(p=>({...p,level:known.get(p.yatid)||p.level})).sort((a,b)=>rank(a.level)-rank(b.level));
  return {...story,roster:{...story.roster,players}};
}
export async function readRememberCareerHighs(db:{query(sql:string,values?:any[]):Promise<{rows:Record<string,any>[]}>},story?:FeatureStory):Promise<RememberCareerHigh[]> {
  const ids=story?.roster?.players.map(p=>p.yatid)||[];
  if(!ids.length)return [];
  const {rows}=await db.query(`SELECT DISTINCT ON (f.yatid) f.yatid,f.highest_level_label
    FROM public.flip_card_front_stage f WHERE f.yatid=ANY($1::text[])
    ORDER BY f.yatid,f.stage_updated_at DESC NULLS LAST,f.hsid`,[ids]);
  return rows.map(r=>({yatid:String(r.yatid),highest_level_label:r.highest_level_label}));
}

/** Coach Mike Woods' profile (Pete, Dec 1 2026). */
export const WOODS_PROFILE = 'https://hamilton.az.yatstats.com/5004/player/YAT000072/mike-woods';
/** A feature link's address; school: the fan's school's saved address, ending in '/'. */
export function featureHref(href: FeatureHref, school: string, hash?: string, team?: string): string {
  // team: the All-Time list with one varsity team's filter on (?team=2017), as the site shares it.
  const u = href === 'hamilton' ? 'https://hamilton.az.yatstats.com/' : href === 'woods' ? WOODS_PROFILE
    : href === 'alltime' ? (team ? `${school}?team=${encodeURIComponent(team)}#sec-alltime` : `${school}?view=alltime#sec-alltime`)
    : href === 'contribute' ? `${school}connect-contribute` : school;
  return hash && !u.includes('#') ? `${u}#${hash}` : u;
}
/**
 * Every school's Remember story until it has its own (Pete, Nov 30 2026: "a default remember...
 * link right to the all-time list... generic"). The words are a draft for Pete.
 */
export function defaultRemember(schoolName: string): FeatureStory {
  return { slug: 'next-level', kicker: 'YAT?STATS NEWS', title: 'All-Time Next-Level List',
    paragraphs: [],
    link: { label: `View ${schoolName}'s All-Time Next-Level List →`, href: 'alltime' } };
}

export function gazetteFeatures(hsid: number): FeatureSet {
  return { connect: CONNECT, contribute: CONTRIBUTE_PHOTO, remember: REMEMBER[hsid] };
}

/**
 * The stories live online, on the blog (Pete, Nov 30 2026: "if we kept these Connect and Contribute
 * stories online, like blog.yatstats.com/connect/woods, then the Digest can just include links to
 * those blog posts. That was the original idea."). The Gazette prints them in full; the Digest links.
 */
export type FeatureSection = 'connect' | 'contribute' | 'remember' | 'tournament';

// The READ MORE page behind the newsletters' setup line (Pete, Nov 30 2026, his words; only
// "wins concurrently with with" corrected to "runs concurrently with"). The scoring is worded from
// the site's rules drawer (src/components/bracket/BracketRules.tsx).
export const TOURNAMENT: FeatureStory = {
  slug: 'how-it-works',
  socialImage: 'img/world-series-trophy-cta.png',
  seoTitle: 'How the YAT?STATS Alumni Fantasy Baseball Tournament Works',
  seoDescription: 'Learn how 1,024 high school alumni fantasy baseball teams compete in a season-long tournament using real-world player statistics, OPS+ and FIP-.' ,
  kicker: 'YAT?STATS Alumni Fantasy Bracket Tournament',
  title: 'A Season-Long, 10-Round Tournament That Culminates With a Bang',
  paragraphs: [
    'Only 1 of the 1,024 alumni fantasy rosters will go undefeated for 10 Rounds (rounds last 3 weeks in real time, which equals 3 games in fantasy time).',
    "But you shouldn't fret if your team is eliminated from bracket play. A second season-long contest runs concurrently with single-elimination bracket play. The 1,024 teams have been broken up into 8 regions of 128 teams. The one team from each region with the most total runs scored after the 10 rounds have been completed will play in an 8-team single-elimination bracket, with that winner playing the bracket winner in the Inaugural YAT?STATS Alumni Fantasy World Series.",
  ],
  // How alumni fantasy runs are determined (Pete, Nov 30 2026, his words; typos corrected and the
  // 9th-inning sentence completed). Facts checked against src/components/bracket/BracketRules.tsx.
  steps: [
    { title: 'How alumni fantasy runs are determined', images: [], text: "Runs are awarded to an alumni fantasy roster based on each school's active alumni's real-world game results and how they compare to another high school's active alumni's results." },
    { title: '', images: [], text: 'Because roster sizes can vary, we decided to use an offensive and a defensive indicator that uses averages as they relate to the level the player plays at.' },
    { title: '', images: [], text: 'So position players are judged on their daily (innings 1–7) and weekly (inning 8) OPS+. The higher the better. League average is 100.',
      formula: 'OPS+ = 100 × (OBP ÷ league OBP + SLG ÷ league SLG − 1)' },
    { title: '', images: [], text: "Pitchers, on the other hand, are looking for the lowest possible number. A league-average FIP- is 100. The statistic measures a pitcher's performance independent of his team's defensive play. The lower the better.",
      formula: "FIP- = 100 × FIP ÷ league FIP\nFIP = (13 × HR + 3 × (BB + HBP) − 2 × K) ÷ IP + the level's FIP constant" },
    { title: '', images: [], text: 'Each alumni fantasy pitching staff as a whole is compared to its fantasy competitor using its cumulative FIP-, weighted by outs recorded at each level.' },
    { title: '', images: [], text: "If this is sounding complicated, just think of it this way. Each day (which equates to one fantasy inning) has an offensive and a defensive run up for grabs. Any team whose pitching and hitting stats are better than its opponent's is awarded 2 runs that inning. Teams can each earn 1 run, or there's even a possibility that neither team is eligible to receive a run." },
    { title: '', images: [], text: "The 8th inning uses the same scoring rules, but based on the team's weekly average." },
    { title: '', images: [], text: "Only one run is awarded in the 9th inning. It goes to the fantasy team whose active alumni's real-life teams have the better weekly W-L record, regardless of whether the alumnus played or not." },
  ],
  links: [
    { label: 'Sweepstakes rules', url: 'https://blog.yatstats.com/sweepstakes-rules' },
  ],
  link: { label: 'Read full scoring and tiebreaker rules', href: 'school', hash: 'sec-fantasy' },
};
export const BLOG_BASE = 'https://blog.yatstats.com';
export function blogStories(): { section: FeatureSection; story: FeatureStory; hsid?: number }[] {
  return [
    { section: 'connect', story: CONNECT },
    { section: 'contribute', story: CONTRIBUTE_PHOTO },
    ...Object.entries(REMEMBER).map(([hsid, story]) => ({ section: 'remember' as const, story, hsid: Number(hsid) })),
    { section: 'tournament', story: TOURNAMENT },
  ];
}
export function blogStory(section: string, slug: string) {
  return blogStories().find(x => x.section === section && x.story.slug === slug);
}
/** The story's blog address; a school's own site rides along so its buttons go back there. */
export function blogUrl(section: FeatureSection, story: FeatureStory, school?: string): string {
  const url = new URL(`/${section}/${story.slug}`, BLOG_BASE);
  if (school) url.searchParams.set('school', school);
  return url.toString();
}

/** A roster player's profile: <school site>/<hsid>/player/<YAT ID>/<name-slug>, as the site links it. */
export function rosterPlayerUrl(roster: NonNullable<FeatureStory['roster']>, p: { name: string; yatid: string }): string {
  // The site's own slug rule (src/lib/slug.ts), so the link matches the profile's address.
  return `${roster.site.replace(/\/?$/, '/')}${roster.hsid}/player/${p.yatid}/${toSlugFromDisplay(p.name)}`;
}
