const test = require("node:test");
const assert = require("node:assert");
const { jsPDF } = require("../vendor/jspdf-4.2.1.umd.min.js");
const { scoreSheets, report } = require("../stampe.js");

const table = no => ({ no, a: ["Anna Rossi", "Bruno Bianchi"], b: ["Niccolò D’Amico", "Marko Nikolić"] });
const text = doc => doc.output();

test("segnapunti: tre per foglio, sempre orizzontale", () => {
  for (const hands of [3, 4]) {
    const doc = scoreSheets(jsPDF, { title: "x", hands, round: 2, tables: [1, 2, 3, 4].map(table) });
    assert.equal(doc.getNumberOfPages(), 2);
    for (const page of [1, 2]) {
      const { topRightX: width, topRightY: height } = doc.getPageInfo(page).pageContext.mediaBox;
      assert.ok(width > height);
    }
    assert.equal(text(doc).split(`(mano ${hands})`).length - 1, 4);
    assert.match(text(doc), /Nikolic/);
  }
});

test("tavoli: molti turni vanno su più pagine verticali", () => {
  const columns = [{ title: "Tavolo", share: 0.5 }, { title: "Giocatori", share: 0.5 }];
  const rows = Array.from({ length: 10 }, (_, i) => [i + 1, ["Anna Rossi", "Bruno Bianchi"]]);
  const doc = report(jsPDF, { title: "Tavoli", subtitle: "x", blocks: [1, 2, 3].map(n => ({ heading: `Turno ${n}`, columns, rows })) });
  assert.equal(doc.getNumberOfPages(), 3);
  assert.equal(text(doc).split("(Bruno Bianchi)").length - 1, 30);
});
