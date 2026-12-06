// src/app/blog/[section]/[slug]/page.tsx
// The YAT?STATS News blog (Pete, Nov 30 2026): the Connect, Contribute and Remember stories live
// online at blog.yatstats.com/<section>/<slug> (e.g. blog.yatstats.com/connect/woods). The Gazette
// prints them in full; the Daily Digest links here. The words and pictures are the Gazette's own
// (src/lib/newsletter/gazetteFeatures.ts), so there is one copy of each story.
// blog.yatstats.com reaches this page through the *.yatstats.com domain and the host rewrite in
// middleware.ts (blog.yatstats.com/connect/woods -> /blog/connect/woods).
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { blogStories, blogStory, BLOG_BASE, featureHref, rosterPlayerUrl, withRememberCareerHighs, readRememberCareerHighs, type FeatureHref } from '@/lib/newsletter/gazetteFeatures';
import { query } from '@/lib/db';
import { getSchoolCanonicalUrl } from '@/lib/schoolCanonical';
import { BlogContact } from '../../BlogContact';

type Params = { section: string; slug: string };

export function generateStaticParams(): Params[] {
  return blogStories().map(x => ({ section: x.section, slug: x.story.slug }));
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { section, slug } = await params;
  const found = blogStory(section, slug);
  if (!found) return {};
  const { story } = found, url = `${BLOG_BASE}/${section}/${slug}`;
  const image = story.image?.path || story.digestImage?.path || story.socialImage;
  const images = image ? [`${BLOG_BASE}/${image}`] : undefined;
  const description = story.seoDescription || story.paragraphs[0];
  return {
    title: { absolute: `${story.seoTitle || story.title} | YAT?STATS News` },
    description,
    alternates: { canonical: url },
    openGraph: { title: story.title, description, url, type: 'article', siteName: 'YAT?STATS News', images },
    twitter: { card: images ? 'summary_large_image' : 'summary', title: story.title, description, images },
  };
}

// A school's own site, passed by the Digest link, so the story's buttons go back to it.
// Only a yatstats.com address is accepted.
function schoolSite(raw: string | undefined): string | undefined {
  try {
    const url = new URL(String(raw || ''));
    if (url.protocol === 'https:' && /(^|\.)yatstats\.com$/i.test(url.hostname) && !/^blog\./i.test(url.hostname)) return `${url.origin}/`;
  } catch { /* not an address */ }
  return undefined;
}

const INK = '#202820', GREEN = '#19583f', MUTED = '#646b60';
const P = { margin: '0 0 16px', font: '400 19px/1.65 Georgia, "Times New Roman", serif', color: INK };

