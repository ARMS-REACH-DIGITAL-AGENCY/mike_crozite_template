// Run the real publication/reader regression suites with the repository's
// existing TypeScript dependency; no additional runtime package is required.
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) {
  return resolve.call(this, request.startsWith('@/') ? path.join(root, 'src', request.slice(2)) : request, parent, ...rest);
};
for (const ext of ['.ts', '.tsx']) require.extensions[ext] = (module, file) => {
  const result = ts.transpileModule(fs.readFileSync(file, 'utf8'), { fileName: file,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020,
      jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } });
  module._compile(result.outputText, file);
};
require('../src/lib/bracket/storedPublication.test.ts');
require('../src/lib/newsletter/finishedPublication.test.ts');
require('../src/lib/newsletter/dailyRunsLeaderboard.test.ts');
require('../src/components/bracket/bracketKnockouts.test.ts');
require('../src/lib/newsletter/newsletterMasthead.test.ts');
require('../src/lib/newsletter/scheduledPublication.test.ts');
require('../src/lib/newsletterDeliveryAudit.test.ts');
require('../src/lib/statLine.test.ts');
require('../src/lib/nextGameLine.test.ts');
require('./newsletter-season-line.test.ts');

require('../src/lib/newsletter/recipientDirectory.test.ts');

require('../src/lib/newsletter/rehearsalDeliveryGuard.test.ts');

require('../src/lib/newsletter/tournamentEditorial.test.ts');
require('../src/lib/newsletter/weeklyStory.test.ts');
require('../src/lib/newsletter/gazettePolish.test.ts');
require('../src/lib/newsletter/rememberRoster.test.ts');


// Blog SEO and public contact regression contract.
{
  const assert = require('node:assert/strict');
  const { blogStories, blogUrl } = require('../src/lib/newsletter/gazetteFeatures.ts');
  const published = blogStories();
  assert.ok(published.length >= 4);
  for (const { section, story } of published) {
    assert.ok(story.seoTitle || story.title);
    assert.ok(story.seoDescription || story.paragraphs[0]);
    const media = story.image?.path || story.digestImage?.path || story.socialImage;
    assert.ok(media, 'Missing article share artwork: ' + story.slug);
    assert.ok(fs.existsSync(path.join(root, 'public', media)), 'Missing share image file: ' + media);
    assert.equal(blogUrl(section, story), 'https://blog.yatstats.com/' + section + '/' + story.slug);
  }
  const contact = fs.readFileSync(path.join(root, 'src/app/blog/BlogContact.tsx'), 'utf8');
  const article = fs.readFileSync(path.join(root, 'src/app/blog/[section]/[slug]/page.tsx'), 'utf8');
  const index = fs.readFileSync(path.join(root, 'src/app/blog/page.tsx'), 'utf8');
  assert.ok(contact.includes('tel:+19289282228') && contact.includes('928.928.2228'));
  assert.ok(contact.includes('mailto:info@yatstats.com'));
  assert.ok(article.includes('<BlogContact />') && index.includes('<BlogContact />'));
  assert.ok(article.includes('application/ld+json') && article.includes('alternates: { canonical: url }'));
  assert.ok(article.includes('story.socialImage') && article.includes('!school && needsSchool(to) ? home'));
  console.log('Blog SEO and public contact contract passed');
}
