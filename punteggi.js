/* Victory points e classifica. Nessuna dipendenza dal browser. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Punteggi = factory();
})(typeof self !== "undefined" ? self : this, function () {
  // [differenza massima, victory points di chi vince]. Oltre l'ultima soglia è 20-0.
  const TABLES = {
    3: [[50, 10], [150, 11], [250, 12], [350, 13], [500, 14], [650, 15], [800, 16], [1000, 17], [1250, 18], [1500, 19]],
    4: [[100, 10], [300, 11], [500, 12], [700, 13], [900, 14], [1100, 15], [1300, 16], [1500, 17], [1700, 18], [2000, 19]]
  };

  /** Victory points delle due parti, data la differenza `a - b`. */
  function victoryPoints(hands, delta) {
    const row = TABLES[hands].find(([limit]) => Math.abs(delta) <= limit);
    const win = row ? row[1] : 20;
    return delta >= 0 ? [win, 20 - win] : [20 - win, win];
  }

  /** Righe della tabella da stampare sul segnapunti: { from, to, vp }. */
  function victoryRows(hands) {
    const rows = TABLES[hands].map(([to, win], i, all) => ({
      from: i ? all[i - 1][0] + 5 : 0, to, vp: `${win}-${20 - win}`
    }));
    return [...rows, { from: "Oltre", to: rows.at(-1).to, vp: "20-0" }];
  }

  /**
   * Classifica per singolo giocatore: ognuno riceve per intero i victory points della sua parte.
   * `matches`: tavoli con side_*_player_ids e match_scores. A parità di VP contano i punti partita.
   */
  function ranking(playerIds, matches) {
    const rows = new Map(playerIds.map(id => [id, { id, played: 0, won: 0, mp: 0, vp: 0 }]));
    for (const m of matches) {
      const score = side => (m.match_scores || []).find(s => s.side_key === side);
      const a = score("A");
      const b = score("B");
      if (!a || !b) continue;
      for (const [ids, mine, other] of [[m.side_a_player_ids, a, b], [m.side_b_player_ids, b, a]]) {
        for (const id of ids || []) {
          if (!rows.has(id)) rows.set(id, { id, played: 0, won: 0, mp: 0, vp: 0 });
          const row = rows.get(id);
          row.played += 1;
          row.won += mine.match_points > other.match_points ? 1 : 0;
          row.mp += mine.match_points;
          row.vp += mine.victory_points;
        }
      }
    }
    const list = [...rows.values()].sort((x, y) => y.vp - x.vp || y.mp - x.mp);
    list.forEach((row, i) => {
      const prev = list[i - 1];
      row.position = prev && prev.vp === row.vp && prev.mp === row.mp ? prev.position : i + 1;
    });
    return list;
  }

  return { victoryPoints, victoryRows, ranking };
});
