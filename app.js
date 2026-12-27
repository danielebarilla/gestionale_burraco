/* Burraco: gestione tornei */
const SUPABASE_URL = window.BURRACO_SUPABASE_URL || "";
const SUPABASE_ANON_KEY = window.BURRACO_SUPABASE_ANON_KEY || "";
const hasSupabase = !!(SUPABASE_URL && SUPABASE_ANON_KEY && window.supabase);
const sb = hasSupabase ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;

const state = {
  user: null,
  profile: null,
  players: [],
  tournaments: [],
  currentTournament: null,
  rounds: [],
  editingPlayer: null,
  currentMatch: null,
  draft: { picked: [], history: [] },
  hasPrize: false
};

const SUITS = ["picche", "cuori", "fiori", "quadri"];
const DRAW_ORDER_MISSING = "Questo torneo è stato creato con la versione precedente: non si possono aggiungere turni.";

const $ = id => document.getElementById(id);
const isAdmin = () => state.profile?.role === "admin" && state.profile?.approved === true;
const show = id => $(id).classList.remove("hidden");
const hide = id => $(id).classList.add("hidden");
const playerName = id => state.players.find(p => p.id === id)?.name || "Giocatore eliminato";
const euro = cents => (cents / 100).toLocaleString("it-IT", {
  style: "currency", currency: "EUR", minimumFractionDigits: cents % 100 ? 2 : 0
});
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

let toastTimer;
function toast(msg) {
  const el = $("toast");
  el.textContent = msg;
  // Come popover il messaggio sta sopra anche alle finestre aperte.
  if (el.showPopover) {
    if (el.matches(":popover-open")) el.hidePopover();
    el.showPopover();
  }
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 4000);
}

function escapeHtml(s = "") {
  return String(s).replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}

function formatDate(iso) {
  if (!iso) return "Data da definire";
  return new Date(`${iso}T12:00:00`).toLocaleDateString("it-IT", {
    weekday: "long", day: "numeric", month: "long", year: "numeric"
  });
}

/* ---------- Carte ---------- */

const suitSvg = suit =>
  `<svg class="suit ${suit === "cuori" || suit === "quadri" ? "red" : ""}" aria-hidden="true"><use href="#${suit}"/></svg>`;

/** Indice d'angolo di una carta: numero e seme, ripetuto capovolto in basso. */
function corners(rank, suit) {
  const index = suit
    ? `<b>${escapeHtml(rank)}</b>${suitSvg(suit)}`
    : `<b class="jolly">${escapeHtml(rank)}</b>`;
  const red = suit === "cuori" || suit === "quadri" ? "red" : "";
  return `<span class="corner ${red}" aria-hidden="true">${index}</span>
    <span class="corner flip ${red}" aria-hidden="true">${index}</span>`;
}

/* ---------- Accesso ---------- */

async function init() {
  $("login-hand").innerHTML = SUITS
    .map(s => `<div class="card">${corners("A", s)}${suitSvg(s)}</div>`).join("");

  if (!hasSupabase) {
    show("login-view");
    $("login-error").textContent = "Configurazione mancante: controlla URL e chiave di Supabase in config.js.";
    return;
  }

  // Il callback non deve attendere altre chiamate a Supabase: bloccherebbe il client.
  sb.auth.onAuthStateChange((_event, session) => {
    setTimeout(() => (session ? acceptSession(session.user) : resetSession()), 0);
  });
}

async function acceptSession(user) {
  if (state.user?.id === user.id) return;
  state.user = user;

  const { data: profile, error } = await sb
    .from("profiles").select("*").eq("id", user.id).maybeSingle();

  if (error) {
    state.user = null;
    show("login-view");
    $("login-error").textContent = `Accesso riuscito, ma il profilo non si legge: ${error.message}`;
    return;
  }

  state.profile = profile;
  hide("login-view");
  $("session-area").innerHTML = `<span>${escapeHtml(user.email)}</span>
    <button id="logout" class="ghost">Esci</button>`;
  $("logout").onclick = () => sb.auth.signOut();

  if (!profile?.approved) {
    show("pending-view");
    return;
  }

  document.querySelectorAll(".admin-only").forEach(el => el.classList.toggle("hidden", !isAdmin()));
  show("app-view");
  await loadAll();
}

function resetSession() {
  Object.assign(state, {
    user: null, profile: null, players: [], tournaments: [], currentTournament: null, rounds: []
  });
  hide("app-view");
  hide("pending-view");
  closeTournament();
  selectTab("tornei");
  show("login-view");
  $("session-area").innerHTML = "";
}

$("login-form").addEventListener("submit", async e => {
  e.preventDefault();
  $("login-error").textContent = "";
  if (!sb) return;
  const { error } = await sb.auth.signInWithPassword({
    email: $("login-email").value, password: $("login-password").value
  });
  if (error) {
    $("login-error").textContent = error.message === "Invalid login credentials"
      ? "Email o password non corrette." : error.message;
  } else {
    $("login-password").value = "";
  }
});

/* ---------- Dati ---------- */

/** Supabase restituisce al massimo 1000 righe per richiesta: qui si leggono tutte. */
async function fetchAll(makeQuery) {
  const rows = [];
  for (;;) {
    const { data, error } = await makeQuery().range(rows.length, rows.length + 999);
    if (error) return { data: null, error };
    rows.push(...data);
    if (data.length < 1000) return { data: rows, error: null };
  }
}

async function loadAll() {
  const [p, t, prize] = await Promise.all([
    fetchAll(() => sb.from("players").select("*").order("name").order("id")),
    fetchAll(() => sb.from("tournaments").select("*").order("created_at", { ascending: false }).order("id")),
    // La colonna esiste solo dopo aver eseguito supabase/montepremi.sql.
    sb.from("tournaments").select("prize").limit(1)
  ]);

  if (p.error || t.error) {
    toast((p.error || t.error).message);
    return;
  }

  state.players = p.data;
  state.tournaments = t.data;
  state.hasPrize = !prize.error;
  renderPlayers();
  renderTournaments();
}

const toTable = m => ({ a: m.side_a_player_ids, b: m.side_b_player_ids });

