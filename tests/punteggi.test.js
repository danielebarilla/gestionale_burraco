const test = require("node:test");
const assert = require("node:assert");
const { victoryPoints, victoryRows, ranking, normalizePrize, prizePool, pairTotals, awards } = require("../punteggi.js");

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

const suggest = (fee, players, expenses = 0, winners = 3) =>
  prizePool({ fee, expenses, amounts: Array(winners).fill(null) }, players);

test("montepremi: il suggerimento è in multipli della quota", () => {
  const p = suggest(5, 20);
  assert.deepEqual([p.income, p.expenses, p.pool, p.missing, p.leftover], [10000, 0, 10000, 0, 0]);
  assert.deepEqual(p.prizes, [4500, 3500, 2000]);
  assert.deepEqual(suggest(5, 16).prizes, [3500, 3000, 1500]);
  assert.deepEqual(suggest(6, 10).prizes, [3000, 1800, 1200]);
});

test("montepremi: se la quota non basta si usa un suo divisore, poi il resto va alle spese", () => {
  const thirds = suggest(6, 12, 9);
  assert.equal(thirds.leftover, 0);
  assert.ok(thirds.prizes.every(x => x % 300 === 0));
  const halves = suggest(6, 12, 8);
  assert.equal(halves.leftover, 0);
  assert.ok(halves.prizes.every(x => x % 200 === 0));
  const five = suggest(5, 12, 8);
  assert.ok(five.prizes.every(x => x % 500 === 0));
  assert.deepEqual([five.leftover, five.typedExpenses, five.expenses, five.pool], [200, 800, 1000, 5000]);
});

test("montepremi: suggerimenti sempre pagabili, decrescenti e mai oltre il totale", () => {
  for (const fee of [1, 2, 5, 6, 7, 7.5, 10, 12, 15, 20, 25]) {
    for (let players = 4; players <= 60; players += 2) {
      for (const expenses of [0, 13, 40]) {
        for (const winners of [3, 4, 5]) {
          const { prizes, pool, leftover: left, income, expenses: spent, missing } = suggest(fee, players, expenses, winners);
          assert.equal(sum(prizes), pool);
          assert.equal(pool + spent, income + missing);
          assert.ok(left >= 0 && left < fee * 100, `${fee} ${players} ${expenses} ${winners}: ${prizes} resto ${left}`);
          assert.ok(prizes.every((x, i) => !i || x <= prizes[i - 1]));
          if (pool >= fee * 100 * 15) assert.ok(prizes.every((x, i) => !i || x < prizes[i - 1]));
        }
      }
    }
  }
});

test("montepremi: gli importi scelti restano, il resto va alle caselle vuote", () => {
  const make = amounts => prizePool({ fee: 10, expenses: 0, amounts }, 10);
  assert.deepEqual(make([50, null, null]).prizes, [5000, 3000, 2000]);
  assert.deepEqual([make([67, null, 0]).prizes, make([67, null, 0]).leftover], [[6700, 3200, 0], 100]);
  const less = make([50, 20, 10]);
  assert.deepEqual([less.pool, less.expenses, less.over], [8000, 2000, 0]);
  assert.deepEqual([make([80, 40, null]).over, make([80, 40, null]).leftover], [2000, 0]);
  const loss = suggest(5, 4, 100);
  assert.deepEqual([loss.pool, loss.missing, loss.prizes], [0, 8000, [0, 0, 0]]);
});

test("montepremi salvati con la prima versione: stessi premi", () => {
  const old = normalizePrize({ fee: 15, rent: 30, catering: 20.5, cleaning: 10, shares: [50, 30, 20] }, 10);
  assert.deepEqual(old, { fee: 15, expenses: 60.5, amounts: [44.75, 26.85, 17.9] });
  assert.equal(prizePool(old, 10).leftover, 0);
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
  const pairs = [{ ids: ["c", "d"], vp: 20, mp: 0 }, { ids: ["a", "b"], vp: 24, mp: 0 }, { ids: ["e", "f"], vp: 16, mp: 0 }];
  const list = awards({ rows: [], prizes: [500, 300, 200], pairs });
  assert.deepEqual(list.map(x => [x.ids.join(""), x.amount]), [["ab", 500], ["cd", 300], ["ef", 200]]);
});

const played = (a, b, vpA, vpB) => ({
  side_a_player_ids: a, side_b_player_ids: b,
  match_scores: vpA == null ? [] : [
    { side_key: "A", victory_points: vpA, match_points: vpA * 10 },
    { side_key: "B", victory_points: vpB, match_points: vpB * 10 }
  ]
});
const totals = (order, rounds) => pairTotals(order, rounds).map(p => [p.ids.join(""), p.vp]);

test("coppie fisse: i punti fatti prima di una sostituzione restano validi per la coppia", () => {
  const first = [played(["b", "a"], ["c", "d"], 15, 5)];
  assert.deepEqual(totals(["a", "x", "c", "d"], [first, [played(["c", "d"], ["a", "x"], 8, 12)]]), [["ax", 54], ["cd", 26]]);
  // Sostituito anche il secondo componente, uno alla volta o insieme.
  assert.deepEqual(totals(["y", "x", "c", "d"],
    [first, [played(["a", "x"], ["c", "d"], 12, 8)], [played(["x", "y"], ["d", "c"])]]), [["yx", 54], ["cd", 26]]);
  assert.deepEqual(totals(["y", "x", "c", "d"], [first, [played(["x", "y"], ["d", "c"], 10, 10)]]), [["yx", 50], ["cd", 30]]);
});

test("coppie fisse: chi rientra in un'altra coppia non ne sposta i punti", () => {
  const rounds = [
    [played(["a", "b"], ["c", "d"], 20, 0), played(["e"], ["f"], 11, 9)],
    [played(["a", "x"], ["e", "b"], 12, 8), played(["c"], ["d"], 10, 10)]
  ];
  assert.deepEqual(totals(["a", "x", "c", "d", "e", "b"], rounds), [["ax", 64], ["cd", 20], ["eb", 36]]);
});
