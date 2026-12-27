/* Timer del turno. Nessuna dipendenza dal browser.
 *
 * Il tempo si calcola sempre dall'ora di fine e non contando i secondi: così resta giusto anche
 * se il browser rallenta la pagina, se lo schermo si spegne o se la pagina viene ricaricata.
 *
 * Uno stato è { status, minutes, endAt, left }, con status "idle", "running", "paused" o "done".
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Timer = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const MINUTE = 60 * 1000;
  const WARNING = 5 * MINUTE;

  const idle = minutes => ({ status: "idle", minutes });
  const start = (minutes, now) => ({ status: "running", minutes, endAt: now + minutes * MINUTE });
  const reset = timer => idle(timer.minutes);
  const finish = timer => ({ status: "done", minutes: timer.minutes });

  /** Millisecondi rimasti. */
  function remaining(timer, now) {
    if (timer.status === "running") return Math.max(0, timer.endAt - now);
    return timer.status === "paused" ? timer.left : 0;
  }

  const pause = (timer, now) => (timer.status === "running"
    ? { status: "paused", minutes: timer.minutes, left: remaining(timer, now) } : timer);

  const resume = (timer, now) => (timer.status === "paused"
    ? { status: "running", minutes: timer.minutes, endAt: now + timer.left } : timer);

  /** Ultimi cinque minuti, solo mentre il tempo scorre. */
  const isEnding = (timer, now) => timer.status === "running" && remaining(timer, now) <= WARNING;

  /** Minuti e secondi; si arrotonda in su, così 00:00 compare solo alla fine. */
  function format(ms) {
    const seconds = Math.ceil(ms / 1000);
    return [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, "0")).join(":");
  }

  /** Riprende lo stato salvato; un turno finito da più di dieci minuti non interessa più. */
  function restore(saved, now) {
    let timer = null;
    try { timer = JSON.parse(saved); } catch { /* salvataggio illeggibile: si riparte da zero */ }
    if (!timer?.status) return idle(null);
    const old = timer.status === "done" || (timer.status === "running" && now - timer.endAt > 10 * MINUTE);
    return old ? idle(timer.minutes) : timer;
  }

  return { idle, start, pause, resume, reset, finish, remaining, isEnding, format, restore };
});