/** Tavoli già giocati negli altri tornei, per non ripetere gli stessi incontri. */
async function loadHistory(exceptTournament) {
  const { data, error } = await fetchAll(() => sb.from("matches")
    .select("id,side_a_player_ids,side_b_player_ids,rounds(tournament_id)").order("id"));
  if (error) throw error;
  return data
    .filter(m => m.rounds?.tournament_id !== exceptTournament)
    .filter(m => m.side_a_player_ids?.length && m.side_a_player_ids.length === m.side_b_player_ids?.length)
    .map(toTable);
}

/* ---------- Giocatori ---------- */

function renderPlayers() {
  const q = $("player-search").value.trim().toLowerCase();
  const list = state.players.filter(p => p.name.toLowerCase().includes(q));

  $("player-count").textContent = plural(state.players.length, "giocatore", "giocatori");
  $("player-list").innerHTML = list.length
    ? list.map(p => `
      <div class="row">
        <div>
          <strong>${escapeHtml(p.name)}</strong>
          ${p.note ? `<div class="muted small">${escapeHtml(p.note)}</div>` : ""}
        </div>
        ${isAdmin() ? `<div class="row-actions">
          <button class="secondary small" data-edit-player="${p.id}">Modifica</button>
          <button class="secondary small danger" data-delete-player="${p.id}">Elimina</button>
        </div>` : ""}
      </div>`).join("")
    : `<p class="empty">${state.players.length
      ? "Nessun giocatore con questo nome."
      : "L’anagrafica è vuota. Aggiungi i giocatori abituali: li ritroverai a ogni torneo."}</p>`;

  document.querySelectorAll("[data-edit-player]").forEach(b => {
    b.onclick = () => openPlayerDialog(state.players.find(p => p.id === b.dataset.editPlayer));
  });
  document.querySelectorAll("[data-delete-player]").forEach(b => {
    b.onclick = () => deletePlayer(b.dataset.deletePlayer);
  });
}

function openPlayerDialog(player) {
  state.editingPlayer = player || null;
  $("player-dialog-title").textContent = player ? "Modifica giocatore" : "Nuovo giocatore";
  $("p-name").value = player?.name || "";
  $("p-note").value = player?.note || "";
  $("player-dialog").showModal();
}

const cleanName = s => s.trim().replace(/\s+/g, " ");
const findByName = name => state.players.find(p => p.name.toLowerCase() === name.toLowerCase());

async function deletePlayer(id) {
  if (state.tournaments.some(t => t.draw_order?.includes(id))) {
    toast(`${playerName(id)} ha già giocato un torneo e non si può eliminare.`);
    return;
  }
  // Nella versione precedente un giocatore si poteva sostituire: chi è uscito non è più fra i partecipanti, ma ha i suoi risultati.
  const past = await sb.from("matches").select("id")
    .or(`side_a_player_ids.cs.{${id}},side_b_player_ids.cs.{${id}}`).limit(1);
  if (past.error) return toast(past.error.message);
  if (past.data.length) return toast(`${playerName(id)} ha già giocato un torneo e non si può eliminare.`);
  if (!confirm(`Eliminare ${playerName(id)} dall’anagrafica?`)) return;
  const { error } = await sb.from("players").delete().eq("id", id);
  if (error) return toast(error.message);
  await loadAll();
  toast("Giocatore eliminato");
}

$("player-search").addEventListener("input", renderPlayers);
$("add-player").onclick = () => openPlayerDialog();

onSubmit("player-form", async () => {
  const payload = { name: cleanName($("p-name").value), note: $("p-note").value.trim() };
  if (!payload.name) return toast("Scrivi nome e cognome.");
  const twin = findByName(payload.name);
  if (twin && twin.id !== state.editingPlayer?.id) return toast(`${twin.name} è già in anagrafica.`);

  const { error } = state.editingPlayer
    ? await sb.from("players").update(payload).eq("id", state.editingPlayer.id)
    : await sb.from("players").insert(payload);
  if (error) return toast(error.message);

  $("player-dialog").close();
  await loadAll();
  toast("Giocatore salvato");
});

/* ---------- Nuovo torneo ---------- */

let draftPrize;
const isFixed = () => document.querySelector("[name=t-pairs]:checked").value === "fixed";

$("new-tournament").onclick = async () => {
  try {
    state.draft = { picked: [], history: await loadHistory() };
  } catch (error) {
    return toast(error.message);
  }
  $("tournament-form").reset();
  const today = new Date();
  $("t-date").value = [today.getFullYear(), today.getMonth() + 1, today.getDate()]
    .map(n => String(n).padStart(2, "0")).join("-");
  draftPrize = prizeFields("t-prize", null, () => state.draft.picked.length);
  renderDraft();
  $("tournament-dialog").showModal();
};

function renderDraft() {
  const { picked } = state.draft;
  const typed = cleanName($("t-search").value);
  const list = state.players.filter(p => p.name.toLowerCase().includes(typed.toLowerCase()));

  $("t-picker").innerHTML = list.map(p => `
    <label class="picker-item">
      <input type="checkbox" value="${p.id}" ${picked.includes(p.id) ? "checked" : ""}>
      ${escapeHtml(p.name)}
    </label>`).join("") || `<p class="muted">${typed
      ? "Non è in anagrafica: aggiungilo con il pulsante qui sopra."
      : "Scrivi nome e cognome qui sopra per aggiungere il primo giocatore."}</p>`;

  $("t-picker").querySelectorAll("input").forEach(box => {
    box.onchange = () => {
      state.draft.picked = box.checked ? [...picked, box.value] : picked.filter(id => id !== box.value);
      renderDraft();
      $("t-picker").querySelector(`[value="${box.value}"]`)?.focus();
    };
  });

  $("t-quick-add").classList.toggle("hidden", !typed || !!findByName(typed));
  $("t-quick-add").textContent = `Aggiungi ${typed}`;

  renderCouples();
  renderSummary();
  draftPrize.refresh();
}

