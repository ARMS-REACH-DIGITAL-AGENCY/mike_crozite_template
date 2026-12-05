import { test } from 'node:test';
import assert from 'node:assert/strict';
import { titleCase, gazetteSpotlightHeadline, gazetteArticleHtml, gazetteHeadlineWords } from './weeklyGazetteLayout';

// Pete, Dec 1 2026: every headline word starts with a capital letter.
test('titleCase capitalizes every word, "Vs." too (Pete, Dec 2 2026: no lowercase headline words)', () => {
  assert.equal(titleCase('teammates turned rivals: st. louis cardinals'), 'Teammates Turned Rivals: St. Louis Cardinals');
  assert.equal(titleCase('hamilton vs. pinnacle'), 'Hamilton Vs. Pinnacle');
  assert.equal(titleCase('the top seed is gone and one moves on to round 6'), 'The Top Seed Is Gone And One Moves On To Round 6');
});

test('titleCase changes only the label inside a link tag', () => {
  assert.equal(titleCase('big league names: the [[s:5004|hamilton]] alumni'), 'Big League Names: The [[s:5004|Hamilton]] Alumni');
});

test('titleCase leaves possessives alone', () => {
  assert.equal(titleCase("region 1's elite eight is set"), "Region 1's Elite Eight Is Set");
  assert.equal(titleCase("o'brien's big night"), "O'brien's Big Night");
  assert.equal(titleCase("the 'remember' story"), "The 'Remember' Story");
});

test('Gazette headlines are centered, two semantic phrases, equally bold; link color is the only font difference',()=>{
  const book={schools:{},hub:'https://hamilton.az.yatstats.com/'};
  const html=gazetteSpotlightHeadline('Same Dugout, Rival Hometowns: [[t:2|Arizona Diamondbacks]]',book);
  assert.match(html,/class="gazette-spotlight-title"[^>]*font:bold 18px\/1\.3 Arial,Helvetica,sans-serif[^>]*text-align:center/);
  assert.match(html,/<span style="display:block;max-width:100%">Same Dugout, Rival Hometowns:<\/span><span[^>]*><a href="https:\/\/hamilton\.az\.yatstats\.com\/\?teamSearch=2" style="font:bold 18px\/1\.3 Arial,Helvetica,sans-serif;color:#0645ad;text-decoration:none">Arizona Diamondbacks<\/a><\/span>/);
  const college=gazetteSpotlightHeadline('Clubhouse Bragging Rights: [[t:14045|Greenville Drive]]',book);
  assert.match(college,/teamSearch=14045/);
  assert.doesNotMatch(gazetteSpotlightHeadline('An ordinary headline',book),/<a\b/);
});

test('old saved story: centered headline without seed; article has small leading seeds',()=>{
  const book={schools:{'52':'https://butler.example.com','16':'https://walsh.example.com'}};
  const title='The [[s:52|Butler Alumni (#52)]] sweep the [[s:16|Walsh Jesuit Alumni (#16)]], upset complete';
  const html=gazetteSpotlightHeadline(title,book);
  assert.doesNotMatch(html,/#52|#16|Alumni/);
  assert.match(html,/>Butler<\/a>/);
  assert.match(html,/>Walsh Jesuit<\/a>/);
  const story=gazetteArticleHtml('The [[s:52|Butler Alumni (#52)]] swept [[s:16|Walsh Jesuit Alumni]] (#16), 4-1.',book);
  assert.match(story,/<span class="gazette-seed"[^>]*font-size:10px[^>]*>\(#52\)<\/span> Butler Alumni/);
  assert.match(story,/<span class="gazette-seed"[^>]*>\(#16\)<\/span> Walsh Jesuit Alumni/);
  assert.match(story,/4-1\./);
  assert.equal(gazetteHeadlineWords('Region 6: [[t:14045|Greenville Drive]]'),'Region 6: [[t:14045|Greenville Drive]]');
});
