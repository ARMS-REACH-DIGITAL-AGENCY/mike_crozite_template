import type { Metadata } from 'next';
import { BlogContact } from './BlogContact';
import { BLOG_BASE, blogStories, blogUrl, type FeatureSection } from '@/lib/newsletter/gazetteFeatures';

export const metadata: Metadata = {
  title: { absolute: 'YAT?STATS News | Connect. Contribute. Remember.' },
  description: 'Beyond the Game. Behind the Stats. Read stories from high school baseball alumni communities and learn how to contribute.',
  alternates: { canonical: BLOG_BASE + '/' },
  openGraph: { title: 'YAT?STATS News', description: 'Beyond the Game. Behind the Stats.', url: BLOG_BASE + '/', type: 'website' },
};

const sections: { id: FeatureSection; label: string }[] = [
  { id: 'connect', label: 'Connect' },
  { id: 'contribute', label: 'Contribute' },
  { id: 'remember', label: 'Remember' },
  { id: 'tournament', label: 'Alumni Fantasy Baseball' },
];

export default function BlogHomePage() {
  const articles = blogStories();
  return (
    <main style={{ background: '#fff', color: '#202820', minHeight: '100vh', padding: '32px 18px 64px', textAlign: 'left' }}>
      <div style={{ maxWidth: 820, margin: '0 auto' }}>
        <header style={{ borderBottom: '4px solid #202820', paddingBottom: 24 }}>
          <a href="https://yatstats.com/" style={{ color: '#19583f', font: '700 14px/1.4 Arial, sans-serif' }}>YAT?STATS HOME</a>
          <h1 style={{ margin: '16px 0 8px', font: '700 clamp(34px, 7vw, 58px)/1.05 Georgia, serif' }}>YAT?STATS NEWS</h1>
          <p style={{ margin: '0 0 12px', font: '400 20px/1.5 Georgia, serif' }}>Beyond the Game. Behind the Stats.</p>
          <nav aria-label="News sections" style={{ display: 'flex', flexWrap: 'wrap', gap: '10px 20px' }}>
            {sections.map(({ id, label }) => (
              <a key={id} href={'#' + id} style={{ font: '700 14px/1.5 Arial, sans-serif', color: '#19583f', textTransform: 'uppercase' }}>{label}</a>
            ))}
          </nav>
        </header>
        {sections.map(({ id, label }) => {
          const stories = articles.filter((entry) => entry.section === id);
          if (!stories.length) return null;
          return (
            <section id={id} key={id} style={{ padding: '26px 0 20px', borderBottom: '1px solid #d7dacd', scrollMarginTop: 20 }}>
              <h2 style={{ margin: '0 0 18px', font: '700 16px/1.4 Arial, sans-serif', textTransform: 'uppercase', letterSpacing: '1.2px', color: '#19583f' }}>{label}</h2>
              {stories.map(({ story, section }) => {
                const href = blogUrl(section, story);
                const photo = story.image ?? (story.digestImage ? { path: story.digestImage.path, alt: story.digestImage.caption } : undefined);
                return (
                  <article key={href} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: 18, margin: '0 0 24px' }}>
                    {photo && (
                      <a href={href} tabIndex={-1} aria-hidden="true" style={{ flex: '0 1 180px' }}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={'/' + photo.path} alt={photo.alt} loading="lazy" style={{ display: 'block', width: '100%', height: 'auto', borderRadius: 4 }} />
                      </a>
                    )}
                    <div style={{ flex: '1 1 240px', minWidth: 0 }}>
                      <h3 style={{ margin: '0 0 8px', font: '700 25px/1.2 Georgia, serif' }}><a href={href} style={{ color: '#202820' }}>{story.title}</a></h3>
                      {story.paragraphs[0] && <p style={{ margin: '0 0 10px', font: '400 17px/1.55 Georgia, serif' }}>{story.paragraphs[0]}</p>}
                      <a href={href} style={{ color: '#19583f', font: '700 13px/1.4 Arial, sans-serif' }} aria-label={'Read more: ' + story.title}>READ MORE →</a>
                    </div>
                  </article>
                );
              })}
            </section>
          );
        })}
        <footer style={{ paddingTop: 24, textAlign: 'center', font: '700 14px/1.6 Arial, sans-serif' }}>
          CONNECT. CONTRIBUTE. REMEMBER.<br />
          <a href="https://yatstats.com/" style={{ color: '#19583f', fontWeight: 400 }}>Visit YAT?STATS</a>
        </footer>
        <BlogContact />
      </div>
    </main>
  );
}