function renderCouples() {
  const { picked } = state.draft;
  $("t-couples").classList.toggle("hidden", !isFixed() || picked.length < 2);

  const select = slot => `
    <select data-slot="${slot}" aria-label="Coppia ${Math.floor(slot / 2) + 1}, giocatore ${slot % 2 + 1}">
      ${picked[slot] ? "" : "<option selected>Manca un giocatore</option>"}
      ${picked.map(id => `<option value="${id}" ${id === picked[slot] ? "selected" : ""}>${escapeHtml(playerName(id))}</option>`).join("")}
    </select>`;

  const rows = [];
  for (let i = 0; i < picked.length; i += 2) {
    rows.push(`<div class="couple"><b>${i / 2 + 1}</b>${select(i)}${select(i + 1)}</div>`);
  }
  $("t-couple-list").innerHTML = rows.join("");

  // Scegliere un giocatore lo scambia di posto con chi occupava quella casella.
  $("t-couple-list").querySelectorAll("select").forEach(el => {
    el.onchange = () => {
      const to = Number(el.dataset.slot);
      const from = picked.indexOf(el.value);
      if (from < 0 || to >= picked.length) return renderCouples();
      [picked[to], picked[from]] = [picked[from], picked[to]];
      renderCouples();
      $("t-couple-list").querySelector(`[data-slot="${to}"]`).focus();
    };
  });
}

function renderSummary() {
  const n = state.draft.picked.length;
  const rounds = Number($("t-rounds").value);
  const valid = n >= 4 && n % 2 === 0;
  let text;

  if (n < 4) text = `${plural(n, "giocatore scelto", "giocatori scelti")}: ne servono almeno 4.`;
  else if (n % 2) text = `${n} giocatori: sono dispari, aggiungine o togline uno.`;
  else {
    text = `${n} giocatori: ${plural(Math.floor(n / 4), "tavolo da quattro", "tavoli da quattro")}`
      + (n % 4 ? " e un tavolo zoppo, uno contro uno." : ".");
    const limit = Sorteggio.maxRounds(n, isFixed());
    if (rounds > limit) {
      text += ` Dopo ${plural(limit, "turno", "turni")} ${isFixed()
        ? "alcune coppie si affronteranno di nuovo" : "alcuni compagni si ripeteranno"}.`;
    }
  }
  $("t-summary").textContent = text;
  $("t-submit").disabled = !valid;
}

$("t-search").addEventListener("input", renderDraft);
$("t-search").addEventListener("keydown", e => {
  if (e.key !== "Enter") return;
  e.preventDefault();
  if (!$("t-quick-add").classList.contains("hidden")) $("t-quick-add").click();
});
$("t-rounds").addEventListener("input", renderSummary);
document.querySelectorAll("[name=t-pairs]").forEach(r => r.addEventListener("change", renderDraft));

$("t-quick-add").onclick = async () => {
  const button = $("t-quick-add");
  const name = cleanName($("t-search").value);
  if (!name || findByName(name) || button.disabled) return;
  button.disabled = true;
  const { data, error } = await sb.from("players").insert({ name, note: "" }).select().single();
  button.disabled = false;
  if (error) return toast(error.message);
  state.players = [...state.players, data].sort((a, b) => a.name.localeCompare(b.name, "it"));
  state.draft.picked.push(data.id);
  $("t-search").value = "";
  renderPlayers();
  renderDraft();
  $("t-search").focus();
};

$("t-draw-pairs").onclick = () => {
  state.draft.picked = Sorteggio.drawPairs(state.draft.picked, state.draft.history);
  renderCouples();
};

/** Prima del sorteggio si mostra tutto ciò che è stato inserito, perché dopo i tavoli non cambiano. */
onSubmit("tournament-form", async () => {
  const { picked } = state.draft;
  const fixed = isFixed();
  const prize = draftPrize.read();
  const names = picked.map(id => escapeHtml(playerName(id)));
  const list = fixed
    ? picked.flatMap((_, i) => (i % 2 ? [] : [`${names[i]} e ${names[i + 1]}`]))
    : [...names].sort((a, b) => a.localeCompare(b, "it"));
  const facts = [
    ["Torneo", escapeHtml($("t-name").value.trim())],
    ["Data", formatDate($("t-date").value)],
    ["Partita", `${plural(Number($("t-rounds").value), "turno", "turni")} da ${$("t-hands").value} mani`],
    ["Coppie", fixed ? "Fisse" : "Variabili"]
  ];
  if (prize) facts.push(["Montepremi", euro(Punteggi.prizePool(prize, picked.length).pool)]);

  $("confirm-summary").innerHTML = `
    <dl class="facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>
    <h3>${picked.length} giocatori</h3>
    <ol class="name-list">${list.map(n => `<li>${n}</li>`).join("")}</ol>`;
  $("confirm-dialog").showModal();
});

onSubmit("confirm-form", async () => {
  const { picked, history } = state.draft;
  const fixed = isFixed();
  const prize = draftPrize.read();
  const { order, rounds } = Sorteggio.drawTournament({
    players: picked, fixed, rounds: Number($("t-rounds").value), history
  });

  const { data: id, error } = await sb.rpc("burraco_create_tournament", {
    p_name: $("t-name").value.trim(),
    p_date: $("t-date").value || null,
    p_hands: Number($("t-hands").value),
    p_fixed: fixed,
    p_order: order,
    p_rounds: rounds
  });
  if (error) return toast(error.message);

  const saved = prize ? await sb.from("tournaments").update({ prize }).eq("id", id) : {};
  $("confirm-dialog").close();
  $("tournament-dialog").close();
  await loadAll();
  await openTournament(id);
  toast(saved.error
    ? `Tavoli sorteggiati, ma il montepremi non è stato salvato: ${saved.error.message}`
    : "Tavoli sorteggiati");
});

/* ---------- Montepremi ---------- */

/** I conti in parole, con ciò che avanza dai premi già passato alle spese. */
function describePrize({ income, typedExpenses, leftover, expenses, pool, missing, over }) {
  const spent = leftover ? `${euro(expenses)} (${euro(typedExpenses)} più ${euro(leftover)} avanzati)` : euro(expenses);
  return `Quote ${euro(income)} meno spese ${spent}: `
    + (missing ? `mancano ${euro(missing)} per coprire le spese.` : `montepremi ${euro(pool)}.`)
    + (over ? ` I premi lo superano di ${euro(over)}.` : "");
}

