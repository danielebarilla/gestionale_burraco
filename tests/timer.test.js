const test = require("node:test");
const assert = require("node:assert");
const Timer = require("../timer.js");

const MIN = 60000;

test("il tempo in pausa non scorre", () => {
  const paused = Timer.pause(Timer.start(32, 0), 10 * MIN);
  assert.equal(Timer.remaining(paused, 99 * MIN), 22 * MIN);
  const again = Timer.resume(paused, 100 * MIN);
  assert.equal(Timer.remaining(again, 101 * MIN), 21 * MIN);
});

test("lampeggia solo negli ultimi cinque minuti e non in pausa", () => {
  const t = Timer.start(32, 0);
  assert.equal(Timer.isEnding(t, 27 * MIN - 1), false);
  assert.equal(Timer.isEnding(t, 27 * MIN), true);
  assert.equal(Timer.isEnding(Timer.pause(t, 28 * MIN), 28 * MIN), false);
});

test("interrompi azzera e conserva la durata scelta", () => {
  assert.deepEqual(Timer.reset(Timer.start(42, 0)), { status: "idle", minutes: 42 });
});

test("minuti e secondi", () => {
  assert.equal(Timer.format(32 * MIN), "32:00");
  assert.equal(Timer.format(61500), "01:02");
  assert.equal(Timer.format(1), "00:01");
  assert.equal(Timer.format(0), "00:00");
  assert.equal(Timer.format(120 * MIN), "120:00");
});

test("ricaricando la pagina il tempo continua", () => {
  const saved = JSON.stringify(Timer.start(32, 0));
  assert.equal(Timer.remaining(Timer.restore(saved, 5 * MIN), 5 * MIN), 27 * MIN);
  assert.equal(Timer.restore(saved, 50 * MIN).status, "idle");
  assert.equal(Timer.restore(null, 0).status, "idle");
  assert.equal(Timer.restore("{", 0).status, "idle");
});
