// The published blog catalog is the same one used by the Gazette and Digest.
// No school/player database queries, no draft legal pages, no personalized URLs.
import { BLOG_BASE, blogStories, blogUrl } from '@/lib/newsletter/gazetteFeatures';

export const dynamic = 'force-static';

export function GET() {
  const urls = [...new Set([BLOG_BASE + '/', ...blogStories().map(({ section, story }) => blogUrl(section, story))])];
  const escape = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const body = urls.map((url) => '  <url><loc>' + escape(url) + '</loc></url>').join('\n');
  const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + body + '\n</urlset>\n';
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600, s-maxage=86400' } });
}