/** Campi del montepremi, uguali nella creazione e nella modifica. `read()` dà null se sono vuoti. */
function prizeFields(boxId, prize, playerCount) {
  const box = $(boxId);
  if (!state.hasPrize) {
    box.innerHTML = `<p class="muted">Per usare il montepremi esegui prima lo script supabase/montepremi.sql nell’SQL Editor di Supabase.</p>`;
    return { read: () => null, refresh() {} };
  }

  const money = (attribute, label, value) => `<label>${label} (€)
    <input ${attribute} type="number" min="0" step="0.01" inputmode="decimal" value="${value ?? ""}"></label>`;
  box.innerHTML = `
    <div class="form-grid prize-grid">
      ${money("data-fee", "Quota giocatore", prize?.fee)}
      ${money("data-expenses", "Spese", prize?.expenses || null)}
      <label>Vincitori<select data-winners>
        ${[3, 4, 5].map(n => `<option ${n === (prize?.amounts.length || 3) ? "selected" : ""}>${n}</option>`).join("")}
      </select></label>
    </div>
    <div class="shares" data-amounts></div>
    <p class="summary" data-prize-summary role="status"></p>`;

  const find = selector => box.querySelector(selector);
  const amountInputs = () => [...box.querySelectorAll("[data-amount]")];
  const current = () => ({
    fee: Number(find("[data-fee]").value) || 0,
    expenses: Number(find("[data-expenses]").value) || 0,
    amounts: amountInputs().map(i => (i.value === "" ? null : Number(i.value)))
  });

  function drawAmounts(list) {
    find("[data-amounts]").innerHTML = list
      .map((amount, i) => money("data-amount", `${i + 1}° premio`, amount)).join("");
  }

  function refresh() {
    const p = current();
    const accounts = Punteggi.prizePool(p, playerCount());
    const { income, pool, prizes } = accounts;
    amountInputs().forEach((input, i) => {
      input.placeholder = pool ? (prizes[i] / 100).toLocaleString("it-IT", { maximumFractionDigits: 2 }) : "";
    });

    let text;
    if (!income && p.amounts.every(a => a == null)) text = "Senza quota il torneo non ha montepremi.";
    else {
      text = describePrize(accounts);
      if (pool && p.amounts.includes(null)) text += " Le caselle vuote valgono l’importo suggerito in grigio.";
    }
    find("[data-prize-summary]").textContent = text;
  }

  box.oninput = refresh;
  find("[data-winners]").onchange = e => {
    const typed = current().amounts;
    drawAmounts(Array.from({ length: Number(e.target.value) }, (_, i) => typed[i] ?? null));
    refresh();
  };
  drawAmounts(prize?.amounts || [null, null, null]);
  refresh();

  return {
    refresh,
    read() {
      const p = current();
      return p.fee || p.amounts.some(a => a != null) ? p : null;
    }
  };
}

const currentPrize = t => Punteggi.normalizePrize(t.prize, t.draw_order.length);

let editedPrize;
function openPrizeDialog() {
  const t = state.currentTournament;
  editedPrize = prizeFields("e-prize", currentPrize(t), () => t.draw_order.length);
  $("prize-dialog").showModal();
}

onSubmit("prize-form", async () => {
  if (!state.hasPrize) return $("prize-dialog").close();
  const prize = editedPrize.read();
  const id = state.currentTournament.id;
  const { error } = await sb.from("tournaments").update({ prize }).eq("id", id);
  if (error) return toast(error.message);
  $("prize-dialog").close();
  await loadAll();
  await openTournament(id);
  toast("Montepremi salvato");
});

/** Premi del torneo aperto. Prima del primo risultato ci sono solo gli importi, senza nomi. */
function currentAwards() {
  const t = state.currentTournament;
  const matches = state.rounds.flatMap(r => r.matches);
  const totals = Punteggi.prizePool(currentPrize(t), t.draw_order.length);
  const started = matches.some(isPlayed);
  return {
    ...totals,
    final: started && matches.every(isPlayed),
    list: started
      ? Punteggi.awards({
        rows: Punteggi.ranking(t.draw_order, matches),
        prizes: totals.prizes,
        pairs: t.fixed_pairs ? Punteggi.pairTotals(t.draw_order, state.rounds.map(r => r.matches)) : null
      })
      : totals.prizes.map((amount, i) => ({ position: i + 1, ids: [], amount }))
  };
}

const awardRows = list => list.map(a => `<tr>
  <td><b class="rank">${a.position}</b></td>
  <td>${a.ids.map(id => escapeHtml(playerName(id))).join("<br>") || "Da assegnare"}</td>
  <td><b class="rank">${euro(a.amount)}</b>${a.ids.length === 2 ? `<br><span class="muted small">per la coppia</span>` : ""}</td>
</tr>`).join("");

function renderPrize() {
  const t = state.currentTournament;
  if (!t.draw_order || (!t.prize && !isAdmin())) return "";
  const edit = isAdmin()
    ? `<button id="edit-prize" class="secondary small">${t.prize ? "Modifica montepremi" : "Aggiungi montepremi"}</button>` : "";
  if (!t.prize) return `<section class="sheet"><h2>Montepremi</h2>${edit}</section>`;

  const { final, list, ...accounts } = currentAwards();
  return `<section class="sheet">
    <h2>Montepremi ${euro(accounts.pool)}</h2>
    ${isAdmin() ? `<p class="muted">${describePrize(accounts)}</p>` : ""}
    <table class="ranking awards"><tbody>${awardRows(list)}</tbody></table>
    ${final ? "" : `<p class="muted small">Premi provvisori fino all’ultimo risultato.</p>`}
    ${edit}
  </section>`;
}

/* ---------- Tornei ---------- */

function pairsLabel(t) {
  if (t.mode !== "pairs") return "Uno contro uno";
  return t.fixed_pairs ? "Coppie fisse" : "Coppie variabili";
}

