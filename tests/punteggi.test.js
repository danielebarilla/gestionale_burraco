const test = require("node:test");
const assert = require("node:assert");
const { victoryPoints, victoryRows, ranking, DEFAULT_SHARES, prizePool, awards } = require("../punteggi.js");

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

test("montepremi: quote meno spese, divise senza perdere centesimi", () => {
  for (const [n, shares] of Object.entries(DEFAULT_SHARES)) {
    assert.equal(shares.length, Number(n));
    assert.equal(shares.reduce((a, b) => a + b, 0), 100);
  }
  const p = prizePool({ fee: 15, rent: 30, catering: 20.5, cleaning: 10, shares: [50, 30, 20] }, 10);
  assert.deepEqual([p.income, p.expenses, p.pool, p.missing], [15000, 6050, 8950, 0]);
  assert.deepEqual(p.prizes, [4475, 2685, 1790]);
  const odd = prizePool({ fee: 0.25, shares: [35, 25, 20, 12, 8] }, 4).prizes;
  assert.equal(odd.reduce((a, b) => a + b, 0), 100);
  const loss = prizePool({ fee: 5, rent: 100, shares: [50, 30, 20] }, 4);
  assert.deepEqual([loss.pool, loss.missing, loss.prizes], [0, 8000, [0, 0, 0]]);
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
