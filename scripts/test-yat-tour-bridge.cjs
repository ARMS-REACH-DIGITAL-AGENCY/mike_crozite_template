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
assert.match(bridge, /function sameDocumentTarget\(href\)/, 'Tour bridge must resolve same-document hash targets');
assert.match(bridge, /targetPath !== currentPath/, 'Tour bridge must navigate when a tour action targets another route');
assert.match(bridge, /window\.location\.hash = target\.hash/, 'Tour bridge must activate same-page hash targets');

console.log('PASS YAT guided-tour bridge regression contract');