function renderTournaments() {
  $("tournament-list").innerHTML = state.tournaments.length
    ? state.tournaments.map((t, i) => `
      <button class="card tournament-card" data-open-tournament="${t.id}">
        ${corners(t.event_date ? Number(t.event_date.slice(8, 10)) : "?", SUITS[i % 4])}
        <span class="card-body">
          <strong>${escapeHtml(t.name)}</strong>
          <span>${formatDate(t.event_date)}</span>
          <span>${t.draw_order ? `${t.draw_order.length} giocatori, ` : ""}${t.hands} mani</span>
          <span>${pairsLabel(t)}</span>
        </span>
      </button>`).join("")
    : `<p class="empty on-felt">${isAdmin()
      ? "Nessun torneo ancora. Premi «Nuovo torneo», scegli i giocatori e i tavoli si sorteggiano da soli."
      : "Nessun torneo ancora."}</p>`;

  document.querySelectorAll("[data-open-tournament]").forEach(el => {
    el.onclick = () => openTournament(el.dataset.openTournament);
  });
}

async function openTournament(id) {
  const t = state.tournaments.find(x => x.id === id);
  if (!t) return;

  const { data, error } = await sb.from("rounds")
    .select("*,matches(*,match_scores(*))").eq("tournament_id", id).order("round_no");
  if (error) return toast(error.message);

  state.currentTournament = t;
  state.rounds = data;
  state.rounds.forEach(r => r.matches.sort((a, b) => a.table_no - b.table_no));
  hide("tournament-index");
  show("tournament-detail");
  renderTournamentDetail();
  renderTimer();
}

function closeTournament() {
  state.currentTournament = null;
  renderTimer();
  show("tournament-index");
  hide("tournament-detail");
}

const scoreOf = (m, side) => (m.match_scores || []).find(s => s.side_key === side);
const isPlayed = m => !!(scoreOf(m, "A") && scoreOf(m, "B"));
const isLame = m => state.currentTournament.mode === "pairs" && m.side_a_player_ids?.length === 1;

function renderTournamentDetail() {
  const t = state.currentTournament;

  $("tournament-detail").innerHTML = `
    <button id="back-tournaments" class="ghost no-print">Tutti i tornei</button>
    <div class="section-head">
      <div>
        <h1>${escapeHtml(t.name)}</h1>
        <p>${formatDate(t.event_date)}. ${pairsLabel(t)}, ${t.hands} mani per turno.</p>
      </div>
      <div class="head-actions no-print">
        ${isAdmin() ? `<button id="new-round" class="primary">Aggiungi un turno</button>` : ""}
        ${state.rounds.length ? `<button id="print-sheets" class="on-felt-btn">Stampa segnapunti</button>` : ""}
        <button id="print-ranking" class="on-felt-btn">Stampa classifica</button>
        <button id="print-tables" class="on-felt-btn">Stampa tavoli</button>
        ${isAdmin() ? `<button id="edit-tournament" class="on-felt-btn">Correggi nomi e dati</button>` : ""}
        ${isAdmin() ? `<button id="delete-tournament" class="on-felt-btn">Elimina torneo</button>` : ""}
      </div>
    </div>
    <div class="detail-grid">
      <div>${state.rounds.map(renderRound).join("") || `<p class="empty on-felt">Nessun turno.</p>`}</div>
      <aside class="side-column">
        <section class="sheet"><h2>Classifica</h2>${renderRanking()}</section>
        ${renderPrize()}
      </aside>
    </div>`;

  $("back-tournaments").onclick = closeTournament;
  if ($("print-sheets")) $("print-sheets").onclick = printScoreSheets;
  $("print-ranking").onclick = printRanking;
  $("print-tables").onclick = printTables;
  if ($("edit-prize")) $("edit-prize").onclick = openPrizeDialog;
  if (isAdmin()) {
    $("new-round").onclick = addRound;
    $("edit-tournament").onclick = openEditDialog;
    $("delete-tournament").onclick = deleteTournament;
  }
  document.querySelectorAll("[data-score-match]").forEach(b => {
    b.onclick = () => openScoreDialog(b.dataset.scoreMatch);
  });
}

function renderRanking() {
  const matches = state.rounds.flatMap(r => r.matches);
  if (!matches.some(isPlayed)) {
    return `<p class="muted">Compare con il primo risultato. I victory points vanno a ogni singolo giocatore.</p>`;
  }
  const rows = Punteggi.ranking(state.currentTournament.draw_order || [], matches);
  return `<table class="ranking">
    <thead><tr><th>Pos.</th><th>Giocatore</th><th>Vinte</th><th>Punti</th><th>VP</th></tr></thead>
    <tbody>${rows.map(r => `<tr>
      <td><b class="rank">${r.position}</b></td>
      <td>${escapeHtml(playerName(r.id))}</td>
      <td>${r.won} su ${r.played}</td>
      <td>${r.mp}</td>
      <td><b class="rank">${r.vp}</b></td>
    </tr>`).join("")}</tbody>
  </table>`;
}

function renderRound(r) {
  const done = r.matches.filter(isPlayed).length;
  return `<section class="round">
    <div class="round-head">
      <h2>Turno ${r.round_no}</h2>
      <span>${done === r.matches.length ? "Concluso" : `${done} di ${plural(r.matches.length, "tavolo concluso", "tavoli conclusi")}`}</span>
    </div>
    <div class="match-grid">${r.matches.map(renderMatch).join("")}</div>
  </section>`;
}

function renderMatch(m) {
  const played = isPlayed(m);
  const lame = isLame(m);
  const side = (ids, label, mine, other) => {
    const won = played && mine.match_points > other.match_points;
    const names = ids?.length ? ids.map(playerName) : [label];
    return `<div class="side ${won ? "won" : ""}">
      <div>${names.map(n => `<div>${escapeHtml(n)}</div>`).join("")}</div>
      ${played ? `<div class="side-score">
        <b>${mine.victory_points}</b><span>${won ? "Vince con " : ""}${mine.match_points} punti</span></div>` : ""}
    </div>`;
  };
  const a = scoreOf(m, "A");
  const b = scoreOf(m, "B");

  return `<article class="card match ${lame ? "lame" : ""}">
    ${lame ? corners("Jolly") : corners(m.table_no, SUITS[(m.table_no - 1) % 4])}
    <h3>Tavolo ${m.table_no}${lame ? ", zoppo" : ""}</h3>
    ${side(m.side_a_player_ids, m.side_a_label, a, b)}
    <div class="versus">contro</div>
    ${side(m.side_b_player_ids, m.side_b_label, b, a)}
    ${isAdmin() ? `<button class="secondary small no-print" data-score-match="${m.id}">
      ${played ? "Correggi risultato" : "Inserisci risultato"}</button>`
      : played ? "" : `<p class="muted small">In attesa del risultato</p>`}
  </article>`;
}

