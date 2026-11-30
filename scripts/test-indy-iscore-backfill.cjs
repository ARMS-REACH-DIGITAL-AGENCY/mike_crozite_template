'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
function compile(file, dependencies) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true,
  }}).outputText;
  new Function('exports','require',code)(exports, id => dependencies[id] || require(id));
  return exports;
}
const parser = compile('src/lib/indyIscoreBoxScore.ts', {});
const shared = compile('src/lib/indyIscoreGameIngest.ts', {'./indyIscoreBoxScore': parser});
const league = shared.DEFAULT_LEAGUES[0];
const gameRow = {gameGuid:'fixture-final',leagueId:league.league_id,season:{id:league.season_id,name:'2026'},gameStatusId:3,scheduledDate:'2026-09-13T19:36:00Z'};
const box = {url:'https://fixture.invalid/box',payload:{gameInformation:{gameGuid:'fixture-final',gameStatusId:3},gameStatState:{players:{p1:{playerId:'p1',teamId:'home',teamSide:'HOME',stats:{batting:{overall:{PA:4,H:1}},pitching:{overall:{OUTS_PITCHED:3}}}}}}}};
const game = {gameId:'fixture-final',date:'2026-09-13',row:gameRow,homeAbbrev:'H',awayAbbrev:'A',status:'Final'};
(async()=>{
  const selected = shared.selectIscoreSeasonGames([{payload:[gameRow, {...gameRow,gameGuid:'fixture-scheduled',gameStatusId:1},{...gameRow,season:{id:'other'}}]}],league);
  assert.equal(selected.gamesFound,2); assert.equal(selected.finished.length,1);
  assert.throws(()=>shared.requireFinalBox('different',box.payload));
  assert.throws(()=>shared.requireFinalBox(game.gameId,{gameInformation:{gameGuid:game.gameId,gameStatusId:3}}));
  shared.requireFinalBox(game.gameId,box.payload);
  const calls=[]; let fail=false;
  const client={async query(sql,params){calls.push({sql,params});if(fail&&sql.includes('insert into public.indy_iscore_player_game_stats_raw'))throw new Error('fixture failure');return {rows:[{id:'1'}]};},release(){}};
  const pool={async connect(){return client;}};
  assert.equal(await shared.withIndyGameTransaction(pool,q=>shared.persistIndyGameBoxScore(q,league,game,box)),2);
  assert.equal(calls[0].sql,'BEGIN'); assert.equal(calls.at(-1).sql,'COMMIT');
  const line=calls.findIndex(c=>c.sql.includes('insert into public.indy_iscore_player_game_stats_raw'));
  const checkpoint=calls.findIndex(c=>c.sql.includes('insert into public.indy_iscore_box_scores_raw'));
  assert.ok(checkpoint>line);
  const stats=JSON.parse(calls[line].params[6]); assert.deepEqual(stats.map(s=>s.statType),['batting','pitching']);
  assert.equal(stats[0].rawStats.overall.PA,4); assert.equal(stats[0].teamAbbrev,'H');
  assert.ok(calls.every(c=>!/insert into public\.(yat_registry_ids|indy_iscore_player_source_map|player_game_logs|stat_lines)\b/i.test(c.sql)));
  calls.length=0; fail=true;
  await assert.rejects(shared.withIndyGameTransaction(pool,q=>shared.persistIndyGameBoxScore(q,league,game,box)),/fixture failure/);
  assert.equal(calls.at(-1).sql,'ROLLBACK');
  assert.ok(!calls.some(c=>c.sql.includes('insert into public.indy_iscore_box_scores_raw')));
  console.log('iScore backfill shared path fixture passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
