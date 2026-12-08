// Insights page: charts and summaries worked out from the saved brews.
//
// Loaded after app.js, whose `brewLog` and `parseTime` it reads. Everything it
// draws is built with textContent and setAttribute, never innerHTML, so bean
// and grinder names can't inject markup.

const insights = (() => {
  const TOP_RATING = 4; // "top shots" are rated 4 or 5 stars
  const TREND_WINDOW = 5; // shots in the rolling average
  const DAY_MS = 24 * 60 * 60 * 1000;
  const RANGE_DAYS = { 30: 30, 90: 90, 365: 365, all: null };

  // -------------------- CALCULATIONS --------------------

  // Beans and grinders are grouped ignoring case and extra spaces
  const keyOf = (name) => name.trim().toLowerCase().replace(/\s+/g, " ");

  const toNumber = (value) =>
    value === "" || value == null || !Number.isFinite(Number(value))
      ? null
      : Number(value);

  const mean = (values) => values.reduce((sum, v) => sum + v, 0) / values.length;

  const median = (values) => {
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  };

  // mean, min and max of the values that exist; null when there are none
  const summarize = (values) => {
    const present = values.filter((v) => v !== null);
    if (present.length === 0) return null;
    return {
      mean: mean(present),
      min: Math.min(...present),
      max: Math.max(...present),
    };
  };

  // Turn saved brews into plain numbers. A brew's id is when it was made.
  // A "bean" here is one roastery + bean pair, shown as "Rogue Wave · Ethiopia
  // Guji"; a brew with no bean groups under its roastery alone.
  const prepare = (brews) =>
    brews.map((brew) => {
      const roastery = String(brew.roastery ?? "").trim();
      const beanName = String(brew.bean ?? "").trim();
      const bean = [roastery, beanName].filter(Boolean).join(" · ") || "Unnamed bean";
      const grinder = String(brew.grinder ?? "").trim();
      const ms = parseTime(String(brew.extractionTime ?? ""));
      const doseIn = toNumber(brew.doseIn);
      const doseOut = toNumber(brew.doseOut);
      const hasRatio = doseIn > 0 && doseOut > 0;
      return {
        id: brew.id,
        bean,
        beanKey: `${keyOf(roastery)}|${keyOf(beanName)}`,
        grinder,
        grinderKey: keyOf(grinder),
        rating:
          Number.isInteger(brew.rating) && brew.rating >= 1 && brew.rating <= 5
            ? brew.rating
            : null,
        seconds: ms === null ? null : ms / 1000,
        doseIn: doseIn > 0 ? doseIn : null,
        doseOut: doseOut > 0 ? doseOut : null,
        ratio: hasRatio ? doseOut / doseIn : null,
        grind: toNumber(brew.grindSize),
      };
    });

  // Each bean once, named as you most recently spelled it, busiest first
  const listBeans = (shots) => {
    const beans = new Map();
    [...shots]
      .sort((a, b) => a.id - b.id)
      .forEach((shot) => {
        const entry = beans.get(shot.beanKey) ?? {
          key: shot.beanKey,
          name: shot.bean,
          count: 0,
        };
        entry.name = shot.bean;
        entry.count++;
        beans.set(shot.beanKey, entry);
      });
    return [...beans.values()].sort(
      (a, b) => b.count - a.count || a.name.localeCompare(b.name)
    );
  };

  // Every shot for the chosen bean and period (period counts back from now).
  // The whole page works from this, so the filters apply to every section.
  const selectShots = (shots, { bean, range }, now) => {
    const days = RANGE_DAYS[range] ?? null;
    return shots.filter(
      (shot) =>
        (bean === "all" || shot.beanKey === bean) &&
        (days === null || shot.id >= now - days * DAY_MS)
    );
  };

  // The rated ones among them
  const selectRated = (shots, filters, now) =>
    selectShots(shots, filters, now).filter((shot) => shot.rating !== null);

  // The headline numbers for the selection: how many shots (and how many in
  // the last week), the average rating, how long the 4–5★ shots run, and the
  // bean rated highest. A bean needs two rated shots to count as best, unless
  // none has two yet.
  const glance = (selected, now) => {
    const rated = selected.filter((shot) => shot.rating !== null);
    const topTimes = rated
      .filter((shot) => shot.rating >= TOP_RATING && shot.seconds !== null)
      .map((shot) => shot.seconds);

    const byBean = new Map();
    rated.forEach((shot) => {
      const entry = byBean.get(shot.beanKey) ?? { ratings: [], last: 0 };
      entry.ratings.push(shot.rating);
      entry.last = Math.max(entry.last, shot.id);
      byBean.set(shot.beanKey, entry);
    });
    const names = new Map(listBeans(selected).map((bean) => [bean.key, bean.name]));
    const candidates = [...byBean.entries()].map(([key, entry]) => ({
      name: names.get(key),
      count: entry.ratings.length,
      average: mean(entry.ratings),
      last: entry.last,
    }));
    const enough = candidates.filter((bean) => bean.count >= 2);
    const [best] = (enough.length > 0 ? enough : candidates).sort(
      (a, b) => b.average - a.average || b.count - a.count || b.last - a.last
    );

    return {
      shots: selected.length,
      thisWeek: selected.filter((shot) => shot.id >= now - 7 * DAY_MS).length,
      rated: rated.length,
      average: rated.length > 0 ? mean(rated.map((shot) => shot.rating)) : null,
      topCount: topTimes.length,
      topSeconds: topTimes.length > 0 ? median(topTimes) : null,
      bestBean: best ?? null,
    };
  };

  // Average rating of each shot and the ones just before it
  const rollingAverage = (rated) => {
    const ordered = [...rated].sort((a, b) => a.id - b.id);
    return ordered.map((shot, index) => ({
      id: shot.id,
      value: mean(
        ordered
          .slice(Math.max(0, index - TREND_WINDOW + 1), index + 1)
          .map((s) => s.rating)
      ),
    }));
  };

  // Average of each shot's own ratio (out / in), so every shot counts equally
  const ratioByBean = (shots) => {
    const groups = new Map();
    shots.forEach((shot) => {
      if (shot.ratio === null) return;
      const list = groups.get(shot.beanKey) ?? [];
      list.push(shot);
      groups.set(shot.beanKey, list);
    });

    const names = new Map(listBeans(shots).map((bean) => [bean.key, bean.name]));
    return [...groups.entries()]
      .map(([key, list]) => ({
        key,
        name: names.get(key),
        count: list.length,
        ratio: mean(list.map((s) => s.ratio)),
      }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  };

  // Average recipe of the top-rated shots. Grind numbers from different
  // grinders mean different things, so each bean + grinder is its own group.
  const bestSettings = (shots) => {
    const names = new Map(listBeans(shots).map((bean) => [bean.key, bean.name]));
    const groups = new Map();

    [...shots]
      .filter((shot) => shot.rating !== null && shot.rating >= TOP_RATING)
      .sort((a, b) => a.id - b.id)
      .forEach((shot) => {
        const key = `${shot.beanKey}|${shot.grinderKey}`;
        const group = groups.get(key) ?? { beanKey: shot.beanKey, shots: [] };
        group.shots.push(shot);
        groups.set(key, group);
      });

    return [...groups.values()]
      .map(({ beanKey, shots: list }) => ({
        bean: names.get(beanKey),
        grinder: list[list.length - 1].grinder, // most recent spelling
        count: list.length,
        doseIn: summarize(list.map((s) => s.doseIn)),
        doseOut: summarize(list.map((s) => s.doseOut)),
        ratio: summarize(list.map((s) => s.ratio)),
        seconds: summarize(list.map((s) => s.seconds)),
        grind: summarize(list.map((s) => s.grind)),
      }))
      .sort((a, b) => b.count - a.count || a.bean.localeCompare(b.bean));
  };

  // -------------------- FORMATTING --------------------

  const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;
  // 18 -> "18", 18.04 -> "18", 18.06 -> "18.1"
  const trim = (value, digits = 1) => String(Number(value.toFixed(digits)));
  const formatSeconds = (value) => `${value.toFixed(1)} s`;
  const formatDate = (ms) =>
    new Date(ms).toLocaleDateString(undefined, {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  // "27.5–30.2", or nothing when every shot had the same value
  const formatSpread = (stat) =>
    stat.min === stat.max ? "" : `${trim(stat.min)}–${trim(stat.max)}`;

  // -------------------- DOM + SVG HELPERS --------------------

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  };

  const SVG_NS = "http://www.w3.org/2000/svg";
  const svg = (name, attrs = {}, text) => {
    const node = document.createElementNS(SVG_NS, name);
    Object.entries(attrs).forEach(([key, value]) => node.setAttribute(key, value));
    if (text != null) node.textContent = text;
    return node;
  };

  // Linear scale from a data range to a pixel range
  const scale = (d0, d1, r0, r1) => (value) =>
    d1 === d0 ? (r0 + r1) / 2 : r0 + ((value - d0) / (d1 - d0)) * (r1 - r0);

  const paddedDomain = (min, max, minPad) => {
    const pad = Math.max((max - min) * 0.04, minPad);
    return [min - pad, max + pad];
  };

  const timeTicks = (min, max) => {
    const span = max - min;
    const step = [1, 2, 5, 10, 15, 30, 60, 120].find((s) => span / s <= 7) ?? 240;
    const ticks = [];
    for (let t = Math.ceil(min / step) * step; t <= max; t += step) ticks.push(t);
    return ticks;
  };

  const dateTicks = (min, max, count) =>
    min === max
      ? [min]
      : Array.from({ length: count }, (_, i) => min + ((max - min) * i) / (count - 1));

  // The frame shared by both rating charts: rating rows (1-5) down the side
  const buildChart = ({ width, xDomain, xTicks, formatTick, label, topMargin = 14 }) => {
    const height = Math.round(Math.min(300, Math.max(210, width * 0.55)));
    const plot = {
      left: 38,
      right: width - 14,
      top: topMargin,
      bottom: height - 34,
    };
    const x = scale(xDomain[0], xDomain[1], plot.left, plot.right);
    const y = scale(0.5, 5.5, plot.bottom, plot.top);

    const root = svg("svg", {
      class: "chart-svg",
      width,
      height,
      viewBox: `0 0 ${width} ${height}`,
      role: "img",
      "aria-label": label,
    });

    for (let rating = 1; rating <= 5; rating++) {
      root.append(
        svg("line", {
          class: "chart-grid",
          x1: plot.left,
          x2: plot.right,
          y1: y(rating),
          y2: y(rating),
        }),
        svg(
          "text",
          { class: "chart-label", x: plot.left - 8, y: y(rating), dy: "0.35em", "text-anchor": "end" },
          `${rating}★`
        )
      );
    }

    // Short spans can format several ticks identically; show each label once
    const seen = new Set();
    xTicks.forEach((tick) => {
      const text = formatTick(tick);
      if (seen.has(text)) return;
      seen.add(text);

      const nearRight = x(tick) > plot.right - 22;
      root.append(
        svg("line", {
          class: "chart-grid",
          x1: x(tick),
          x2: x(tick),
          y1: plot.bottom,
          y2: plot.bottom + 4,
        }),
        svg(
          "text",
          {
            class: "chart-label",
            x: x(tick),
            y: plot.bottom + 18,
            "text-anchor": nearRight ? "end" : "middle",
          },
          text
        )
      );
    });

    return { root, x, y, plot };
  };

  const dotTitle = (shot) =>
    [
      formatDate(shot.id),
      shot.bean,
      `${shot.rating}★`,
      shot.seconds === null ? null : formatSeconds(shot.seconds),
    ]
      .filter(Boolean)
      .join(" · ");

  const addDots = (chart, shots, xOf) => {
    shots.forEach((shot) => {
      const dot = svg("circle", {
        class: "chart-dot",
        cx: xOf(shot),
        cy: chart.y(shot.rating),
        r: 4.5,
      });
      dot.append(svg("title", {}, dotTitle(shot)));
      chart.root.append(dot);
    });
  };

  // -------------------- RENDERING --------------------

  const view = document.getElementById("insightsView");
  const logView = document.getElementById("logView");
  const emptyEl = document.getElementById("insightsEmpty");
  const contentEl = document.getElementById("insightsContent");
  const beanSelect = document.getElementById("insightsBean");
  const rangeSelect = document.getElementById("insightsRange");
  const trendSummary = document.getElementById("trendSummary");
  const trendChart = document.getElementById("trendChart");
  const timeSummary = document.getElementById("timeSummary");
  const timeChart = document.getElementById("timeChart");
  const ratioBars = document.getElementById("ratioBars");
  const summaryEl = document.getElementById("insightsSummary");
  const bestSettingsEl = document.getElementById("bestSettings");
  const savedView = document.getElementById("savedView");
  const brewsView = document.getElementById("brewsView");
  const tabs = document.querySelectorAll(".view-tab");

  // Kept while you move between tabs
  const filters = { bean: "all", range: "all" };
  let renderedWidth = 0;

  const showMessage = (summaryEl, chartEl, summary, message) => {
    summaryEl.textContent = summary;
    chartEl.replaceChildren(el("p", "empty-state", message));
  };

  // Every bean stays in the list, but its count is for the chosen period,
  // so it matches the Shots tile once you pick it
  const fillBeanSelect = (beans, inPeriod) => {
    if (filters.bean !== "all" && !beans.some((b) => b.key === filters.bean)) {
      filters.bean = "all";
    }
    const counts = new Map(inPeriod.map((bean) => [bean.key, bean.count]));
    beanSelect.replaceChildren(
      new Option("All beans", "all"),
      ...beans.map(
        (bean) => new Option(`${bean.name} (${counts.get(bean.key) ?? 0})`, bean.key)
      )
    );
    beanSelect.value = filters.bean;
    rangeSelect.value = filters.range;
  };

  // The tiles at the top. With one bean chosen, "Best bean" has nothing to
  // compare, so its place goes to that bean's usual ratio.
  const renderGlance = (selected, now) => {
    const numbers = glance(selected, now);
    const tile = (label, value, note) => {
      const item = el("div", "stat");
      const dd = el("dd", "", value);
      if (note) dd.append(el("span", "stat-note", note));
      item.append(el("dt", "", label), dd);
      return item;
    };

    // With nothing in the selection, every tile says why rather than what's missing
    const missing = (reason) => (numbers.shots === 0 ? "No brews match" : reason);

    const tiles = [
      tile("Shots", String(numbers.shots), `${numbers.thisWeek} in the last 7 days`),
      numbers.average === null
        ? tile("Average rating", "—", missing("None rated yet"))
        : tile("Average rating", `${trim(numbers.average)}★`, plural(numbers.rated, "rated shot")),
      numbers.topSeconds === null
        ? tile("Top shots run", "—", missing(`No ${TOP_RATING}–5★ shots yet`))
        : tile("Top shots run", formatSeconds(numbers.topSeconds), `${plural(numbers.topCount, "shot")} rated ${TOP_RATING}–5★`),
    ];

    if (filters.bean === "all") {
      const best = numbers.bestBean;
      tiles.push(
        best
          ? tile("Best bean", best.name, `${trim(best.average)}★ over ${plural(best.count, "shot")}`)
          : tile("Best bean", "—", missing("Rate a few shots"))
      );
    } else {
      const ratios = selected.filter((shot) => shot.ratio !== null).map((shot) => shot.ratio);
      tiles.push(
        ratios.length > 0
          ? tile("Usual ratio", `1:${mean(ratios).toFixed(1)}`, `Across ${plural(ratios.length, "shot")}`)
          : tile("Usual ratio", "—", missing("No dose and yield yet"))
      );
    }
    summaryEl.replaceChildren(...tiles);
  };

  const renderTrend = (rated, hasAnyRated, width) => {
    if (rated.length === 0) {
      showMessage(
        trendSummary,
        trendChart,
        "",
        hasAnyRated
          ? "No rated shots match this bean and period."
          : "Rate a few shots to see how they are trending."
      );
      return;
    }

    const average = mean(rated.map((s) => s.rating));
    const rolling = rollingAverage(rated);
    let summary = `${plural(rated.length, "rated shot")} · average ${trim(average)}★`;
    if (rated.length > TREND_WINDOW) {
      summary += ` · last ${TREND_WINDOW} average ${trim(rolling[rolling.length - 1].value)}★`;
    }
    trendSummary.textContent = summary;

    const ids = rated.map((s) => s.id);
    const [min, max] = [Math.min(...ids), Math.max(...ids)];
    const spanDays = (max - min) / DAY_MS;
    const dateFormat =
      spanDays > 300
        ? { month: "short", year: "2-digit" }
        : { day: "numeric", month: "short" };

    const chart = buildChart({
      width,
      xDomain: paddedDomain(min, max, DAY_MS / 2),
      xTicks: dateTicks(min, max, width < 420 ? 3 : 5),
      formatTick: (tick) => new Date(tick).toLocaleDateString(undefined, dateFormat),
      label: `Rating over time. ${summary}.`,
    });

    addDots(chart, rated, (shot) => chart.x(shot.id));
    if (rolling.length >= 2) {
      const path = rolling
        .map((p, i) => `${i === 0 ? "M" : "L"}${chart.x(p.id)} ${chart.y(p.value)}`)
        .join(" ");
      chart.root.append(svg("path", { class: "chart-line", d: path }));
    }
    trendChart.replaceChildren(chart.root);
  };

  const renderTimeVsRating = (rated, hasAnyRated, width) => {
    const timed = rated.filter((s) => s.seconds !== null);
    if (timed.length === 0) {
      showMessage(
        timeSummary,
        timeChart,
        "",
        hasAnyRated
          ? "No rated shots match this bean and period."
          : "Rate a few shots to see which extraction times work."
      );
      return;
    }

    const top = timed.filter((s) => s.rating >= TOP_RATING);
    const topMedian = top.length > 0 ? median(top.map((s) => s.seconds)) : null;
    const summary =
      topMedian === null
        ? `No shots rated ${TOP_RATING}–5★ in this selection yet.`
        : `Your ${TOP_RATING}–5★ shots typically run about ${formatSeconds(topMedian)} (${plural(top.length, "shot")}).`;
    timeSummary.textContent = summary;

    const times = timed.map((s) => s.seconds);
    const [lo, hi] = [Math.min(...times), Math.max(...times)];
    const [domainMin, domainMax] = paddedDomain(lo, hi, 2);
    const xDomain = [Math.max(0, domainMin), domainMax];

    const chart = buildChart({
      width,
      xDomain,
      xTicks: timeTicks(xDomain[0], xDomain[1]),
      formatTick: (tick) => `${tick} s`,
      label: `Extraction time against rating. ${summary}`,
      topMargin: 28,
    });

    if (topMedian !== null) {
      const markerX = chart.x(topMedian);
      const nearRight = markerX > chart.plot.right - 130;
      chart.root.append(
        svg("line", {
          class: "chart-marker",
          x1: markerX,
          x2: markerX,
          y1: chart.plot.top - 6,
          y2: chart.plot.bottom,
        }),
        svg(
          "text",
          {
            class: "chart-marker-label",
            x: markerX + (nearRight ? -6 : 6),
            y: 12,
            "text-anchor": nearRight ? "end" : "start",
          },
          `Top shots: ~${formatSeconds(topMedian)}`
        )
      );
    }

    addDots(chart, timed, (shot) => chart.x(shot.seconds));
    timeChart.replaceChildren(chart.root);
  };

  const renderRatios = (shots, hasAnyShots) => {
    const rows = ratioByBean(shots);
    if (rows.length === 0) {
      ratioBars.replaceChildren(
        el(
          "p",
          "empty-state",
          hasAnyShots ? "No brews with a dose and yield yet." : "No brews match this bean and period."
        )
      );
      return;
    }

    const widest = Math.max(...rows.map((r) => r.ratio));
    const list = el("ul", "ratio-bars");
    rows.forEach((row) => {
      const item = el("li", "ratio-row");
      const track = el("span", "ratio-track");
      const fill = el("span", "ratio-fill");
      fill.style.setProperty("--w", `${(row.ratio / widest) * 100}%`);
      track.append(fill);

      const value = el("span", "ratio-value", `1:${row.ratio.toFixed(1)}`);
      value.append(el("span", "ratio-count", ` ${plural(row.count, "shot")}`));
      item.append(el("span", "ratio-name", row.name), track, value);
      list.append(item);
    });
    ratioBars.replaceChildren(list);
  };

  const createBestCard = (group) => {
    const card = el("article", "best-card");
    card.append(el("h4", "best-title", group.bean));
    if (group.grinder) card.append(el("p", "best-grinder", group.grinder));
    card.append(
      el("p", "best-basis", `Average of ${plural(group.count, "shot")} rated ${TOP_RATING}–5★`)
    );

    const stats = el("dl", "best-stats");
    const addStat = (label, stat, format) => {
      if (!stat) return;
      const item = el("div", "stat");
      const value = el("dd", "", format(stat.mean));
      const spread = formatSpread(stat);
      if (spread) value.append(el("span", "stat-note", spread));
      item.append(el("dt", "", label), value);
      stats.append(item);
    };

    addStat("Dose", group.doseIn, (v) => `${trim(v)} g`);
    addStat("Yield", group.doseOut, (v) => `${trim(v)} g`);
    addStat("Ratio", group.ratio, (v) => `1:${v.toFixed(1)}`);
    addStat("Time", group.seconds, formatSeconds);
    addStat("Grind", group.grind, (v) => trim(v));
    card.append(stats);
    return card;
  };

  const renderBest = (shots, hasAnyShots) => {
    const groups = bestSettings(shots);
    if (groups.length === 0) {
      bestSettingsEl.replaceChildren(
        el(
          "p",
          "empty-state",
          hasAnyShots
            ? `Rate a shot ${TOP_RATING}★ or higher to see the settings that work for each bean.`
            : "No brews match this bean and period."
        )
      );
      return;
    }
    bestSettingsEl.replaceChildren(...groups.map(createBestCard));
  };

  const render = () => {
    const shots = prepare(brewLog);
    emptyEl.hidden = shots.length > 0;
    contentEl.hidden = shots.length === 0;
    if (shots.length === 0) return;

    const now = Date.now();
    fillBeanSelect(
      listBeans(shots),
      listBeans(selectShots(shots, { bean: "all", range: filters.range }, now))
    );

    // Charts are drawn at their real pixel width so text stays readable
    const width = Math.floor(trendChart.clientWidth);
    renderedWidth = width;

    const hasAnyRated = shots.some((s) => s.rating !== null);
    const selected = selectShots(shots, filters, now);
    const rated = selected.filter((s) => s.rating !== null);
    renderGlance(selected, now);
    if (width > 0) {
      renderTrend(rated, hasAnyRated, width);
      renderTimeVsRating(rated, hasAnyRated, width);
    }
    renderRatios(selected, selected.length > 0);
    renderBest(selected, selected.length > 0);
  };

  beanSelect.addEventListener("change", () => {
    filters.bean = beanSelect.value;
    render();
  });
  rangeSelect.addEventListener("change", () => {
    filters.range = rangeSelect.value;
    render();
  });

  // Redraw when the width changes (rotation, window resize)
  const redrawIfResized = () => {
    if (!view.hidden && Math.floor(trendChart.clientWidth) !== renderedWidth) render();
  };
  if ("ResizeObserver" in window) {
    new ResizeObserver(redrawIfResized).observe(contentEl);
  } else {
    window.addEventListener("resize", redrawIfResized);
  }

  // -------------------- TABS --------------------

  // Switches between the Log, Brews, Insights and Saved views from the address hash
  // (#gear still opens Saved, as it was called before). The Saved page listens
  // for "viewchange" to draw itself when it is shown.
  const VIEWS = { "#brews": "brews", "#insights": "insights", "#saved": "saved", "#gear": "saved" };

  const applyView = ({ moveFocus = false } = {}) => {
    const name = VIEWS[location.hash] ?? "log";
    logView.hidden = name !== "log";
    brewsView.hidden = name !== "brews";
    view.hidden = name !== "insights";
    savedView.hidden = name !== "saved";

    tabs.forEach((tab) => {
      if (tab.dataset.view === name) tab.setAttribute("aria-current", "page");
      else tab.removeAttribute("aria-current");
    });

    if (name === "insights") render();
    document.dispatchEvent(new CustomEvent("viewchange", { detail: { name } }));
    if (moveFocus) {
      window.scrollTo(0, 0);
      const heading = { log: logView, brews: brewsView, insights: view, saved: savedView }[name].querySelector("h2");
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
  };

  window.addEventListener("hashchange", () => applyView({ moveFocus: true }));
  applyView();

  return {
    calc: {
      prepare,
      listBeans,
      selectShots,
      selectRated,
      glance,
      rollingAverage,
      ratioByBean,
      bestSettings,
      median,
    },
  };
})();