async function addRound() {
  const t = state.currentTournament;
  if (!t.draw_order) return toast(DRAW_ORDER_MISSING);
  const limit = Sorteggio.maxRounds(t.draw_order.length, t.fixed_pairs);
  if (state.rounds.length >= limit && !confirm(
    `Con questi giocatori dopo ${plural(limit, "turno", "turni")} gli incontri si ripetono. Aggiungere comunque il turno?`)) return;

  $("new-round").disabled = true;
  try {
    const tables = Sorteggio.drawExtraRound({
      order: t.draw_order,
      fixed: t.fixed_pairs,
      drawn: state.rounds.map(r => r.matches.map(toTable)),
      history: await loadHistory(t.id)
    });
    const { error } = await sb.rpc("burraco_add_round", {
      p_tournament: t.id,
      p_round_no: Math.max(0, ...state.rounds.map(r => r.round_no)) + 1,
      p_tables: tables
    });
    if (error) throw error;
    await openTournament(t.id);
    toast("Turno sorteggiato");
  } catch (error) {
    $("new-round").disabled = false;
    toast(error.message);
  }
}

async function deleteTournament() {
  const t = state.currentTournament;
  if (!confirm(`Eliminare «${t.name}» con tutti i turni e i risultati? Non si può annullare.`)) return;
  const { error } = await sb.from("tournaments").delete().eq("id", t.id);
  if (error) return toast(error.message);
  closeTournament();
  await loadAll();
  toast("Torneo eliminato");
}

/* ---------- Correzioni dopo il sorteggio ---------- */

/** Tutti quelli che compaiono nel torneo, compreso chi era stato sostituito con la versione precedente. */
function tournamentPlayers() {
  const ids = state.rounds.flatMap(r => r.matches.flatMap(m => [...(m.side_a_player_ids || []), ...(m.side_b_player_ids || [])]));
  return [...new Set([...(state.currentTournament.draw_order || []), ...ids])]
    .map(id => state.players.find(p => p.id === id)).filter(Boolean)
    .sort((a, b) => a.name.localeCompare(b.name, "it"));
}

function openEditDialog() {
  const t = state.currentTournament;
  const played = state.rounds.some(r => r.matches.some(isPlayed));
  $("e-name").value = t.name;
  $("e-date").value = t.event_date || "";
  $("e-hands").value = t.hands;
  $("e-hands").disabled = played;
  $("e-hands-note").classList.toggle("hidden", !played);
  $("e-players").innerHTML = tournamentPlayers().map(p => `
    <input data-rename="${p.id}" value="${escapeHtml(p.name)}" maxlength="90" required aria-label="Nome di ${escapeHtml(p.name)}">`).join("");
  $("edit-dialog").showModal();
}

onSubmit("edit-form", async () => {
  const t = state.currentTournament;
  const name = $("e-name").value.trim();
  if (!name) return toast("Scrivi il nome del torneo.");
  const names = new Map([...document.querySelectorAll("[data-rename]")].map(i => [i.dataset.rename, cleanName(i.value)]));

  const taken = new Set();
  for (const p of state.players) {
    const next = names.get(p.id) ?? p.name;
    if (!next) return toast("Ogni giocatore deve avere un nome.");
    // Un doppione già presente in anagrafica non blocca le altre correzioni.
    if (names.has(p.id) && next !== p.name && state.players.some(o => o.id !== p.id
      && (names.get(o.id) ?? o.name).toLowerCase() === next.toLowerCase())) taken.add(next);
  }
  if (taken.size) return toast(`${[...taken].join(", ")}: il nome è già di un altro giocatore in anagrafica.`);

  const renamed = state.players.filter(p => names.has(p.id) && names.get(p.id) !== p.name)
    .map(p => ({ id: p.id, name: names.get(p.id) }));
  if (renamed.length) {
    const { error } = await sb.from("players").upsert(renamed);
    if (error) return toast(error.message);
  }
  const { error } = await sb.from("tournaments").update({
    name, event_date: $("e-date").value || null, hands: Number($("e-hands").value)
  }).eq("id", t.id);
  if (error) return toast(error.message);

  $("edit-dialog").close();
  await loadAll();
  await openTournament(t.id);
  toast("Correzioni salvate");
});

/* ---------- Risultati ---------- */

function openScoreDialog(matchId) {
  const m = state.rounds.flatMap(r => r.matches).find(x => x.id === matchId);
  if (!m) return;
  state.currentMatch = m;
  $("score-title").textContent = `Risultato del tavolo ${m.table_no}`;
  $("score-a-label").textContent = sideNames(m.side_a_player_ids, m.side_a_label).join(" / ");
  $("score-b-label").textContent = sideNames(m.side_b_player_ids, m.side_b_label).join(" / ");
  $("score-a").value = scoreOf(m, "A")?.match_points ?? "";
  $("score-b").value = scoreOf(m, "B")?.match_points ?? "";
  previewScore();
  $("score-dialog").showModal();
}

function readScore() {
  if ($("score-a").value === "" || $("score-b").value === "") return null;
  const a = Number($("score-a").value);
  const b = Number($("score-b").value);
  return { a, b, vp: Punteggi.victoryPoints(state.currentTournament.hands, a - b) };
}

function previewScore() {
  const s = readScore();
  $("score-preview").textContent = s
    ? `Differenza ${Math.abs(s.a - s.b)}: victory points ${s.vp[0]} a ${s.vp[1]}.`
    : "Inserisci i due punteggi per vedere i victory points.";
}

