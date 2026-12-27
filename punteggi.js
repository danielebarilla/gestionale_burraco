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

  /** Quote del montepremi suggerite per numero di vincitori, in percentuale. */
  const SUGGESTED_SHARES = { 3: [45, 35, 20], 4: [40, 30, 20, 10], 5: [35, 25, 20, 12, 8] };

  const cents = euro => Math.round((Number(euro) || 0) * 100);

  /** Divide un importo in centesimi secondo i pesi, senza perdere né creare centesimi. */
  function split(total, weights) {
    const sum = weights.reduce((a, b) => a + b, 0);
    const exact = weights.map(w => (total * w) / sum);
    const parts = exact.map(Math.floor);
    const left = total - parts.reduce((a, b) => a + b, 0);
    // I centesimi avanzati vanno a chi ha perso di più con l'arrotondamento.
    exact.map((x, i) => [x - parts[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1])
      .slice(0, left).forEach(([, i]) => { parts[i] += 1; });
    return parts;
  }

  /**
   * Porta alla forma attuale { fee, expenses, amounts } i montepremi salvati con la prima versione,
   * che avevano tre voci di spesa e premi in percentuale. Gli importi dei premi restano gli stessi.
   */
  function normalizePrize(prize, playerCount) {
    if (!prize?.shares) return prize || null;
    const expenses = cents(prize.rent) + cents(prize.catering) + cents(prize.cleaning);
    const pool = Math.max(0, cents(prize.fee) * playerCount - expenses);
    return { fee: prize.fee, expenses: expenses / 100, amounts: split(pool, prize.shares).map(c => c / 100) };
  }

  /**
   * Conti del montepremi, in centesimi. `prize`: { fee, expenses, amounts }, importi in euro.
   * Un premio null vale quanto suggerito: ciò che resta del montepremi, diviso secondo le quote suggerite.
   * `left` è quanto avanza dopo i premi; negativo se superano il montepremi.
   */
  function prizePool(prize, playerCount) {
    const income = cents(prize.fee) * playerCount;
    const expenses = cents(prize.expenses);
    const pool = Math.max(0, income - expenses);
    const prizes = prize.amounts.map(a => (a == null ? null : cents(a)));
    const open = prizes.flatMap((p, i) => (p == null ? [i] : []));
    if (open.length) {
      const rest = Math.max(0, pool - prizes.reduce((a, b) => a + (b || 0), 0));
      const shares = SUGGESTED_SHARES[prizes.length];
      split(rest, open.map(i => shares[i])).forEach((amount, k) => { prizes[open[k]] = amount; });
    }
    const left = pool - prizes.reduce((a, b) => a + b, 0);
    return { income, expenses, pool, missing: Math.max(0, expenses - income), prizes, left };
  }

  /**
   * Righe premiate: { position, ids, amount } con l'importo in centesimi per tutta la riga.
   * Con le coppie fisse (`order` in ordine di coppia) vince la coppia; altrimenti il singolo.
   * Chi è a pari merito divide in parti uguali i premi delle posizioni che occupa.
   */
  function awards({ rows, prizes, fixed = false, order = [] }) {
    let units = rows.map(r => ({ ids: [r.id], vp: r.vp, mp: r.mp }));
    if (fixed) {
      const byId = new Map(rows.map(r => [r.id, r]));
      units = [];
      for (let i = 0; i < order.length; i += 2) {
        const [a, b] = [byId.get(order[i]), byId.get(order[i + 1])];
        units.push({ ids: [a.id, b.id], vp: a.vp + b.vp, mp: a.mp + b.mp });
      }
      units.sort((x, y) => y.vp - x.vp || y.mp - x.mp);
    }
    const out = [];
    for (let i = 0; i < units.length && i < prizes.length;) {
      let end = i;
      while (end < units.length && units[end].vp === units[i].vp && units[end].mp === units[i].mp) end++;
      const total = prizes.slice(i, end).reduce((a, b) => a + b, 0);
      const parts = split(total, Array(end - i).fill(1));
      parts.forEach((amount, k) => out.push({ position: i + 1, ids: units[i + k].ids, amount }));
      i = end;
    }
    return out;
  }

  return { victoryPoints, victoryRows, ranking, normalizePrize, prizePool, awards };
});
