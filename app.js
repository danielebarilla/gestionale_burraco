
/* Burraco — modalità sviluppo senza autenticazione */
const SUPABASE_URL = window.BURRACO_SUPABASE_URL || "";
const SUPABASE_ANON_KEY = window.BURRACO_SUPABASE_ANON_KEY || "";
const hasSupabase = !!(SUPABASE_URL && SUPABASE_ANON_KEY && window.supabase);
const sb = hasSupabase ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;

const state = {
  players: [],
  tournaments: [],
  currentTournament: null,
  editingPlayer: null,
  currentMatch: null
};

const $ = id => document.getElementById(id);

function toast(msg) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 2600);
}

function escapeHtml(s = "") {
  return String(s).replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));
}

function show(id) {
  $(id).classList.remove("hidden");
}

function hide(id) {
  $(id).classList.add("hidden");
}

async function init() {
  if (!hasSupabase) {
    toast("Configurazione mancante: controlla URL e chiave anonima di Supabase in config.js.");
    return;
  }

  hide("login-view");
  hide("pending-view");
  show("app-view");

  if ($("session-area")) {
    $("session-area").textContent = "Modalità sviluppo · accesso libero";
  }

  if ($("role-pill")) $("role-pill").textContent = "Sviluppo";
  if ($("role-description")) {
    $("role-description").textContent = "Modifiche abilitate per tutti.";
  }

  await loadAll();
}

async function loadAll() {
  const [p, t] = await Promise.all([
    sb.from("players").select("*").order("name"),
    sb.from("tournaments").select("*").order("created_at", { ascending: false })
  ]);

  if (p.error || t.error) {
    toast((p.error || t.error).message);
    return;
  }

  state.players = p.data || [];
  state.tournaments = t.data || [];

  renderPlayers();
  renderTournaments();
}

function renderPlayers() {
  const q = ($("player-search").value || "").toLowerCase();
  const list = state.players.filter(p => p.name.toLowerCase().includes(q));

  $("player-count").textContent = `${state.players.length} giocatori`;

  $("player-list").innerHTML = list.length
    ? list.map(p => `
      <div class="player-row">
        <div>
          <div class="player-name">${escapeHtml(p.name)}</div>
          <div class="subline">${escapeHtml(p.note || "")}</div>
        </div>
        <div>
          <button class="small-btn" data-edit-player="${p.id}">Modifica</button>
          <button class="small-btn danger" data-delete-player="${p.id}">×</button>
        </div>
      </div>
    `).join("")
    : `<div class="empty">Nessun giocatore presente.</div>`;

  document.querySelectorAll("[data-edit-player]").forEach(b => {
    b.onclick = () => editPlayer(b.dataset.editPlayer);
  });

  document.querySelectorAll("[data-delete-player]").forEach(b => {
    b.onclick = () => deletePlayer(b.dataset.deletePlayer);
  });
}

$("player-search").addEventListener("input", renderPlayers);

$("add-player").onclick = () => {
  state.editingPlayer = null;
  $("player-dialog-title").textContent = "Nuovo giocatore";
  $("p-name").value = "";
  $("p-note").value = "";
  $("player-dialog").showModal();
};

function editPlayer(id) {
  const p = state.players.find(x => x.id === id);
  if (!p) return;

  state.editingPlayer = p;
  $("player-dialog-title").textContent = "Modifica giocatore";
  $("p-name").value = p.name;
  $("p-note").value = p.note || "";
  $("player-dialog").showModal();
}

$("player-form").addEventListener("submit", async e => {
  e.preventDefault();

  const payload = {
    name: $("p-name").value.trim(),
    note: $("p-note").value.trim()
  };

  const r = state.editingPlayer
    ? await sb.from("players").update(payload).eq("id", state.editingPlayer.id)
    : await sb.from("players").insert(payload);

  if (r.error) {
    toast(r.error.message);
    return;
  }

  $("player-dialog").close();
  await loadAll();
  toast("Giocatore salvato");
});

async function deletePlayer(id) {
  if (!confirm("Eliminare questo giocatore dall’anagrafica?")) return;

  const { error } = await sb.from("players").delete().eq("id", id);

  if (error) {
    toast(error.message);
  } else {
    await loadAll();
    toast("Giocatore eliminato");
  }
}

