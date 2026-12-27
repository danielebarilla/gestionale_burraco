/* Fogli da stampare, come PDF già impaginati: il browser non può cambiarne orientamento o contenuto.
 * `JsPDF` è la classe di vendor/jspdf. Misure in millimetri. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./punteggi.js"));
  else root.Stampe = factory(root.Punteggi);
})(typeof self !== "undefined" ? self : this, function (Punteggi) {
  const PT = 72 / 25.4;
  const TINT = [223, 242, 239];
  const SHADE = [242, 247, 245];

  /** I caratteri standard dei PDF coprono le lingue dell'Europa occidentale: gli altri perdono l'accento. */
  const plain = text => String(text).normalize("NFC").replace(/[^\u0000-\u00ff\u20ac]/g, c => {
    const base = c.normalize("NFD")[0];
    return base <= "\u00ff" ? base : ({ "đ": "d", "Đ": "D", "ł": "l", "Ł": "L", "ı": "i", "’": "'" }[c] || "?");
  });

  /** Scrive nel riquadro, al centro in verticale: va a capo su due righe e rimpicciolisce se non ci sta. */
  function write(doc, text, x, y, w, h, { size = 10, bold = false, italic = false, align = "left", pad = 1.3 } = {}) {
    const value = plain(text);
    if (!value) return;
    doc.setFont("helvetica", bold ? "bold" : italic ? "italic" : "normal");
    const room = w - pad * 2;
    let lines;
    for (; ; size -= 0.5) {
      doc.setFontSize(size);
      lines = doc.splitTextToSize(value, room);
      const fits = lines.every(l => doc.getTextWidth(l) <= room) && lines.length * (size / PT) * 1.05 <= h;
      if ((fits && lines.length <= 2) || size <= 5) break;
    }
    const line = (size / PT) * 1.05;
    const left = { left: x + pad, center: x + w / 2, right: x + w - pad }[align];
    const first = y + h / 2 - ((lines.length - 1) * line) / 2 + (size / PT) * 0.35;
    lines.forEach((l, i) => doc.text(l, left, first + i * line, { align }));
  }

  function line(doc, x1, y1, x2, y2, { width = 0.3, gray = 0, dashed = false } = {}) {
    doc.setLineWidth(width);
    doc.setDrawColor(gray);
    doc.setLineDashPattern(dashed ? [0.9, 0.7] : [], 0);
    doc.line(x1, y1, x2, y2);
  }

  function fill(doc, x, y, w, h, color) {
    doc.setFillColor(...color);
    doc.rect(x, y, w, h, "F");
  }

  function scoreSheet(doc, x, top, w, { hands, round, table }) {
    const cols = [0, 0.18, 0.35, 0.675, 1].map(c => x + w * c);
    const [c0, c1, c2, c3, c4] = cols;
    const rowH = hands === 3 ? 7 : 6;
    const vpH = hands === 3 ? 4.5 : 4.1;
    const light = { width: 0.2, gray: 205 };
    const lame = table.a.length === 1;

    write(doc, "Segnapunti ufficiale Burraco", x, top, w, 5, { size: 10.5, align: "center" });
    const start = top + 6;
    let y = start;

    for (const [from, to] of [[c2, c3], [c3, c4]]) {
      write(doc, lame ? "Giocatore" : "Coppia", from, y, to - from, 5.5, { size: 8.5, align: "center" });
    }
    line(doc, c0, y, c4, y, light);
    y += 5.5;
    line(doc, c0, y, c4, y);

    [["Turno", round], ["Tavolo", table.no]].forEach(([label, number], i) => {
      write(doc, label, c0, y, c1 - c0, 9);
      write(doc, `n. ${number}`, c1, y, c2 - c1, 9, { size: 12, bold: true });
      write(doc, table.a[i] || "", c2, y, c3 - c2, 9, { bold: true });
      write(doc, table.b[i] || "", c3, y, c4 - c3, 9, { bold: true });
      y += 9;
      line(doc, i ? c0 : c2, y, c4, y);
    });

    const row = (first, second, kind, options = {}) => {
      if (kind === "total") fill(doc, c0, y, w, rowH, TINT);
      if (second === undefined) write(doc, first, c0, y, c2 - c0, rowH, options);
      else {
        write(doc, first, c0, y, c1 - c0, rowH);
        write(doc, second, c1, y, c2 - c1, rowH, { bold: kind === "total" });
      }
      y += rowH;
      if (kind === "dotted") {
        line(doc, c0, y, c2, y, light);
        line(doc, c2, y, c4, y, { dashed: true });
      } else line(doc, c0, y, c4, y);
    };
    for (let hand = 1; hand <= hands; hand++) {
      row(`mano ${hand}`, "Base", "dotted");
      row("", "Punti", "dotted");
      row("", "Totale", "total");
    }
    const handsEnd = y;
    row("somme da sottrarre", undefined, "dotted", { size: 8, italic: true, align: "right" });
    row("Differenze (+/-)", undefined, "total", { bold: true });
    row("Victory Points", undefined, "last", { align: "right" });

    line(doc, c1, start, c1, handsEnd, light);
    line(doc, c0, start, c0, y);
    [c2, c3, c4].forEach(c => line(doc, c, start, c, y));

    y += 3;
    write(doc, "Victory points", x, y, w, 5, { size: 10.5, align: "center" });
    y += 6;
    const v = [0, 1 / 3, 2 / 3, 1].map(c => x + w * c);
    const vpTop = y;
    const cell = (text, i, options) => write(doc, text, v[i], y, w / 3, vpH, { size: 9, align: "center", ...options });
    write(doc, "Differenze", v[0], y, (w * 2) / 3, vpH, { size: 9, align: "center" });
    write(doc, "Victory point", v[2], y, w / 3, vpH * 2, { size: 9, align: "center" });
    y += vpH;
    fill(doc, v[0], y, (w * 2) / 3, vpH, SHADE);
    cell("da", 0);
    cell("a", 1);
    line(doc, v[0], y, v[2], y, light);
    y += vpH;
    Punteggi.victoryRows(hands).forEach((r, i) => {
      if (i % 2) fill(doc, x, y, w, vpH, SHADE);
      cell(r.from, 0);
      cell(r.to, 1);
      cell(r.vp, 2, { bold: true });
      line(doc, x, y, x + w, y, light);
      y += vpH;
    });
    line(doc, x, vpTop, x + w, vpTop, light);
    line(doc, x, y, x + w, y, light);
    line(doc, v[1], vpTop + vpH, v[1], y, light);
    [v[0], v[2], v[3]].forEach(c => line(doc, c, vpTop, c, y, light));
  }

  /**
   * Segnapunti di tutto il torneo, un foglio A4 orizzontale per tavolo con i turni affiancati.
   * Dopo tre turni il tavolo continua su un altro foglio; due tavoli non stanno mai sullo stesso.
   * `tables`: { no, rounds: [{ round, a: [nomi], b: [nomi] }] }.
   */
  function scoreSheets(JsPDF, { title, hands, tables }) {
    const doc = new JsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
    doc.setProperties({ title });
    const margin = 9;
    const gap = 11;
    const w = (297 - margin * 2 - gap * 2) / 3;
    tables.forEach(({ no, rounds }, t) => {
      rounds.forEach(({ round, a, b }, i) => {
        if (i % 3 === 0 && (t || i)) doc.addPage("a4", "landscape");
        scoreSheet(doc, margin + (i % 3) * (w + gap), 9, w, { hands, round, table: { no, a, b } });
      });
    });
    return doc;
  }

  /** Documento verticale con titolo e tabelle; un blocco che non ci sta passa alla pagina dopo. */
  function report(JsPDF, { title, subtitle, blocks }) {
    const doc = new JsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
    doc.setProperties({ title: `${title}, ${subtitle}` });
    const left = 16;
    const width = 210 - left * 2;
    const bottom = 297 - 16;
    let y = 16;

    write(doc, title, left, y, width, 10, { size: 22, bold: true, pad: 0 });
    y += 11;
    write(doc, subtitle, left, y, width, 6, { size: 11, pad: 0 });
    y += 11;

    for (const { heading, columns, rows } of blocks) {
      const heightOf = row => 3.5 + 5 * Math.max(...row.map(c => (Array.isArray(c) ? c.length : 1)));
      const cells = (row, h, header) => {
        let x = left;
        row.forEach((content, i) => {
          const { share, align, bold } = columns[i];
          const list = Array.isArray(content) ? content : [content];
          const lineH = (h - 1.5) / list.length;
          list.forEach((text, k) => write(doc, text, x, y + 0.75 + k * lineH, width * share, lineH,
            { size: 11, align, bold: header || bold }));
          x += width * share;
        });
        y += h;
        line(doc, left, y, left + width, y, { width: 0.2, gray: header ? 0 : 150 });
      };
      const head = () => cells(columns.map(c => c.title), 8, true);
      const total = (heading ? 10 : 0) + 8 + rows.reduce((sum, r) => sum + heightOf(r), 0);
      if (y + Math.min(total, 60) > bottom || (total <= bottom - 16 && y + total > bottom)) {
        doc.addPage("a4", "portrait");
        y = 16;
      }
      if (heading) {
        write(doc, heading, left, y, width, 8, { size: 14, bold: true, pad: 0 });
        y += 9;
      }
      head();
      for (const row of rows) {
        if (y + heightOf(row) > bottom) {
          doc.addPage("a4", "portrait");
          y = 16;
          head();
        }
        cells(row, heightOf(row));
      }
      y += 8;
    }
    return doc;
  }

  return { scoreSheets, report };
});
