const test = require("node:test");
const assert = require("node:assert");
const { victoryPoints, victoryRows, ranking, normalizePrize, prizePool, awards } = require("../punteggi.js");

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

const sum = list => list.reduce((a, b) => a + b, 0);

test("montepremi: senza importi si usa il suggerimento, senza perdere centesimi", () => {
  const p = prizePool({ fee: 15, expenses: 50, amounts: [null, null, null] }, 10);
  assert.deepEqual([p.income, p.expenses, p.pool, p.missing, p.left], [15000, 5000, 10000, 0, 0]);
  assert.deepEqual(p.prizes, [4500, 3500, 2000]);
  for (const n of [3, 4, 5]) {
    const { prizes, pool, left } = prizePool({ fee: 7.77, expenses: 3.1, amounts: Array(n).fill(null) }, 6);
    assert.equal(sum(prizes), pool);
    assert.equal(left, 0);
    assert.ok(prizes.every((x, i) => !i || x <= prizes[i - 1]));
  }
});

test("montepremi: gli importi scelti restano, il resto va alle caselle vuote", () => {
  const p = prizePool({ fee: 10, expenses: 0, amounts: [45, null, null] }, 10);
  assert.deepEqual(p.prizes, [4500, 3500, 2000]);
  const q = prizePool({ fee: 10, expenses: 0, amounts: [67, null, 0] }, 10);
  assert.deepEqual([q.prizes, q.left], [[6700, 3300, 0], 0]);
  assert.deepEqual(prizePool({ fee: 10, expenses: 0, amounts: [50, null, null, null] }, 10).prizes, [5000, 2500, 1667, 833]);
  assert.equal(prizePool({ fee: 10, expenses: 0, amounts: [50, 20, 10] }, 10).left, 2000);
  assert.equal(prizePool({ fee: 10, expenses: 0, amounts: [80, 40, null] }, 10).left, -2000);
  const loss = prizePool({ fee: 5, expenses: 100, amounts: [null, null, null] }, 4);
  assert.deepEqual([loss.pool, loss.missing, loss.prizes], [0, 8000, [0, 0, 0]]);
});

test("montepremi salvati con la prima versione: stessi premi", () => {
  const old = normalizePrize({ fee: 15, rent: 30, catering: 20.5, cleaning: 10, shares: [50, 30, 20] }, 10);
  assert.deepEqual(old, { fee: 15, expenses: 60.5, amounts: [44.75, 26.85, 17.9] });
  assert.equal(prizePool(old, 10).left, 0);
  assert.equal(normalizePrize(null, 10), null);
});

test("premi: il pari merito divide i premi delle posizioni occupate", () => {
  const row = (id, vp, mp = 0) => ({ id, vp, mp });
  const list = awards({ rows: [row("a", 30), row("b", 20), row("c", 20), row("d", 5)], prizes: [500, 300, 200] });
  assert.deepEqual(list.map(x => [x.position, x.ids[0], x.amount]), [[1, "a", 500], [2, "b", 250], [2, "c", 250]]);
  const last = awards({ rows: [row("a", 30), row("b", 20), row("c", 10), row("d", 10)], prizes: [500, 300, 201] });
  assert.deepEqual(last.slice(2).map(x => x.amount), [101, 100]);
});

test("premi con coppie fisse: vince la coppia", () => {
  const rows = [["a", 12], ["b", 12], ["c", 15], ["d", 5], ["e", 8], ["f", 8]].map(([id, vp]) => ({ id, vp, mp: 0 }));
  const list = awards({ rows, prizes: [500, 300, 200], fixed: true, order: ["a", "b", "c", "d", "e", "f"] });
  assert.deepEqual(list.map(x => [x.ids.join(""), x.amount]), [["ab", 500], ["cd", 300], ["ef", 200]]);
});