$("new-tournament").onclick = () => {
  $("t-name").value = "";
  $("t-date").value = new Date().toISOString().slice(0, 10);
  $("tournament-dialog").showModal();
};

$("tournament-form").addEventListener("submit", async e => {
  e.preventDefault();

  const payload = {
    name: $("t-name").value.trim(),
    mode: $("t-mode").value,
    hands: Number($("t-hands").value),
    event_date: $("t-date").value || null,
    status: "open"
  };

  const { data, error } = await sb
    .from("tournaments")
    .insert(payload)
    .select()
    .single();

  if (error) {
    toast(error.message);
    return;
  }

  $("tournament-dialog").close();
  await loadAll();
  openTournament(data.id);
  toast("Torneo creato");
});

function renderTournaments() {
  $("tournament-list").innerHTML = state.tournaments.length
    ? state.tournaments.map(t => `
      <article class="tournament-card" data-open-tournament="${t.id}">
        <p class="eyebrow">${t.mode === "pairs" ? "TORNEO A COPPIE" : "TORNEO INDIVIDUALE"}</p>
        <h3>${escapeHtml(t.name)}</h3>
        <div class="card-meta">
          <span>${t.event_date || "Data da definire"}</span>
          <span>${t.hands} smazzate</span>
          <span class="status">${escapeHtml(t.status)}</span>
        </div>
      </article>
    `).join("")
    : `<div class="empty">Non ci sono ancora tornei. Crea il primo torneo con il pulsante in alto.</div>`;

  document.querySelectorAll("[data-open-tournament]").forEach(el => {
    el.onclick = () => openTournament(el.dataset.openTournament);
  });
}

async function openTournament(id) {
  const t = state.tournaments.find(x => x.id === id);
  if (!t) return;

  state.currentTournament = t;

  const { data: rounds, error } = await sb
    .from("rounds")
    .select("*,matches(*,match_scores(*))")
    .eq("tournament_id", id)
    .order("round_no");

  if (error) {
    toast(error.message);
    return;
  }

  hide("tournament-list");
  show("tournament-detail");
  renderTournamentDetail(rounds || []);
}

function renderTournamentDetail(rounds) {
  const t = state.currentTournament;

  $("tournament-detail").innerHTML = `
    <div class="detail-head">
      <div>
        <button id="back-tournaments" class="small-btn no-print">← Torna ai tornei</button>
        <p class="eyebrow" style="margin-top:15px">
          ${t.mode === "pairs" ? "COPPIE · 2 CONTRO 2" : "INDIVIDUALE · 1 CONTRO 1"}
        </p>
        <h2>${escapeHtml(t.name)}</h2>
        <p class="muted">${t.hands} smazzate · ${t.event_date || "Data non indicata"}</p>
      </div>
      <div class="detail-actions no-print">
        <button id="new-round" class="primary">＋ Nuovo turno</button>
        <button id="print-tournament" class="secondary">Stampa</button>
      </div>
    </div>

    <div class="panel" style="margin-bottom:18px">
      <h3>Classifica</h3>
      ${renderRanking(rounds)}
    </div>

    <h3>Turni e tavoli</h3>
    ${rounds.length
      ? rounds.map(r => renderRound(r, t)).join("")
      : '<div class="empty">Nessun turno creato. Aggiungi i partecipanti per generare il primo turno.</div>'}
  `;

  $("back-tournaments").onclick = () => {
    show("tournament-list");
    hide("tournament-detail");
    state.currentTournament = null;
  };

  $("print-tournament").onclick = () => window.print();
  $("new-round").onclick = openRoundDialog;

  document.querySelectorAll("[data-score-match]").forEach(b => {
    b.onclick = () => openScoreDialog(b.dataset.scoreMatch);
  });
}

