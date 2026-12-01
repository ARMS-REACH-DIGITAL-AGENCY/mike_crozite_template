'use strict';
// One-time transfer of the already-verified 2026 iScore source archive.
// No external fetches, credentials printed, identity changes, or simulation data.
const { Pool } = require('pg');
const assert = require('node:assert/strict');
const QA_HOST = 'ep-shy-forest-a4s3qsv6.us-east-1.aws.neon.tech';
const PROD_HOST = 'ep-tiny-bird-a44r67gp.us-east-1.aws.neon.tech';
function connection(name, expected) {
  const value = process.env[name];
  assert(value, name + ' is required');
  const url = new URL(value);
  assert([expected, expected.replace('.us-east-1','-pooler.us-east-1')].includes(url.hostname),
    name + ' does not identify the intended Neon branch');
  assert.equal(url.pathname, '/neondb');
  return new Pool({ connectionString: value, max: 1, connectionTimeoutMillis: 15000, statement_timeout: 120000 });
}
const seasons = [
  ['ALPB','9843025b-3dd7-4b1b-8776-a6b53a3bdb7a',629,17198],
  ['CPL','d7bafd19-85fb-4607-a7a7-d9e8909034cc',351,10026],
  ['DBL','abd0f707-3c93-45ba-ab40-360515234b64',132,3364],
  ['FL','f97588ea-7bc2-47ae-9bca-ca9ddc470c3f',913,24584],
  ['SFCBL','1a8ebd76-1702-4d2e-af70-88ad3a3a9040',305,8822],
];
const candidate = `
FROM public.indy_iscore_games_raw g
JOIN public.indy_iscore_box_scores_raw b USING(source_system,league_code,season_id,source_game_id)
JOIN public.indy_iscore_raw_payloads pg ON pg.id=g.raw_payload_id
JOIN public.indy_iscore_raw_payloads pb ON pb.id=b.raw_payload_id
WHERE g.source_system='iscore_central' AND g.league_code=$1 AND g.season_id=$2
AND b.raw_payload#>>'{gameInformation,gameStatusId}'='3'
AND b.raw_payload#>>'{gameInformation,gameGuid}'=g.source_game_id
AND g.raw_payload#>>'{gameStatusId}'='3'
AND pg.payload=g.raw_payload AND pb.payload=b.raw_payload
AND EXISTS (SELECT 1 FROM public.indy_iscore_player_game_stats_raw s
  WHERE (s.source_system,s.league_code,s.season_id,s.source_game_id)=(g.source_system,g.league_code,g.season_id,g.source_game_id))
`;
const readBatch = `
SELECT coalesce(jsonb_agg(d ORDER BY id),'[]'::jsonb)::text AS batch, count(*)::int AS games, max(id) AS last_id
FROM (
SELECT g.source_game_id AS id,jsonb_build_object(
  'game',to_jsonb(g)-'raw_payload_id'-'raw_payload',
  'box',to_jsonb(b)-'raw_payload_id'-'raw_payload',
  'gp',to_jsonb(pg)-'id',
  'bp',to_jsonb(pb)-'id',
  'box_digest',md5(b.raw_payload::text),
  'lines',(SELECT jsonb_agg(to_jsonb(s)-'raw_payload_id'-'yatstats_playerid' ORDER BY s.source_player_id,s.stat_type)
     FROM public.indy_iscore_player_game_stats_raw s
     WHERE (s.source_system,s.league_code,s.season_id,s.source_game_id)=(g.source_system,g.league_code,g.season_id,g.source_game_id))
) AS d ${candidate}
AND g.source_game_id>$3 ORDER BY g.source_game_id LIMIT 20
) q`;
const insertPayloads = `
INSERT INTO public.indy_iscore_raw_payloads(source_system,league_code,payload_type,source_url,source_player_id,source_game_id,payload,payload_hash,fetched_at)
SELECT p.source_system,p.league_code,p.payload_type,p.source_url,p.source_player_id,p.source_game_id,p.payload,p.payload_hash,p.fetched_at
FROM indy_transfer_batch t CROSS JOIN LATERAL (VALUES(t.d->'gp'),(t.d->'bp')) x(j)
CROSS JOIN LATERAL jsonb_populate_record(NULL::public.indy_iscore_raw_payloads,x.j) p
ON CONFLICT (source_system,payload_type,source_url,payload_hash) DO NOTHING`;
const insertGames = `
INSERT INTO public.indy_iscore_games_raw
SELECT g.* FROM indy_transfer_batch t JOIN public.indy_iscore_raw_payloads p
 ON p.source_system=t.d#>>'{gp,source_system}' AND p.payload_type=t.d#>>'{gp,payload_type}'
 AND p.source_url=t.d#>>'{gp,source_url}' AND p.payload_hash=t.d#>>'{gp,payload_hash}' AND p.payload=t.d#>'{gp,payload}'
CROSS JOIN LATERAL jsonb_populate_record(NULL::public.indy_iscore_games_raw,t.d->'game'||jsonb_build_object('raw_payload',p.payload,'raw_payload_id',p.id)) g
ON CONFLICT (source_system,league_code,season_id,source_game_id) DO NOTHING`;
const insertBoxes = `
INSERT INTO public.indy_iscore_box_scores_raw
SELECT b.* FROM indy_transfer_batch t JOIN public.indy_iscore_raw_payloads p
 ON p.source_system=t.d#>>'{bp,source_system}' AND p.payload_type=t.d#>>'{bp,payload_type}'
 AND p.source_url=t.d#>>'{bp,source_url}' AND p.payload_hash=t.d#>>'{bp,payload_hash}' AND p.payload=t.d#>'{bp,payload}'
CROSS JOIN LATERAL jsonb_populate_record(NULL::public.indy_iscore_box_scores_raw,t.d->'box'||jsonb_build_object('raw_payload',p.payload,'raw_payload_id',p.id)) b
ON CONFLICT (source_system,league_code,season_id,source_game_id) DO NOTHING`;
const insertLines = `
INSERT INTO public.indy_iscore_player_game_stats_raw
SELECT s.* FROM indy_transfer_batch t JOIN public.indy_iscore_box_scores_raw b
 ON b.source_system=t.d#>>'{box,source_system}' AND b.league_code=t.d#>>'{box,league_code}'
 AND b.season_id=t.d#>>'{box,season_id}' AND b.source_game_id=t.d#>>'{box,source_game_id}' AND b.raw_payload=t.d#>'{bp,payload}'
CROSS JOIN LATERAL jsonb_array_elements(t.d->'lines') x(j)
CROSS JOIN LATERAL jsonb_populate_record(NULL::public.indy_iscore_player_game_stats_raw,x.j||jsonb_build_object('raw_payload_id',b.raw_payload_id)) s
ON CONFLICT (source_system,league_code,season_id,source_game_id,source_player_id,stat_type) DO NOTHING`;
const validate = `
SELECT count(*)::int AS games,coalesce(sum(jsonb_array_length(t.d->'lines')),0)::int AS lines
FROM indy_transfer_batch t
WHERE EXISTS (
 SELECT 1 FROM public.indy_iscore_box_scores_raw b JOIN public.indy_iscore_games_raw g USING(source_system,league_code,season_id,source_game_id)
 JOIN public.indy_iscore_raw_payloads p ON p.id=b.raw_payload_id
 WHERE b.source_system=t.d#>>'{box,source_system}' AND b.league_code=t.d#>>'{box,league_code}'
 AND b.season_id=t.d#>>'{box,season_id}' AND b.source_game_id=t.d#>>'{box,source_game_id}'
 AND md5(b.raw_payload::text)=t.d->>'box_digest' AND p.payload=b.raw_payload
 AND (SELECT count(*) FROM public.indy_iscore_player_game_stats_raw s
 WHERE (s.source_system,s.league_code,s.season_id,s.source_game_id)=(b.source_system,b.league_code,b.season_id,b.source_game_id))=jsonb_array_length(t.d->'lines')
 AND NOT EXISTS (
 SELECT 1 FROM jsonb_array_elements(t.d->'lines') x(j)
 WHERE NOT EXISTS (SELECT 1 FROM public.indy_iscore_player_game_stats_raw s
 WHERE (s.source_system,s.league_code,s.season_id,s.source_game_id)=(b.source_system,b.league_code,b.season_id,b.source_game_id)
 AND s.source_player_id=x.j->>'source_player_id' AND s.stat_type=x.j->>'stat_type'
 AND s.raw_stats=x.j->'raw_stats' AND s.raw_payload_id=b.raw_payload_id)))
`;
async function main() {
  assert.equal(process.argv[2], '--confirm-production');
  const qa = connection('QA_DATABASE_URL',QA_HOST), prod = connection('DATABASE_URL',PROD_HOST);
  let source, target;
  try {
    source = await qa.connect(); target = await prod.connect();
    await source.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    // Verify the complete source cohort before any production writes.
    for (const [league,season,games,lines] of seasons) {
      const r = (await source.query('SELECT count(*)::int AS games,coalesce(sum((SELECT count(*) FROM public.indy_iscore_player_game_stats_raw s WHERE (s.source_system,s.league_code,s.season_id,s.source_game_id)=(g.source_system,g.league_code,g.season_id,g.source_game_id))),0)::int AS lines '+candidate,[league,season])).rows[0];
      assert.deepEqual(r,{games,lines},league+' QA counts changed; review before importing');
    }
    let totalGames=0,totalLines=0;
    for (const [league,season,games,lines] of seasons) {
      let after='', doneGames=0, doneLines=0;
      for (;;) {
        const b=(await source.query(readBatch,[league,season,after])).rows[0];
        if (!b.games) break;
        await target.query('BEGIN');
        try {
          await target.query('CREATE TEMP TABLE indy_transfer_batch(d jsonb) ON COMMIT DROP');
          await target.query('INSERT INTO indy_transfer_batch SELECT value FROM jsonb_array_elements($1::jsonb)',[b.batch]);
          await target.query(insertPayloads); await target.query(insertGames);
          await target.query(insertBoxes); await target.query(insertLines);
          const r=(await target.query(validate)).rows[0];
          assert.equal(r.games,b.games,league+' batch checksum or raw line verification failed');
          await target.query('COMMIT');
          doneGames+=r.games; doneLines+=r.lines; after=b.last_id;
          console.log(JSON.stringify({league,verifiedGames:doneGames,verifiedLines:doneLines}));
        } catch(e) { await target.query('ROLLBACK'); throw e; }
      }
      assert.equal(doneGames,games); assert.equal(doneLines,lines);
      totalGames+=doneGames; totalLines+=doneLines;
    }
    await source.query('COMMIT');
    assert.equal(totalGames,2330); assert.equal(totalLines,63994);
    console.log(JSON.stringify({result:'verified',totalGames,totalLines}));
  } finally {
    if (source) source.release(); if (target) target.release();
    await Promise.all([qa.end(),prod.end()]);
  }
}
main().catch(e=>{ console.error('INDY transfer failed:',e.code || e.name, String(e.message).replace(/postgres(?:ql)?:\/\/[^\s]+/g,'[redacted connection]')); process.exitCode=1; });
