const fs = require('fs');
const assert = require('assert/strict');

const bridge = fs.readFileSync('src/components/yatstats/YatTourBridge.tsx', 'utf8');

assert.match(bridge, /function firstMatchingElement\(selector\)/, 'Tour bridge must support selector fallbacks');
assert.match(bridge, /String\(selector\)\.split\(','\)/, 'Tour bridge must try comma-separated selectors');
assert.match(bridge, /action === 'openPlayerProfile'/, 'Tour bridge must handle player-profile navigation explicitly');
assert.match(bridge, /window\.location\.assign\(href\)/, 'Player-profile tour action must navigate deterministically');
assert.match(bridge, /YAT_TOUR_ACTION_RESULT/, 'Tour bridge must acknowledge tour actions');
assert.match(bridge, /requestId: data\.requestId \|\| null/, 'Tour action acknowledgments must preserve request IDs');
assert.match(bridge, /ok: ok/, 'Tour action result must report success/failure');
assert.match(bridge, /a\[href="#ppTab-stats"\]/, 'Profile tab selectors must remain available to the tour');
assert.match(bridge, /#playerCareerImages/, 'Golden Timeline selector must remain available to the tour');
assert.match(bridge, /a\[href="#ppTab-upload"\]/, 'Stories/Contribute selector must remain available to the tour');

console.log('PASS YAT guided-tour bridge regression contract');
