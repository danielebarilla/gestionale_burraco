const test = require("node:test");
const assert = require("node:assert");
const { victoryPoints, victoryRows, ranking } = require("../punteggi.js");

test("soglie dei victory points", () => {
  assert.deepEqual(victoryPoints(3, 0), [10, 10]);
  assert.deepEqual(victoryPoints(3, 50), [10, 10]);
  assert.deepEqual(victoryPoints(3, 55), [11, 9]);
  assert.deepEqual(victoryPoints(3, -1500), [1, 19]);
  assert.deepEqual(victoryPoints(3, 1505), [20, 0]);
  assert.deepEqual(victoryPoints(4, 100), [10, 10]);
  assert.deepEqual(victoryPoints(4, -2005), [0, 20]);
});

test("la tabella a 3 mani è quella del segnapunti cartaceo", () => {
  assert.deepEqual(victoryRows(3).map(r => `${r.from} ${r.to} ${r.vp}`), [
    "0 50 10-10", "55 150 11-9", "155 250 12-8", "255 350 13-7", "355 500 14-6", "505 650 15-5",
    "655 800 16-4", "805 1000 17-3", "1005 1250 18-2", "1255 1500 19-1", "Oltre 1500 20-0"]);
});

test("classifica: punti interi a ogni giocatore, tavolo zoppo compreso", () => {
  const score = (a, b, va, vb) => [
    { side_key: "A", match_points: a, victory_points: va },
    { side_key: "B", match_points: b, victory_points: vb }];
  const rows = ranking(["a", "b", "c", "d", "e", "f"], [
    { side_a_player_ids: ["a", "b"], side_b_player_ids: ["c", "d"], match_scores: score(1000, 800, 12, 8) },
    { side_a_player_ids: ["e"], side_b_player_ids: ["f"], match_scores: score(100, 1700, 0, 20) },
    { side_a_player_ids: ["a", "c"], side_b_player_ids: ["b", "d"], match_scores: [] }]);
  assert.deepEqual(rows.map(r => [r.id, r.position, r.vp, r.won, r.played]), [
    ["f", 1, 20, 1, 1], ["a", 2, 12, 1, 1], ["b", 2, 12, 1, 1],
    ["c", 4, 8, 0, 1], ["d", 4, 8, 0, 1], ["e", 6, 0, 0, 1]]);
});