$("score-a").addEventListener("input", previewScore);
$("score-b").addEventListener("input", previewScore);

onSubmit("score-form", async () => {
  const m = state.currentMatch;
  const s = readScore();
  const { error } = await sb.from("match_scores").upsert([
    { match_id: m.id, side_key: "A", side_label: m.side_a_label, match_points: s.a, victory_points: s.vp[0] },
    { match_id: m.id, side_key: "B", side_label: m.side_b_label, match_points: s.b, victory_points: s.vp[1] }
  ], { onConflict: "match_id,side_key" });
  if (error) return toast(error.message);
  $("score-dialog").close();
  await openTournament(state.currentTournament.id);
  toast("Risultato salvato");
});

/* ---------- Stampa ---------- */

/** Apre il PDF in una nuova scheda; se il browser la blocca, lo scarica. */
function openPdf(doc, filename) {
  const url = URL.createObjectURL(doc.output("blob"));
  if (!window.open(url, "_blank")) {
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
  }
  setTimeout(() => URL.revokeObjectURL(url), 10 * 60 * 1000);
}

const sideNames = (ids, label) => (ids?.length ? ids.map(playerName) : [label]);
const printSubtitle = () => `${state.currentTournament.name}, ${formatDate(state.currentTournament.event_date)}`;

function printScoreSheets() {
  const { hands, name } = state.currentTournament;
  const tables = new Map();
  for (const r of state.rounds) {
    for (const m of r.matches) {
      if (!tables.has(m.table_no)) tables.set(m.table_no, { no: m.table_no, rounds: [] });
      tables.get(m.table_no).rounds.push({
        round: r.round_no,
        a: sideNames(m.side_a_player_ids, m.side_a_label),
        b: sideNames(m.side_b_player_ids, m.side_b_label)
      });
    }
  }
  openPdf(Stampe.scoreSheets(jspdf.jsPDF, {
    title: `Segnapunti ${name}`, hands, tables: [...tables.values()].sort((x, y) => x.no - y.no)
  }), "segnapunti.pdf");
}

function printRanking() {
  const t = state.currentTournament;
  const matches = state.rounds.flatMap(r => r.matches);
  const blocks = [];
  if (matches.some(isPlayed)) {
    blocks.push({
      columns: [
        { title: "Pos.", share: 0.1, bold: true }, { title: "Giocatore", share: 0.45 },
        { title: "Vinte", share: 0.15, align: "right" }, { title: "Punti", share: 0.15, align: "right" },
        { title: "VP", share: 0.15, align: "right", bold: true }
      ],
      rows: Punteggi.ranking(t.draw_order || [], matches)
        .map(r => [r.position, playerName(r.id), `${r.won} su ${r.played}`, r.mp, r.vp])
    });
  }
  if (t.prize && t.draw_order) {
    const { final, list } = currentAwards();
    blocks.push({
      heading: final ? "Premi" : "Premi provvisori",
      columns: [
        { title: "Pos.", share: 0.1, bold: true }, { title: "Vincitore", share: 0.6 },
        { title: "Premio", share: 0.3, align: "right", bold: true }
      ],
      rows: list.map(a => [a.position, a.ids.length ? a.ids.map(playerName) : "Da assegnare", euro(a.amount)])
    });
  }
  if (!blocks.length) return toast("La classifica si stampa dopo il primo risultato.");
  openPdf(Stampe.report(jspdf.jsPDF, { title: "Classifica", subtitle: printSubtitle(), blocks }), "classifica.pdf");
}

function printTables() {
  openPdf(Stampe.report(jspdf.jsPDF, {
    title: "Tavoli",
    subtitle: printSubtitle(),
    blocks: state.rounds.map(r => ({
      heading: `Turno ${r.round_no}`,
      columns: [
        { title: "Tavolo", share: 0.16 }, { title: "Giocatori", share: 0.35 },
        { title: "Avversari", share: 0.35 }, { title: "VP", share: 0.14, align: "right" }
      ],
      rows: r.matches.map(m => [
        `${m.table_no}${isLame(m) ? " zoppo" : ""}`,
        sideNames(m.side_a_player_ids, m.side_a_label),
        sideNames(m.side_b_player_ids, m.side_b_label),
        isPlayed(m) ? `${scoreOf(m, "A").victory_points}-${scoreOf(m, "B").victory_points}` : ""
      ])
    }))
  }), "tavoli.pdf");
}

/* ---------- Utenti ---------- */

async function loadUsers() {
  const { data, error } = await sb.from("profiles")
    .select("id,email,role,approved,created_at").order("created_at");
  if (error) return toast(error.message);

  $("user-list").innerHTML = data.map(u => `
    <div class="row">
      <div>
        <strong>${escapeHtml(u.email || "Account")}</strong>
        <div class="muted small">${u.role === "admin" ? "Amministratore" : "Consultazione"}, ${u.approved ? "abilitato" : "in attesa"}</div>
      </div>
      ${u.id === state.user.id ? "" : `<button class="secondary small" data-toggle-user="${u.id}" data-approved="${u.approved}">
        ${u.approved ? "Sospendi" : "Abilita"}</button>`}
    </div>`).join("");

  document.querySelectorAll("[data-toggle-user]").forEach(b => {
    b.onclick = async () => {
      const { error: e } = await sb.from("profiles")
        .update({ approved: b.dataset.approved !== "true" }).eq("id", b.dataset.toggleUser);
      if (e) toast(e.message);
      else loadUsers();
    };
  });
}

/* ---------- Interfaccia ---------- */

/** Invio di un modulo: un solo invio alla volta, errori mostrati a schermo. */
function onSubmit(formId, save) {
  $(formId).addEventListener("submit", async e => {
    e.preventDefault();
    const button = $(formId).querySelector("[type=submit]");
    if (button.disabled) return;
    button.disabled = true;
    try {
      await save();
    } catch (error) {
      toast(error.message);
    } finally {
      button.disabled = false;
    }
  });
}

