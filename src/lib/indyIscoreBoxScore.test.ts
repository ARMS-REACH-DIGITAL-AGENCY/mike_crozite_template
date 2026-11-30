import test from 'node:test';
import assert from 'node:assert/strict';
import { iscoreBoxScoreGame, iscoreBoxScoreLines } from './indyIscoreBoxScore';

// Two players from a real iScore box score (ALPB, High Point Rockers vs Gastonia Ghost Peppers,
// Sep 13 2026, fetched Nov 30 2026), trimmed to the fields the reader uses.
const BOX = {"gameInformation": {"gameGuid": "82f2548d-290d-4b14-8db9-f06bd5551e22", "scheduledDate": "2026-09-13T19:36:00Z", "gameStatusId": 3, "leagueName": "ALPB"}, "gameStatState": {"players": {"3ecb3d19-76dd-4d37-b8a6-3fe21cecc3fa": {"playerId": "3ecb3d19-76dd-4d37-b8a6-3fe21cecc3fa", "teamId": "4f1038eb-7615-4b9e-ad59-9aebfa1c1bdb", "teamSide": "AWAY", "stats": {"batting": {"overall": {"PA": 4, "AB": 4, "H": 1, "TB": 3, "3B": 1, "R": 1, "LOB": 2, "GP": 1}}}}, "f8283d15-9ae8-4070-b5c8-4b4df5966cb1": {"playerId": "f8283d15-9ae8-4070-b5c8-4b4df5966cb1", "teamId": "4f1038eb-7615-4b9e-ad59-9aebfa1c1bdb", "teamSide": "AWAY", "stats": {"pitching": {"overall": {"PITCHES": 56, "BALLS": 23, "BF": 17, "STRIKES": 33, "AB": 13, "H": 7, "H_1B": 5, "SO": 2, "OUTS_PITCHED": 6, "R": 11, "ER": 11, "BB": 3, "HBP": 1, "HR": 2, "HR_GRANDSLAM": 1, "HR_SOLO": 1, "GP": 1, "GS": 1, "L": 1}}}}}}};

test('reads every player line from gameStatState.players (iScore keeps players in an object, not a list)', () => {
  const lines = iscoreBoxScoreLines(BOX);
  assert.equal(lines.length, 2);
  const bat = lines.find(l => l.statType === 'batting')!;
  assert.equal(bat.sourcePlayerId, "3ecb3d19-76dd-4d37-b8a6-3fe21cecc3fa");
  assert.equal(bat.teamSide, "AWAY");
  assert.deepEqual(bat.stats, {"PA": 4, "AB": 4, "H": 1, "TB": 3, "3B": 1, "R": 1, "LOB": 2, "GP": 1});
  const pit = lines.find(l => l.statType === 'pitching')!;
  assert.equal(pit.stats.OUTS_PITCHED, 6);
  assert.equal(pit.stats.ER, 11);
  assert.deepEqual(iscoreBoxScoreGame(BOX), { gameId: "82f2548d-290d-4b14-8db9-f06bd5551e22", gameStatusId: 3, scheduledDate: "2026-09-13T19:36:00Z", leagueName: "ALPB" });
});

test('an empty or unexpected payload gives no lines', () => {
  for (const payload of [null, {}, [], { gameStatState: { players: [] } }]) assert.deepEqual(iscoreBoxScoreLines(payload), []);
});
