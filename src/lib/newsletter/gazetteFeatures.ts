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
  image?: { path: string; alt: string };
  /** Magazine style (Pete, Nov 30 2026): the picture sits smaller inside the story, beside the text,
   * after this many paragraphs, instead of across the top. */
  inset?: number;
  paragraphs: string[];
  /** Illustrated steps, two pictures to a row. */
  steps?: { title: string; text: string; images: { path: string; caption: string }[] }[];
  closing?: string[];
  /** 'school': the fan's own school site; 'hamilton': hamilton.az.yatstats.com (a national story's home). */
  link?: { label: string; href: 'school' | 'hamilton' };
  button?: { label: string; href: 'school' };
  /** The Daily Digest's picture when the story has none of its own. */
  digestImage?: { path: string; caption: string };
};
export type FeatureSet = { connect?: FeatureStory; contribute?: FeatureStory; remember?: FeatureStory };

const P = 'img/newsletter/features/';
const STEP = (n: number, caption: string) => ({ path: `${P}contribute-photo/step-${n}.jpg`, caption });

const CONTRIBUTE_PHOTO: FeatureStory = {
  slug: 'photo',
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
  button: { label: 'Start contributing', href: 'school' },
  digestImage: { path: `${P}contribute-photo-thumb.jpg`, caption: 'The finished player card, ready to approve.' },
};

// Connect, national (Pete, Nov 30 2026: this one happens to be Hamilton's Coach Woods).
const CONNECT: FeatureStory = {
    slug: 'woods',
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
};

// Remember, per school.
const REMEMBER: Record<number, FeatureStory> = {
  5004: {
    slug: 'hamilton-2017-state-champions',
    kicker: 'YAT?STATS NEWS | Hamilton, Arizona', title: 'The 2017 State Championship Team',
    image: { path: `${P}hamilton-remember-2017-state-champions.jpg`, alt: 'Hamilton Huskies, 2017 State Champions' },
    paragraphs: ['23 Players who played on that team went on to play at the next level.'],
    link: { label: "See them on Hamilton's All-Time Next-Level List →", href: 'school' },
  },
};

export function gazetteFeatures(hsid: number): FeatureSet {
  return { connect: CONNECT, contribute: CONTRIBUTE_PHOTO, remember: REMEMBER[hsid] };
}

/**
 * The stories live online, on the blog (Pete, Nov 30 2026: "if we kept these Connect and Contribute
 * stories online, like blog.yatstats.com/connect/woods, then the Digest can just include links to
 * those blog posts. That was the original idea."). The Gazette prints them in full; the Digest links.
 */
export type FeatureSection = 'connect' | 'contribute' | 'remember';
export const BLOG_BASE = 'https://blog.yatstats.com';
export function blogStories(): { section: FeatureSection; story: FeatureStory; hsid?: number }[] {
  return [
    { section: 'connect', story: CONNECT },
    { section: 'contribute', story: CONTRIBUTE_PHOTO },
    ...Object.entries(REMEMBER).map(([hsid, story]) => ({ section: 'remember' as const, story, hsid: Number(hsid) })),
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