function selectTab(name) {
  document.querySelectorAll(".tab").forEach(x => x.classList.toggle("active", x.dataset.tab === name));
  document.querySelectorAll(".tab-panel").forEach(x => x.classList.toggle("hidden", x.id !== `tab-${name}`));
  if (name === "utenti") loadUsers();
}

/* ---------- Timer del turno ---------- */

const TIMER_KEY = "burraco-timer";
let timer = Timer.restore(localStorage.getItem(TIMER_KEY), Date.now());
let audio = null;
let ringing = null;
let wakeLock = null;

/** Safari permette i suoni solo se si attivano con un tocco: si chiama da ogni pulsante. */
function unlockAudio() {
  // Su iPad il suono esce anche in modalità silenziosa.
  if (navigator.audioSession) navigator.audioSession.type = "playback";
  audio ||= new (window.AudioContext || window.webkitAudioContext)();
  if (audio.state !== "running") audio.resume();
}

/** Campana: `times` serie di tre rintocchi. */
function ring(times) {
  stopRinging();
  if (!audio) return;
  if (audio.state !== "running") audio.resume();
  const out = audio.createGain();
  out.connect(audio.destination);
  ringing = out;
  for (let i = 0; i < times * 3; i++) {
    const at = audio.currentTime + 0.05 + Math.floor(i / 3) * 2.6 + (i % 3) * 0.55;
    for (const [frequency, volume] of [[880, .5], [1760, .25], [2637, .15]]) {
      const tone = audio.createOscillator();
      const gain = audio.createGain();
      tone.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(volume, at + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 1.4);
      tone.connect(gain).connect(out);
      tone.start(at);
      tone.stop(at + 1.5);
    }
  }
}

function stopRinging() {
  ringing?.disconnect();
  ringing = null;
}

/** Tiene acceso lo schermo mentre il tempo scorre: a schermo bloccato il suono non partirebbe. */
async function keepAwake() {
  const needed = timer.status === "running" && document.visibilityState === "visible";
  try {
    if (needed && (!wakeLock || wakeLock.released)) wakeLock = await navigator.wakeLock?.request("screen");
    else if (!needed && wakeLock) {
      const old = wakeLock;
      wakeLock = null;
      await old.release();
    }
  } catch {
    // Con la batteria scarica il dispositivo può rifiutare: il tempo resta giusto comunque.
  }
}

function setTimer(next) {
  timer = next;
  localStorage.setItem(TIMER_KEY, JSON.stringify(timer));
  renderTimer();
  keepAwake();
}

const typedMinutes = () => Math.floor(Number($("timer-minutes").value));
const suggestedMinutes = () => timer.minutes || (state.currentTournament?.hands === 4 ? 42 : 32);

function renderTimer() {
  const { status } = timer;
  $("timer-form").classList.toggle("hidden", !state.currentTournament && status === "idle");
  $("timer-form").classList.toggle("live", status !== "idle");
  $("timer-minutes").value = suggestedMinutes();
  $("timer-setup").classList.toggle("hidden", status !== "idle");
  $("timer-start").classList.toggle("hidden", status !== "idle");
  $("timer-test").classList.toggle("hidden", status !== "idle");
  $("timer-pause").classList.toggle("hidden", status !== "running");
  $("timer-resume").classList.toggle("hidden", status !== "paused");
  $("timer-stop").classList.toggle("hidden", status === "idle");
  $("timer-stop").textContent = status === "done" ? "Azzera" : "Interrompi";
  $("timer-status").textContent = { idle: "Timer del turno", running: "Tempo rimasto", paused: "In pausa", done: "Fine turno" }[status];
  paintTimer();
}

function paintTimer() {
  const left = timer.status === "idle" ? (typedMinutes() || 0) * 60000 : Timer.remaining(timer, Date.now());
  $("timer-clock").textContent = Timer.format(left);
  $("timer-form").classList.toggle("ending", Timer.isEnding(timer, Date.now()));
  $("timer-form").classList.toggle("done", timer.status === "done");
}

function tickTimer() {
  if (timer.status !== "running") return;
  if (Timer.remaining(timer, Date.now()) > 0) return paintTimer();
  setTimer(Timer.finish(timer));
  ring(8); // circa 20 secondi
}

$("timer-minutes").addEventListener("input", () => {
  if ($("timer-minutes").validity.valid) {
    timer = Timer.idle(typedMinutes());
    localStorage.setItem(TIMER_KEY, JSON.stringify(timer));
  }
  paintTimer();
});
$("timer-form").addEventListener("submit", e => {
  e.preventDefault();
  if (timer.status !== "idle") return;
  unlockAudio();
  setTimer(Timer.start(typedMinutes(), Date.now()));
});
$("timer-pause").onclick = () => { tickTimer(); setTimer(Timer.pause(timer, Date.now())); };
$("timer-resume").onclick = () => { unlockAudio(); setTimer(Timer.resume(timer, Date.now())); };
$("timer-stop").onclick = () => { stopRinging(); setTimer(Timer.reset(timer)); };
$("timer-test").onclick = () => { unlockAudio(); ring(1); };
document.addEventListener("visibilitychange", () => {
  if (audio && audio.state !== "running") audio.resume();
  tickTimer();
  keepAwake();
});
// Dopo aver ricaricato la pagina il primo tocco qualsiasi riattiva il suono.
document.addEventListener("click", () => { if (timer.status === "running") unlockAudio(); });
setInterval(tickTimer, 250);
renderTimer();
keepAwake();

/* ---------- Regole ---------- */

$("rules-vp").innerHTML = [3, 4].map(hands => `<table class="rules-table">
  <caption>${hands} mani</caption>
  <thead><tr><th>Differenza</th><th>VP</th></tr></thead>
  <tbody>${Punteggi.victoryRows(hands).map(r => `<tr>
    <td>${r.from === "Oltre" ? `Oltre ${r.to}` : `Da ${r.from} a ${r.to}`}</td><td><b class="rank">${r.vp}</b></td></tr>`).join("")}</tbody>
</table>`).join("");

document.querySelectorAll(".tab").forEach(b => { b.onclick = () => selectTab(b.dataset.tab); });
document.querySelectorAll("[data-close]").forEach(b => { b.onclick = () => $(b.dataset.close).close(); });

init();
