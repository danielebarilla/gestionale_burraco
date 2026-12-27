const test = require("node:test");
const assert = require("node:assert");
const { jsPDF } = require("../vendor/jspdf-4.2.1.umd.min.js");
const { scoreSheets, report } = require("../stampe.js");

const text = doc => doc.output();

test("segnapunti: un foglio per tavolo, turni affiancati, dal quarto turno un altro foglio", () => {
  const table = (no, rounds) => ({
    no,
    rounds: Array.from({ length: rounds }, (_, i) => ({
      round: i + 1, a: [`Anna ${no}${i + 1}`, "Bruno Bianchi"], b: ["Niccolò D’Amico", "Marko Nikolić"]
    }))
  });
  for (const [rounds, pages] of [[2, 2], [3, 2], [4, 4]]) {
    for (const hands of [3, 4]) {
      const doc = scoreSheets(jsPDF, { title: "x", hands, tables: [table(1, rounds), table(2, rounds)] });
      assert.equal(doc.getNumberOfPages(), pages);
      for (let page = 1; page <= pages; page++) {
        const { topRightX: width, topRightY: height } = doc.getPageInfo(page).pageContext.mediaBox;
        assert.ok(width > height);
        const content = doc.internal.pages[page].join("\n");
        const no = page <= pages / 2 ? 1 : 2;
        assert.match(content, new RegExp(`Anna ${no}`));
        assert.doesNotMatch(content, new RegExp(`Anna ${3 - no}`));
      }
      assert.equal(text(doc).split(`(mano ${hands})`).length - 1, rounds * 2);
      assert.match(text(doc), /Nikolic/);
    }
  }
});

test("tavoli: molti turni vanno su più pagine verticali", () => {
  const columns = [{ title: "Tavolo", share: 0.5 }, { title: "Giocatori", share: 0.5 }];
  const rows = Array.from({ length: 10 }, (_, i) => [i + 1, ["Anna Rossi", "Bruno Bianchi"]]);
  const doc = report(jsPDF, { title: "Tavoli", subtitle: "x", blocks: [1, 2, 3].map(n => ({ heading: `Turno ${n}`, columns, rows })) });
  assert.equal(doc.getNumberOfPages(), 3);
  assert.equal(text(doc).split("(Bruno Bianchi)").length - 1, 30);
});