function renderRanking(rounds) {
  const sums = {};

  for (const r of rounds) {
    for (const m of (r.matches || [])) {
      for (const s of (m.match_scores || [])) {
        const key = s.side_key;
        sums[key] ??= { name: s.side_label, mp: 0, vp: 0 };
        sums[key].mp += s.match_points || 0;
        sums[key].vp += s.victory_points || 0;
      }
    }
  }

  const rows = Object.values(sums).sort(
    (a, b) => b.vp - a.vp || b.mp - a.mp
  );

  return rows.length
    ? `
      <table class="ranking">
        <thead>
          <tr><th>Pos.</th><th>Concorrente</th><th>MP</th><th>VP</th></tr>
        </thead>
        <tbody>
          ${rows.map((x, i) => `
            <tr>
              <td>${i + 1}</td>
              <td>${escapeHtml(x.name)}</td>
              <td>${x.mp}</td>
              <td><strong>${x.vp}</strong></td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    `
    : '<p class="muted">La classifica comparirà dopo il primo risultato.</p>';
}

function renderRound(r, t) {
  const matches = (r.matches || []).map(m => {
    const a = (m.match_scores || []).find(s => s.side_key === "A");
    const b = (m.match_scores || []).find(s => s.side_key === "B");

    return `
      <div class="match-card">
        <div class="match-title">Tavolo ${m.table_no}</div>
        <div class="match-sides">
          <div class="match-side">${escapeHtml(m.side_a_label)}</div>
          <div class="match-score">${a ? `${a.match_points} · ${b?.match_points ?? "—"}` : "VS"}</div>
          <div class="match-side" style="text-align:right">${escapeHtml(m.side_b_label)}</div>
        </div>
        <div class="match-footer">
          <span>${a ? `VP ${a.victory_points} – ${b?.victory_points ?? "—"}` : "Risultato da inserire"}</span>
          <button class="small-btn" data-score-match="${m.id}">${a ? "Modifica" : "Inserisci score"}</button>
        </div>
      </div>
    `;
  }).join("");

  return `
    <article class="round-card">
      <div class="round-title">
        <h3>Turno ${r.round_no}</h3>
        <span class="status">${matches ? `${(r.matches || []).length} tavoli` : ""}</span>
      </div>
      <div class="match-grid">${matches}</div>
      ${r.rest_names?.length
        ? `<p class="subline" style="margin-top:12px">Riposo: ${escapeHtml(r.rest_names.join(", "))}</p>`
        : ""}
    </article>
  `;
}

function openRoundDialog() {
  $("round-player-picker").innerHTML = state.players.map(p => `
    <label class="picker-item">
      <input type="checkbox" value="${p.id}" checked>
      ${escapeHtml(p.name)}
    </label>
  `).join("");

  $("round-dialog").showModal();
}

$("round-form").addEventListener("submit", async e => {
  e.preventDefault();

  const ids = [...$("round-player-picker").querySelectorAll("input:checked")]
    .map(x => x.value);

  const required = state.currentTournament.mode === "pairs" ? 4 : 2;

  if (ids.length < required) {
    toast(`Servono almeno ${required} giocatori.`);
    return;
  }

  const { data: existing } = await sb
    .from("rounds")
    .select("round_no")
    .eq("tournament_id", state.currentTournament.id)
    .order("round_no", { ascending: false })
    .limit(1);

  const roundNo = (existing?.[0]?.round_no || 0) + 1;

  const { data: round, error } = await sb
    .from("rounds")
    .insert({
      tournament_id: state.currentTournament.id,
      round_no: roundNo
    })
    .select()
    .single();

  if (error) {
    toast(error.message);
    return;
  }

  const shuffled = [...ids].sort(() => Math.random() - 0.5);
  const groupSize = state.currentTournament.mode === "pairs" ? 4 : 2;
  const complete = shuffled.length - (shuffled.length % groupSize);
  const matches = [];
  const rest = shuffled.slice(complete);

  for (let i = 0; i < complete; i += groupSize) {
    const names = shuffled.slice(i, i + groupSize).map(
      id => state.players.find(p => p.id === id)?.name || ""
    );

    let a, b;

    if (groupSize === 4) {
      a = `${names[0]} / ${names[1]}`;
      b = `${names[2]} / ${names[3]}`;
    } else {
      a = names[0];
      b = names[1];
    }

    matches.push({
      round_id: round.id,
      table_no: matches.length + 1,
      side_a_label: a,
      side_b_label: b,
      side_a_player_ids: shuffled.slice(i, i + groupSize / 2),
      side_b_player_ids: shuffled.slice(i + groupSize / 2, i + groupSize)
    });
  }

  if (matches.length) {
    const { error: me } = await sb.from("matches").insert(matches);
    if (me) {
      toast(me.message);
      return;
    }
  }

  if (rest.length) {
    await sb.from("rounds")
      .update({
        rest_names: rest.map(id => state.players.find(p => p.id === id)?.name || "")
      })
      .eq("id", round.id);
  }

  $("round-dialog").close();
  await openTournament(state.currentTournament.id);
  toast("Turno generato");
});

function scoreTable(hands, delta) {
  const abs = Math.abs(delta);

  const ranges = hands === 3
    ? [[50,10],[150,11],[250,12],[350,13],[500,14],[650,15],[800,16],[1000,17],[1250,18],[1500,19],[Infinity,20]]
    : [[100,10],[300,11],[500,12],[700,13],[900,14],[1100,15],[1300,16],[1500,17],[1700,18],[2000,19],[Infinity,20]];

  const points = (ranges.find(r => abs <= r[0]) || ranges[ranges.length - 1])[1];

  return delta >= 0
    ? [points, 20 - points]
    : [20 - points, points];
}

async function openScoreDialog(matchId) {
  const { data: m, error } = await sb
    .from("matches")
    .select("*,rounds(tournament_id)")
    .eq("id", matchId)
    .single();

  if (error) {
    toast(error.message);
    return;
  }

  state.currentMatch = m;

  $("score-match-label").textContent =
    `Tavolo ${m.table_no} · ${m.side_a_label} contro ${m.side_b_label}`;

  const t = state.currentTournament;

  $("score-inputs").innerHTML = `
    <div class="score-line">
      <label>${escapeHtml(m.side_a_label)}
        <input id="score-a" type="number" step="1" value="0" required>
      </label>
      <label>Match Points
        <input id="score-a-total" type="number" value="0" disabled>
      </label>
    </div>
    <div class="score-line">
      <label>${escapeHtml(m.side_b_label)}
        <input id="score-b" type="number" step="1" value="0" required>
      </label>
      <label>Match Points
        <input id="score-b-total" type="number" value="0" disabled>
      </label>
    </div>
    <p class="subline">
      Inserisci il totale MP di ciascun lato al termine della partita.
      I VP vengono calcolati automaticamente in base alla differenza.
    </p>
    <div id="score-preview" class="notice">
      Differenza: 0 · Victory Points: 10 – 10
    </div>
  `;

  const { data: old } = await sb
    .from("match_scores")
    .select("*")
    .eq("match_id", matchId);

  if (old?.length) {
    $("score-a").value = old.find(x => x.side_key === "A")?.match_points || 0;
    $("score-b").value = old.find(x => x.side_key === "B")?.match_points || 0;
  }

  const preview = () => {
    const a = Number($("score-a").value) || 0;
    const b = Number($("score-b").value) || 0;
    const vp = scoreTable(t.hands, a - b);

    $("score-a-total").value = a;
    $("score-b-total").value = b;
    $("score-preview").textContent =
      `Differenza: ${Math.abs(a - b)} · Victory Points: ${vp[0]} – ${vp[1]}`;
  };

  $("score-a").oninput = preview;
  $("score-b").oninput = preview;
  preview();

  $("score-dialog").showModal();
}

$("score-form").addEventListener("submit", async e => {
  e.preventDefault();

  if (!state.currentMatch) return;

  const m = state.currentMatch;
  const t = state.currentTournament;
  const a = Number($("score-a").value);
  const b = Number($("score-b").value);

  if (!Number.isFinite(a) || !Number.isFinite(b) || a < 0 || b < 0) {
    toast("Inserisci punteggi MP validi.");
    return;
  }

  const vp = scoreTable(t.hands, a - b);

  const payload = [
    {
      match_id: m.id,
      side_key: "A",
      side_label: m.side_a_label,
      match_points: a,
      victory_points: vp[0]
    },
    {
      match_id: m.id,
      side_key: "B",
      side_label: m.side_b_label,
      match_points: b,
      victory_points: vp[1]
    }
  ];

  const { error } = await sb
    .from("match_scores")
    .upsert(payload, { onConflict: "match_id,side_key" });

  if (error) {
    toast(error.message);
    return;
  }

  $("score-dialog").close();
  await openTournament(t.id);
  toast("Risultato salvato");
});

document.querySelectorAll(".tab").forEach(b => {
  b.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach(x => {
      x.classList.toggle("active", x === b);
    });

    document.querySelectorAll(".tab-panel").forEach(x => {
      x.classList.add("hidden");
    });

    show(`tab-${b.dataset.tab}`);
  });
});

document.querySelectorAll("[data-close]").forEach(b => {
  b.onclick = () => $(b.dataset.close).close();
});

init();
