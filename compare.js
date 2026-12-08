// Compares two brews side by side: works out which values differ and how far
// the newer brew moved, then draws that as a table. It knows nothing about the
// page; photo thumbnails are looked up through a function the page supplies.
//
//   comparison.rows(older, newer)                   -> the rows, for drawing or testing
//   comparison.render(older, newer, { getThumbnailUrl, formatDate }) -> an element to put in a dialog
//
// The older brew goes on the left and the newer on the right, so a change
// reads as "what changed since".

const comparison = (() => {
  const MINUS = "−"; // a real minus sign, wider than a hyphen

  const toNumber = (value) =>
    value === "" || value == null || !Number.isFinite(Number(value)) ? null : Number(value);

  // "00:28.50" -> 28.5, or null if it isn't a time
  const toSeconds = (value) => {
    const match = /^(\d{1,2}):(\d{1,2})(?:\.(\d{1,2}))?$/.exec(String(value ?? "").trim());
    if (!match) return null;
    const [, minutes, seconds, hundredths = "0"] = match;
    return Number(minutes) * 60 + Number(seconds) + Number(hundredths.padEnd(2, "0")) / 100;
  };

  // Names are the same ignoring case and extra spaces
  const key = (value) => String(value ?? "").trim().toLowerCase().replace(/\s+/g, " ");

  const round = (value, digits) => Number(value.toFixed(digits));
  const plain = (value, digits) => String(round(value, digits));

  const text = (field) => (brew) => String(brew[field] ?? "").trim();
  const number = (field) => (brew) => toNumber(brew[field]);

  const ratio = (brew) => {
    const dose = toNumber(brew.doseIn);
    const yieldOut = toNumber(brew.doseOut);
    return dose > 0 && yieldOut > 0 ? yieldOut / dose : null;
  };

  // kind: text | number | list. For numbers, `digits` is how many decimals are
  // shown and compared (the form accepts any decimal, so grams and grind keep
  // two; time and the ratio are shown to one, as everywhere else in the app),
  // `format` writes the value and `deltaUnit` follows a change.
  const FIELDS = [
    { label: "Roastery", kind: "text", read: text("roastery") },
    { label: "Bean", kind: "text", read: text("bean"), hideWhenBothEmpty: true },
    { label: "Roast", kind: "text", read: text("roastLevel") },
    { label: "Machine", kind: "text", read: text("machine") },
    { label: "Grinder", kind: "text", read: text("grinder") },
    { label: "Grind size", kind: "number", read: number("grindSize"), digits: 2, format: (v) => plain(v, 2) },
    { label: "Dose", kind: "number", read: number("doseIn"), digits: 2, format: (v) => `${plain(v, 2)} g`, deltaUnit: " g" },
    { label: "Yield", kind: "number", read: number("doseOut"), digits: 2, format: (v) => `${plain(v, 2)} g`, deltaUnit: " g" },
    { label: "Ratio", kind: "number", read: ratio, digits: 1, format: (v) => `1:${v.toFixed(1)}` },
    { label: "Time", kind: "number", read: (brew) => toSeconds(brew.extractionTime), digits: 1, format: (v) => `${v.toFixed(1)} s`, deltaUnit: " s" },
    {
      label: "Rating",
      kind: "number",
      read: (brew) => (Number.isInteger(brew.rating) ? brew.rating : null),
      digits: 0,
      format: (v) => `${v}★`,
      deltaUnit: "★",
    },
    { label: "Tasting notes", kind: "list", read: (brew) => (brew.tasteNotes ?? []).map(String) },
    { label: "Observations", kind: "text", read: text("observations"), hideWhenBothEmpty: true },
  ];

  const compareField = (field, older, newer) => {
    const a = field.read(older);
    const b = field.read(newer);

    if (field.kind === "list") {
      const aKeys = new Set(a.map(key));
      const bKeys = new Set(b.map(key));
      const differs = aKeys.size !== bKeys.size || [...aKeys].some((k) => !bKeys.has(k));
      return {
        left: a.map((note) => ({ text: note, unique: !bKeys.has(key(note)) })),
        right: b.map((note) => ({ text: note, unique: !aKeys.has(key(note)) })),
        differs,
        delta: null,
        empty: a.length === 0 && b.length === 0,
      };
    }

    if (field.kind === "number") {
      // Compared as shown, so 2.00 and 2.04 are the same ratio
      const ra = a === null ? null : round(a, field.digits);
      const rb = b === null ? null : round(b, field.digits);
      const differs = ra !== rb;
      let delta = null;
      if (differs && ra !== null && rb !== null) {
        const change = rb - ra;
        delta = `${change > 0 ? "+" : MINUS}${plain(Math.abs(change), field.digits)}${field.deltaUnit ?? ""}`;
      }
      return {
        left: ra === null ? null : field.format(ra),
        right: rb === null ? null : field.format(rb),
        differs,
        delta,
        empty: ra === null && rb === null,
      };
    }

    return {
      left: a || null,
      right: b || null,
      differs: key(a) !== key(b),
      delta: null,
      empty: !a && !b,
    };
  };

  const rows = (older, newer) =>
    FIELDS.map((field) => ({ label: field.label, kind: field.kind, ...compareField(field, older, newer) })).filter(
      (row, index) => !(FIELDS[index].hideWhenBothEmpty && row.empty)
    );

  // -------------------- DRAWING --------------------

  const el = (tag, className, content) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (content != null) node.textContent = content;
    return node;
  };

  const hidden = (content) => el("span", "visually-hidden", content);

  const headCell = (brew, which, getThumbnailUrl, formatDate) => {
    const cell = el("th", "compare-head");
    cell.scope = "col";
    cell.append(el("span", "compare-which", which));

    if (brew.media?.length > 0) {
      const photo = el("div", "compare-photo");
      const image = document.createElement("img");
      image.alt = "";
      photo.append(image);
      cell.append(photo);
      Promise.resolve(getThumbnailUrl(brew))
        .then((url) => (url ? (image.src = url) : photo.remove()))
        .catch(() => photo.remove());
    }

    cell.append(el("span", "compare-title", brew.bean || brew.roastery || "Untitled brew"));
    if (brew.bean && brew.roastery) cell.append(el("span", "compare-sub", brew.roastery));
    cell.append(
      el(
        "span",
        "compare-sub",
        formatDate(brew.id)
      )
    );
    if (Number.isInteger(brew.rating) && brew.rating >= 1) {
      const stars = el("span", "compare-stars", "★".repeat(brew.rating) + "☆".repeat(5 - brew.rating));
      stars.setAttribute("role", "img");
      stars.setAttribute("aria-label", `${brew.rating} out of 5 stars`);
      cell.append(stars);
    }
    return cell;
  };

  const valueCell = (value, kind, delta) => {
    const cell = el("td", "compare-value");
    if (kind === "list") {
      if (value.length === 0) {
        cell.classList.add("empty");
        cell.textContent = "—";
      } else {
        const chips = el("span", "compare-chips");
        value.forEach((note) =>
          chips.append(el("span", `compare-chip${note.unique ? " unique" : ""}`, note.text))
        );
        cell.append(chips);
      }
    } else if (value === null) {
      cell.classList.add("empty");
      cell.textContent = "—";
    } else {
      cell.append(el("span", "compare-text", value));
    }
    if (delta) {
      const change = el("span", "compare-delta");
      change.append(hidden("change: "), document.createTextNode(delta));
      cell.append(change);
    }
    return cell;
  };

  const render = (
    older,
    newer,
    {
      getThumbnailUrl = () => null,
      formatDate = (ms) => new Date(ms).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }),
    } = {}
  ) => {
    const wrapper = el("div", "compare-scroll");
    const table = el("table", "compare-table");
    table.append(el("caption", "visually-hidden", "Two brews compared, the older on the left and the newer on the right"));

    const head = el("thead");
    const headRow = el("tr");
    const corner = el("td", "compare-corner");
    corner.append(hidden("Field"));
    headRow.append(corner, headCell(older, "Older", getThumbnailUrl, formatDate), headCell(newer, "Newer", getThumbnailUrl, formatDate));
    head.append(headRow);

    const body = el("tbody");
    rows(older, newer).forEach((row) => {
      const tr = el("tr", row.differs ? "differs" : "");
      const label = el("th", "compare-label", row.label);
      label.scope = "row";
      if (row.differs) label.append(hidden(" (differs)"));
      tr.append(label, valueCell(row.left, row.kind), valueCell(row.right, row.kind, row.delta));
      body.append(tr);
    });

    table.append(head, body);
    wrapper.append(table);
    return wrapper;
  };

  return { rows, render };
})();
