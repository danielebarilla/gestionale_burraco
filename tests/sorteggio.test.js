const test = require("node:test");
const assert = require("node:assert");
const { drawTournament, drawExtraRound, drawPairs, substitute, maxRounds, tally } = require("../sorteggio.js");

const ids = n => Array.from({ length: n }, (_, i) => `g${String(i).padStart(2, "0")}`);
const max = map => Math.max(0, ...map.values());

function assertComplete(tables, n) {
  const seated = tables.flatMap(t => [...t.a, ...t.b]);
  assert.equal(seated.length, n);
  assert.equal(new Set(seated).size, n);
  const lame = tables.filter(t => t.a.length === 1);
  assert.equal(lame.length, n % 4 ? 1 : 0);
  if (lame.length) assert.equal(tables.at(-1), lame[0]);
  assert.ok(tables.every(t => t.a.length === t.b.length));
}

for (const n of [4, 6, 8, 10, 12, 14, 16, 22, 40]) {
  test(`coppie variabili, ${n} giocatori: mai lo stesso compagno`, () => {
    const rounds = maxRounds(n, false);
    const d = drawTournament({ players: ids(n), rounds });
    assert.equal(d.rounds.length, rounds);
    d.rounds.forEach(r => assertComplete(r, n));
    const t = tally(d.rounds.flat());
    assert.equal(max(t.partners), 1);
    assert.equal(max(t.duels), 1);
  });

  test(`coppie fisse, ${n} giocatori: compagni stabili e mai la stessa sfida`, () => {
    const players = ids(n);
    const d = drawTournament({ players, fixed: true, rounds: maxRounds(n, true) });
    d.rounds.forEach(r => assertComplete(r, n));
    const t = tally(d.rounds.flat());
    assert.equal(max(t.duels), 1);
    assert.ok(max(t.lame) <= 1);
    const partner = id => players[players.indexOf(id) ^ 1];
    for (const { a, b } of d.rounds.flat()) {
      if (a.length === 2) [a, b].forEach(p => assert.equal(partner(p[0]), p[1]));
      else assert.equal(partner(a[0]), b[0]);
    }
  });
}

test("il tavolo zoppo ruota: nessuno ci torna finché altri non ci sono stati", () => {
  const d = drawTournament({ players: ids(10), rounds: 4 });
  assert.equal(max(tally(d.rounds.flat()).lame), 1);
});

test("tornei successivi: si evitano i compagni dei tornei passati", () => {
  const history = [];
  for (let i = 0; i < 3; i++) {
    history.push(...drawTournament({ players: ids(16), rounds: 3, history }).rounds.flat());
  }
  assert.equal(max(tally(history).partners), 1);
});

test("coppie fisse in tornei successivi: si evitano le sfide passate", () => {
  const history = [];
  for (let i = 0; i < 2; i++) {
    history.push(...drawTournament({ players: ids(16), fixed: true, rounds: 3, history }).rounds.flat());
  }
  assert.equal(max(tally(history).duels), 1);
});

test("un turno aggiunto non ripete i compagni", () => {
  const d = drawTournament({ players: ids(12), rounds: 3 });
  const drawn = [...d.rounds];
  while (drawn.length < maxRounds(12, false)) drawn.push(drawExtraRound({ order: d.order, drawn }));
  assert.equal(max(tally(drawn.flat()).partners), 1);
});

test("il sorteggio è casuale", () => {
  const seen = new Set();
  for (let i = 0; i < 20; i++) {
    seen.add(JSON.stringify(drawTournament({ players: ids(8), rounds: 1 }).rounds));
  }
  assert.ok(seen.size > 10);
});

test("coppie a sorte evitano i compagni già avuti", () => {
  const history = drawTournament({ players: ids(12), rounds: 3 }).rounds.flat();
  const order = drawPairs(ids(12), history);
  const past = tally(history).partners;
  for (let i = 0; i < 12; i += 2) {
    assert.ok(!past.has([order[i], order[i + 1]].sort().join("|")));
  }
});

test("numeri non validi rifiutati", () => {
  assert.throws(() => drawTournament({ players: ids(7), rounds: 1 }), /pari/);
  assert.throws(() => drawTournament({ players: ids(2), rounds: 1 }), /almeno 4/);
});

test("sostituzione: cambia solo nei tavoli senza risultato", () => {
  const matches = [
    { a: ["a", "b"], b: ["c", "d"], played: true },
    { a: ["c", "a"], b: ["b", "d"], played: false },
    { a: ["e", "f"], b: ["g", "h"], played: false }
  ];
  assert.deepEqual(substitute({ matches, outgoing: "a", incoming: "x" }),
    [{ a: ["c", "x"], b: ["b", "d"], played: false }]);
  assert.throws(() => substitute({ matches, outgoing: "a", incoming: "d" }), /gioca già/);
});
