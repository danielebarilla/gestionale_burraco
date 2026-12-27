/* Sorteggio dei tavoli. Nessuna dipendenza dal browser: si prova con `node --test tests/*.test.js`.
 *
 * Un tavolo è { a: [id, id], b: [id, id] }; il tavolo zoppo è { a: [id], b: [id] }.
 *
 * Le coppie di ogni turno vengono dal metodo del girone all'italiana applicato a un ordine
 * casuale dei giocatori. Così, finché i turni non superano `maxRounds`, nessuno ritrova lo
 * stesso compagno (coppie variabili) e nessuna coppia ritrova la stessa coppia (coppie fisse).
 * Fra i sorteggi possibili si sceglie quello che ripete meno gli incontri dei tornei passati.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Sorteggio = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const key = (x, y) => (x < y ? `${x}|${y}` : `${y}|${x}`);
  const pairKey = pair => [...pair].sort().join("+");
  const bump = (map, k) => map.set(k, (map.get(k) || 0) + 1);
  const count = (map, k) => map.get(k) || 0;

  function shuffle(list, rng = Math.random) {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  /** Quante volte si sono già verificati compagni, avversari, sfide fra coppie e tavoli zoppi. */
  function tally(tables) {
    const t = { partners: new Map(), opponents: new Map(), duels: new Map(), lame: new Map() };
    for (const table of tables) {
      if (table.a.length === 2) {
        bump(t.partners, key(...table.a));
        bump(t.partners, key(...table.b));
        bump(t.duels, key(pairKey(table.a), pairKey(table.b)));
      } else {
        [...table.a, ...table.b].forEach(id => bump(t.lame, id));
      }
      for (const x of table.a) for (const y of table.b) bump(t.opponents, key(x, y));
    }
    return t;
  }

  /** Turni possibili prima che una ripetizione diventi inevitabile. */
  function maxRounds(playerCount, fixed) {
    if (!fixed) return playerCount - 1;
    const pairs = playerCount / 2;
    return pairs % 2 ? pairs : pairs - 1;
  }

  /** Girone all'italiana: abbinamenti del turno `round`; con un numero dispari uno resta fuori. */
  function roundRobin(items, round) {
    const list = items.length % 2 ? [...items, null] : items;
    const last = list.length - 1;
    const at = i => list[(i + round) % last];
    const couples = [[list[last], at(0)]];
    for (let i = 1; i <= (last - 1) / 2; i++) couples.push([at(i), at(last - i)]);
    return couples;
  }

  const toPairs = order => {
    const pairs = [];
    for (let i = 0; i < order.length; i += 2) pairs.push([order[i], order[i + 1]]);
    return pairs;
  };

  /** Migliora un ordine casuale scambiando due posizioni alla volta finché il costo scende. */
  function improve(items, cost, rng, steps) {
    let best = items;
    let bestCost = cost(best);
    for (let s = 0; s < steps && bestCost > 0; s++) {
      const next = [...best];
      const i = Math.floor(rng() * next.length);
      const j = Math.floor(rng() * next.length);
      [next[i], next[j]] = [next[j], next[i]];
      const c = cost(next);
      if (c <= bestCost) [best, bestCost] = [next, c];
    }
    return { items: best, cost: bestCost };
  }

  function drawRound({ order, fixed, round, previous, past, rng = Math.random }) {
    const now = tally(previous);
    const tables = [];
    let lamePair = null;
    let cost = 0;
    let lameCost = 0; // Se qualcuno torna al tavolo zoppo si preferisce un altro sorteggio.

    if (fixed) {
      for (const [p, q] of roundRobin(toPairs(order), round)) {
        if (p && q) tables.push({ a: p, b: q });
        else lamePair = p || q;
      }
    } else {
      let pairs = shuffle(roundRobin(order, round), rng);
      if (pairs.length % 2) {
        // Al tavolo zoppo va chi ci è stato meno volte, prima in questo torneo e poi nei passati.
        const visits = pair => pair.reduce(
          (sum, id) => sum + count(now.lame, id) * 1000 + count(past.lame, id), 0);
        lamePair = pairs.reduce((best, pair) => (visits(pair) < visits(best) ? pair : best));
        lameCost = lamePair.reduce((sum, id) => sum + count(now.lame, id), 0) * 5000;
        pairs = pairs.filter(pair => pair !== lamePair);
      }
      const matchCost = (p, q) => {
        const duel = key(pairKey(p), pairKey(q));
        let c = count(now.duels, duel) * 10000 + count(past.duels, duel) * 1000;
        for (const x of p) for (const y of q) {
          const k = key(x, y);
          c += count(now.opponents, k) ** 2 * 100 + count(past.opponents, k);
        }
        return c;
      };
      const total = list => toPairs(list).reduce((sum, [p, q]) => sum + matchCost(p, q), 0);
      const seated = improve(pairs, total, rng, pairs.length > 2 ? pairs.length * 30 : 0);
      cost = seated.cost + lameCost;
      for (const [a, b] of toPairs(seated.items)) tables.push({ a, b });
    }

    const mixed = shuffle(tables, rng).map(t => {
      const [a, b] = shuffle([t.a, t.b], rng);
      return { a: shuffle(a, rng), b: shuffle(b, rng) };
    });
    if (lamePair) {
      const [x, y] = shuffle(lamePair, rng);
      mixed.push({ a: [x], b: [y] });
    }
    return { tables: mixed, cost };
  }

  function check(players) {
    if (new Set(players).size !== players.length) throw new Error("Un giocatore compare due volte.");
    if (players.length < 4) throw new Error("Servono almeno 4 giocatori.");
    if (players.length % 2) throw new Error("Il numero di giocatori deve essere pari.");
  }

  /**
   * Sorteggia un torneo intero.
   * `players`: id dei partecipanti; con `fixed` sono già in ordine di coppia (1-2, 3-4, ...).
   * `history`: tavoli dei tornei precedenti.
   * Restituisce { order, rounds }; `order` serve ad aggiungere altri turni con `drawExtraRound`.
   */
  function drawTournament({ players, fixed = false, rounds, history = [], rng = Math.random }) {
    check(players);
    const past = tally(history);
    const used = Math.min(rounds, maxRounds(players.length, fixed));
    const units = fixed ? toPairs(players) : players;
    const ids = fixed ? units.map(pairKey) : units;
    const seen = fixed ? past.duels : past.partners;
    const indexes = units.map((_, i) => i);

    const pastCost = list => {
      let c = 0;
      for (let r = 0; r < used; r++) {
        for (const [i, j] of roundRobin(list, r)) {
          if (i != null && j != null) c += count(seen, key(ids[i], ids[j])) ** 2;
        }
      }
      return c;
    };

    let best = null;
    for (let attempt = 0; attempt < 12; attempt++) {
      const found = improve(shuffle(indexes, rng), pastCost, rng, 400);
      const order = found.items.flatMap(i => units[i]);
      const drawn = [];
      let cost = found.cost * 1e6;
      for (let round = 0; round < rounds; round++) {
        const r = drawRound({ order, fixed, round, previous: drawn.flat(), past, rng });
        drawn.push(r.tables);
        cost += r.cost;
      }
      if (!best || cost < best.cost) best = { order, rounds: drawn, cost };
      if (best.cost === 0) break;
    }
    return { order: best.order, rounds: best.rounds };
  }

  /** Un turno in più per un torneo già sorteggiato. `drawn`: tavoli di ciascun turno esistente. */
  function drawExtraRound({ order, fixed = false, drawn, history = [], rng = Math.random }) {
    return drawRound({
      order, fixed, round: drawn.length, previous: drawn.flat(), past: tally(history), rng
    }).tables;
  }

  /** Coppie fisse a sorte, evitando i compagni già avuti. Restituisce gli id in ordine di coppia. */
  function drawPairs(players, history = [], rng = Math.random) {
    const past = tally(history);
    const cost = list => toPairs(list).reduce((s, p) => s + count(past.partners, key(...p)) ** 2, 0);
    return improve(shuffle(players, rng), cost, rng, 2000).items;
  }

  /**
   * Mette `incoming` al posto di `outgoing` nei tavoli senza risultato. Quelli già giocati non
   * cambiano: i punti restano a chi li ha fatti. Restituisce solo i tavoli modificati.
   */
  function substitute({ matches, outgoing, incoming }) {
    const swap = ids => ids.map(id => (id === outgoing ? incoming : id));
    return matches.filter(m => !m.played && [...m.a, ...m.b].includes(outgoing)).map(m => {
      if ([...m.a, ...m.b].includes(incoming)) throw new Error("Questa persona gioca già a uno di quei tavoli.");
      return { ...m, a: swap(m.a), b: swap(m.b) };
    });
  }

  return { substitute, drawTournament, drawExtraRound, drawPairs, maxRounds, tally };
});