export default async function BlogStoryPage({ params, searchParams }: { params: Promise<Params>; searchParams: Promise<{ school?: string }> }) {
  const { section, slug } = await params;
  const found = blogStory(section, slug);
  if (!found) notFound();
  const { hsid } = found;
  // The public article and Gazette both display the same recorded career highs.
  const highs = await readRememberCareerHighs({query},found.story).catch(()=>[]);
  const story = withRememberCareerHighs(found.story,highs);
  const url = `${BLOG_BASE}/${section}/${slug}`;
  const articleImage = story.image?.path || story.digestImage?.path || story.socialImage;
  const articleSchema = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: story.title,
    description: story.seoDescription || story.paragraphs[0],
    url,
    mainEntityOfPage: { '@type': 'WebPage', '@id': url },
    publisher: { '@type': 'Organization', name: 'YAT?STATS News', url: BLOG_BASE + '/' },
    inLanguage: 'en',
    articleSection: section === 'tournament' ? 'Alumni Fantasy Baseball' : section.charAt(0).toUpperCase() + section.slice(1),
    ...(articleImage ? { image: [`${BLOG_BASE}/${articleImage}`] } : {}),
  };
  // Do not invent publication dates or author names. Escape HTML script delimiters.
  const schemaJson = JSON.stringify(articleSchema).replace(/</g, '\\u003c');
  // The fan's school (from the Digest), else the story's own school (Remember), else yatstats.com.
  const selectedSchool = schoolSite((await searchParams).school)
    || (hsid ? schoolSite(await getSchoolCanonicalUrl(null, String(hsid)).catch(() => '')) : undefined);
  const school = selectedSchool && !/^https:\/\/(?:www\.)?yatstats\.com\/$/i.test(selectedSchool) ? selectedSchool : undefined;
  const home = 'https://yatstats.com/';
  // For public search visitors without a selected school, lead to the global school search.
  // Never construct a school-only route or anchor on the separate corporate landing site.
  const needsSchool = (to: FeatureHref) => to === 'contribute' || to === 'alltime' || to === 'school';
  const href = (to: FeatureHref, hash?: string, team?: string) =>
    !school && needsSchool(to) ? home : featureHref(to, school || home, hash, team);
  const label = (to: FeatureHref, original: string) =>
    !school && needsSchool(to) ? 'Find your school’s YAT?STATS hub' : original.replace(/\s*→\s*$/, '');
  const img = (path: string) => `/${path}`;

  return (
    <main style={{ background: '#ffffff', minHeight: '100vh', padding: '28px 16px 60px' }}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: schemaJson }} />
      <article style={{ maxWidth: 680, margin: '0 auto', textAlign: 'left' }}>
        <p style={{ margin: '0 0 6px', font: '700 12px/1.4 Arial, Helvetica, sans-serif', letterSpacing: '2px', textTransform: 'uppercase', color: GREEN }}>
          {section === 'connect' ? 'Connect · ' : section === 'contribute' ? 'Contribute · ' : section === 'remember' ? 'Remember · ' : ''}{story.kicker || ''}
        </p>
        <h1 style={{ margin: '0 0 18px', font: '700 34px/1.15 Georgia, "Times New Roman", serif', color: INK }}>{story.title}</h1>
        {story.image && story.inset == null && (story.video ? (
          // The picture opens the video, with a play button on it (Pete, Dec 1 2026).
          <figure style={{ margin: '0 0 20px' }}>
            <a href={story.video.url} target="_blank" rel="noopener" style={{ position: 'relative', display: 'block' }} aria-label={story.video.label}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={img(story.image.path)} alt={story.image.alt} style={{ display: 'block', width: '100%', height: 'auto', borderRadius: 6 }} />
              <span aria-hidden="true" style={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%,-50%)', width: 76, height: 54, borderRadius: 14, background: 'rgba(200,0,0,.9)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <span style={{ width: 0, height: 0, borderLeft: '22px solid #fff', borderTop: '13px solid transparent', borderBottom: '13px solid transparent', marginLeft: 6 }} />
              </span>
            </a>
            <figcaption style={{ margin: '8px 0 0', font: '700 15px/1.4 Arial, Helvetica, sans-serif' }}>
              <a href={story.video.url} target="_blank" rel="noopener" style={{ color: GREEN, textDecoration: 'none' }}>&#9654; {story.video.label}</a>
            </figcaption>
          </figure>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={img(story.image.path)} alt={story.image.alt} style={{ display: 'block', width: '100%', height: 'auto', borderRadius: 6, margin: '0 0 20px' }} />
        ))}
        {story.paragraphs.map((p, i) => (
          <div key={i}>
            {/* Magazine style (Pete, Nov 30 2026): the picture smaller, inside the story, text beside it. */}
            {story.image && story.inset === i && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={img(story.image.path)} alt={story.image.alt} style={{ float: 'right', width: '46%', maxWidth: 300, height: 'auto', margin: '6px 0 12px 18px', borderRadius: 4 }} />
            )}
            <p style={P}>{p}</p>
          </div>
        ))}
        <div style={{ clear: 'both' }} />
        {/* The players, each linked to his profile (Pete, Dec 1 2026: the 2017 champions who played at the next level). */}
        {story.roster && story.roster.players.length > 0 && (
          <section style={{ margin: '8px 0 20px' }}>
            <h2 style={{ margin: '0 0 8px', font: '700 13px/1.4 Arial, Helvetica, sans-serif', letterSpacing: '2px', textTransform: 'uppercase', color: GREEN }}>{story.roster.heading}</h2>
            <ol style={{ margin: 0, padding: '0 0 0 22px', columns: 2, columnGap: 28, font: '400 16px/1.7 Georgia, serif', color: INK }}>
              {story.roster.players.map((pl) => (
                <li key={pl.yatid} style={{ breakInside: 'avoid' }}>
                  <a href={rosterPlayerUrl(story.roster!, pl)} style={{ color: INK, fontWeight: 700, textDecoration: 'none' }}>{pl.name}</a>
                  <span style={{ color: MUTED, font: '400 12px Arial, Helvetica, sans-serif', marginLeft: 6 }}>{pl.level}</span>
                </li>
              ))}
            </ol>
          </section>
        )}
        {story.steps?.map((step, i) => (
          <section key={i} style={{ margin: step.title ? '26px 0 8px' : '0 0 8px' }}>
            {step.title && <h2 style={{ margin: '0 0 8px', font: '700 22px/1.25 Georgia, "Times New Roman", serif', color: INK }}>{step.title}</h2>}
            {step.text && <p style={P}>{step.text}</p>}
            {step.formula && (
              <p style={{ margin: '0 0 16px', padding: '10px 14px', background: '#f3f4ee', borderRadius: 6, font: '600 15px/1.6 Arial, Helvetica, sans-serif', color: INK, whiteSpace: 'pre-line', textAlign: 'center' }}>{step.formula}</p>
            )}
            {step.images.length > 0 && <div style={{ display: 'grid', gridTemplateColumns: step.images.length > 1 ? '1fr 1fr' : '1fr', gap: 12, maxWidth: step.images.length > 1 ? '100%' : 320 }}>
              {step.images.map((m, j) => (
                <figure key={j} style={{ margin: 0 }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={img(m.path)} alt={m.caption} style={{ display: 'block', width: '100%', height: 'auto', borderRadius: 6, border: '1px solid #d7dacd' }} />
                  <figcaption style={{ margin: '6px 0 0', font: '400 13px/1.4 Arial, Helvetica, sans-serif', color: MUTED }}>{m.caption}</figcaption>
                </figure>
              ))}
            </div>}
          </section>
        ))}
        {story.closing?.map((c, i) => <p key={i} style={{ ...P, fontWeight: i === story.closing!.length - 1 ? 700 : 400, textAlign: 'center' }}>{c}</p>)}
        {story.links?.map((l) => (
          <p key={l.url} style={{ ...P, margin: '10px 0 0' }}><a href={l.url} style={{ color: GREEN, fontWeight: 700 }}>{l.label} →</a></p>
        ))}
        {(story.button || story.link) && (
          <p style={{ textAlign: 'center', margin: '24px 0 0' }}>
            <a href={story.button ? href(story.button.href) : href(story.link!.href, story.link!.hash, story.link!.team)} style={{ display: 'inline-block', padding: '13px 24px', background: GREEN, color: '#fff', font: '700 14px/1.35 Arial, Helvetica, sans-serif', letterSpacing: '.6px', textDecoration: 'none', textTransform: 'uppercase' }}>
              {label((story.button || story.link)!.href, (story.button || story.link)!.label)} →
            </a>
          </p>
        )}
        {story.button && story.link && (
          <p style={{ ...P, textAlign: 'center', marginTop: 16 }}>
            <a href={href(story.link.href, story.link.hash, story.link.team)} style={{ color: GREEN, fontWeight: 700 }}>{label(story.link.href, story.link.label)} →</a>
          </p>
        )}
        <nav aria-label="More YAT?STATS articles" style={{ margin: '32px 0 0', padding: '16px 0', borderTop: '1px solid #d7dacd', font: '400 16px/1.65 Arial, sans-serif' }}>
          <strong style={{ color: INK }}>More from YAT?STATS News</strong>
          <ul style={{ margin: '8px 0 0', paddingLeft: 20 }}>
            {blogStories().filter((entry) => entry.section !== section || entry.story.slug !== slug).map((entry) => (
              <li key={entry.section + '/' + entry.story.slug}><a href={BLOG_BASE + '/' + entry.section + '/' + entry.story.slug} style={{ color: GREEN }}>{entry.story.title}</a></li>
            ))}
          </ul>
        </nav>
        <p style={{ margin: '24px 0 0', paddingTop: 16, borderTop: `3px solid ${INK}`, textAlign: 'center', font: '700 15px/1.4 Arial, Helvetica, sans-serif', color: INK }}>
          CONNECT. CONTRIBUTE. REMEMBER.<br />
          <a href={school || home} style={{ color: GREEN, fontWeight: 400 }}>{school ? 'Back to your school’s YAT?STATS hub' : 'Find your school’s YAT?STATS hub'}</a><br />
          <a href={BLOG_BASE + '/'} style={{ color: GREEN, fontWeight: 400 }}>Read more YAT?STATS News</a>
        </p>
        <BlogContact />
      </article>
    </main>
  );
}
