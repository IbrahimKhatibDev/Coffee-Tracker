// Turns brews into a CSV file for spreadsheets. It is a plain function of the
// brews it is given and knows nothing about the page.
//
//   createBrewsCsv(brews) -> Blob
//
// The file is UTF-8 with a byte-order mark so Excel reads accented names, has
// one row per brew (newest first) and uses CRLF line endings. It is for
// reading in a spreadsheet, not a backup: it holds no photos and can't be
// imported back.

const createBrewsCsv = (() => {
  // The byte-order mark, U+FEFF. It is an invisible character: copy it, don't retype it.
  const BYTE_ORDER_MARK = "﻿";
  // A spreadsheet runs a cell that starts with one of these as a formula
  const FORMULA_START = /^[=+\-@\t\r]/;

  const pad = (number) => String(number).padStart(2, "0");

  const formatDateTime = (ms) => {
    const date = new Date(ms);
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
  };

  // "00:28.50" -> 28.5, or null if it isn't a time
  const toSeconds = (value) => {
    const match = /^(\d{1,2}):(\d{1,2})(?:\.(\d{1,2}))?$/.exec(String(value ?? "").trim());
    if (!match) return null;
    const [, minutes, seconds, hundredths = "0"] = match;
    return Number(minutes) * 60 + Number(seconds) + Number(hundredths.padEnd(2, "0")) / 100;
  };

  const toNumber = (value) =>
    value === "" || value == null || !Number.isFinite(Number(value)) ? null : Number(value);

  // Numbers go in as plain text digits; null becomes an empty cell
  const number = (value, digits = 2) =>
    value === null ? "" : String(Number(value.toFixed(digits)));

  const text = (value) => ({ text: String(value ?? "") });

  // Quote a cell if it has a comma, quote or line break. Free text also gets
  // a leading apostrophe if a spreadsheet would take it for a formula.
  const cell = (value) => {
    let out = typeof value === "object" ? value.text : value;
    if (typeof value === "object" && FORMULA_START.test(out)) out = `'${out}`;
    return /[",\r\n]/.test(out) ? `"${out.replace(/"/g, '""')}"` : out;
  };

  const COLUMNS = [
    ["Date", (brew) => formatDateTime(brew.id)],
    ["Roastery", (brew) => text(brew.roastery)],
    ["Bean", (brew) => text(brew.bean)],
    ["Roast level", (brew) => text(brew.roastLevel)],
    ["Machine", (brew) => text(brew.machine)],
    ["Grinder", (brew) => text(brew.grinder)],
    ["Grind size", (brew) => number(toNumber(brew.grindSize))],
    ["Dose in (g)", (brew) => number(toNumber(brew.doseIn))],
    ["Yield (g)", (brew) => number(toNumber(brew.doseOut))],
    [
      "Ratio (1:x)",
      (brew) => {
        const dose = toNumber(brew.doseIn);
        const yieldOut = toNumber(brew.doseOut);
        return dose > 0 && yieldOut > 0 ? number(yieldOut / dose) : "";
      },
    ],
    ["Time (s)", (brew) => number(toSeconds(brew.extractionTime))],
    ["Rating", (brew) => (Number.isInteger(brew.rating) ? String(brew.rating) : "")],
    ["Tasting notes", (brew) => text((brew.tasteNotes ?? []).join("; "))],
    ["Observations", (brew) => text(brew.observations)],
  ];

  return (brews) => {
    const header = COLUMNS.map(([name]) => cell(name)).join(",");
    const rows = [...brews]
      .sort((a, b) => b.id - a.id)
      .map((brew) => COLUMNS.map(([, read]) => cell(read(brew))).join(","));
    return new Blob([BYTE_ORDER_MARK, [header, ...rows].join("\r\n"), "\r\n"], {
      type: "text/csv;charset=utf-8",
    });
  };
})();
