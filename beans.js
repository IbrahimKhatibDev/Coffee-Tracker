// Your saved roasteries and the beans under each. A set of plain functions over
// plain data; it knows nothing about the page. Machines and grinders have the
// same kind of saved list in gear.js. It also works out the average and best
// rating of the brews behind a roastery or bean.
//
// The data (what gets saved and backed up):
//
//   { seeded, roasteries: [{ name, beans: [name] }] }
//
// `seeded` says the list has been filled once from your existing brews, so a
// name you delete is never put back by that. Brews point at a saved item by
// name (ignoring case and extra spaces), so renaming means rewriting the brews
// too: the *InBrews functions do that. Every function returns new data rather
// than changing what it is given, and the same object back when nothing changed.

const beans = (() => {
  const MAX_NAME = 60;
  const MAX_ROASTERIES = 200;
  const MAX_BEANS = 200;
  const MAX_RATING = 5;

  const keyOf = (name) => String(name ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  const cleanName = (name) => String(name ?? "").trim().replace(/\s+/g, " ").slice(0, MAX_NAME);

  const empty = () => ({ seeded: false, roasteries: [] });

  // Keep only well-formed entries, whatever was in storage or a backup file
  const normalize = (raw) => {
    const roasteries = [];
    const byKey = new Map();
    for (const item of Array.isArray(raw?.roasteries) ? raw.roasteries : []) {
      if (!item || typeof item !== "object" || typeof item.name !== "string") continue;
      const name = cleanName(item.name);
      if (!name) continue;
      let entry = byKey.get(keyOf(name));
      if (!entry) {
        if (roasteries.length >= MAX_ROASTERIES) continue;
        entry = { name, beans: [] };
        byKey.set(keyOf(name), entry);
        roasteries.push(entry);
      }
      for (const bean of Array.isArray(item.beans) ? item.beans : []) {
        if (typeof bean !== "string") continue;
        const beanName = cleanName(bean);
        if (
          beanName &&
          entry.beans.length < MAX_BEANS &&
          !entry.beans.some((existing) => keyOf(existing) === keyOf(beanName))
        ) {
          entry.beans.push(beanName);
        }
      }
    }
    return { seeded: raw?.seeded === true, roasteries };
  };

  // -------------------- LOOKING THINGS UP --------------------

  const findRoastery = (store, name) => {
    const key = keyOf(name);
    return key ? store.roasteries.find((roastery) => keyOf(roastery.name) === key) ?? null : null;
  };

  const hasBean = (store, roasteryName, beanName) =>
    findRoastery(store, roasteryName)?.beans.some((bean) => keyOf(bean) === keyOf(beanName)) ?? false;

  const roasteryNames = (store) => store.roasteries.map((roastery) => roastery.name);

  // The beans of the roastery typed so far when it is one you have saved and has
  // beans, otherwise every saved bean
  const beanNames = (store, roasteryText) => {
    const roastery = findRoastery(store, roasteryText);
    if (roastery && roastery.beans.length > 0) return [...roastery.beans];
    const seen = new Set();
    const all = [];
    for (const { beans: list } of store.roasteries) {
      for (const bean of list) {
        if (!seen.has(keyOf(bean))) {
          seen.add(keyOf(bean));
          all.push(bean);
        }
      }
    }
    return all;
  };

  // -------------------- ADDING --------------------

  // Save a roastery, and a bean under it. The same store back if both were
  // already there (or there was no roastery to save them under).
  const ensure = (store, roasteryName, beanName = "") => {
    const roastery = cleanName(roasteryName);
    if (!roastery) return store;

    let next = store;
    let entry = findRoastery(store, roastery);
    if (!entry) {
      if (store.roasteries.length >= MAX_ROASTERIES) return store;
      next = { ...store, roasteries: [...store.roasteries, { name: roastery, beans: [] }] };
      entry = next.roasteries[next.roasteries.length - 1];
    }

    const bean = cleanName(beanName);
    if (bean && entry.beans.length < MAX_BEANS && !entry.beans.some((b) => keyOf(b) === keyOf(bean))) {
      next = {
        ...next,
        roasteries: next.roasteries.map((r) => (r === entry ? { ...r, beans: [...r.beans, bean] } : r)),
      };
    }
    return next;
  };

  // The saved list for a set of brews, newest first
  const fromBrews = (brews) => {
    let store = { ...empty(), seeded: true };
    [...brews]
      .sort((a, b) => b.id - a.id)
      .forEach((brew) => {
        store = ensure(store, brew.roastery, brew.bean);
      });
    return store;
  };

  // -------------------- RENAMING --------------------

  // { store, merged }. Renaming to a name you already have merges the two: the
  // beans of both end up under the existing one.
  const renameRoastery = (store, from, to) => {
    const source = findRoastery(store, from);
    const name = cleanName(to);
    if (!source || !name) return { store, merged: false };

    const target = keyOf(name) !== keyOf(source.name) ? findRoastery(store, name) : null;
    if (!target) {
      return {
        store: { ...store, roasteries: store.roasteries.map((r) => (r === source ? { ...r, name } : r)) },
        merged: false,
      };
    }
    const combined = [...target.beans];
    for (const bean of source.beans) {
      if (!combined.some((existing) => keyOf(existing) === keyOf(bean))) combined.push(bean);
    }
    return {
      store: {
        ...store,
        roasteries: store.roasteries
          .filter((r) => r !== source)
          .map((r) => (r === target ? { ...r, beans: combined.slice(0, MAX_BEANS) } : r)),
      },
      merged: true,
    };
  };

  const renameBean = (store, roasteryName, from, to) => {
    const roastery = findRoastery(store, roasteryName);
    const name = cleanName(to);
    if (!roastery || !name || !roastery.beans.some((b) => keyOf(b) === keyOf(from))) {
      return { store, merged: false };
    }
    const merged = keyOf(name) !== keyOf(from) && roastery.beans.some((b) => keyOf(b) === keyOf(name));
    const list = merged
      ? roastery.beans.filter((b) => keyOf(b) !== keyOf(from))
      : roastery.beans.map((b) => (keyOf(b) === keyOf(from) ? name : b));
    return {
      store: { ...store, roasteries: store.roasteries.map((r) => (r === roastery ? { ...r, beans: list } : r)) },
      merged,
    };
  };

  // -------------------- DELETING --------------------

  const removeRoastery = (store, name) => ({
    ...store,
    roasteries: store.roasteries.filter((r) => keyOf(r.name) !== keyOf(name)),
  });

  const removeBean = (store, roasteryName, beanName) => {
    const roastery = findRoastery(store, roasteryName);
    if (!roastery) return store;
    return {
      ...store,
      roasteries: store.roasteries.map((r) =>
        r === roastery ? { ...r, beans: r.beans.filter((b) => keyOf(b) !== keyOf(beanName)) } : r
      ),
    };
  };

  // -------------------- BACKUPS --------------------

  // Bring in the lists from a backup, adding what you don't have and never
  // changing what you do. `added` counts new roasteries and beans.
  const merge = (store, incoming) => {
    let next = store;
    let added = 0;
    for (const roastery of incoming.roasteries) {
      let before = next;
      next = ensure(next, roastery.name);
      if (next !== before) added++;
      for (const bean of roastery.beans) {
        before = next;
        next = ensure(next, roastery.name, bean);
        if (next !== before) added++;
      }
    }
    return { store: next, added };
  };

  // -------------------- BREWS THAT USE THEM --------------------

  const countRoastery = (brews, name) =>
    brews.filter((brew) => keyOf(brew.roastery) === keyOf(name)).length;

  const countBean = (brews, roasteryName, beanName) =>
    brews.filter(
      (brew) => keyOf(brew.roastery) === keyOf(roasteryName) && keyOf(brew.bean) === keyOf(beanName)
    ).length;

  const rewrite = (brews, matches, change) => {
    let count = 0;
    const next = brews.map((brew) => {
      if (!matches(brew)) return brew;
      count++;
      return { ...brew, ...change };
    });
    return { brews: count > 0 ? next : brews, count };
  };

  // { brews, count }: the brews with the roastery renamed, and how many changed
  const renameRoasteryInBrews = (brews, from, to) =>
    rewrite(brews, (brew) => keyOf(brew.roastery) === keyOf(from), { roastery: cleanName(to) });

  const renameBeanInBrews = (brews, roasteryName, from, to) =>
    rewrite(
      brews,
      (brew) => keyOf(brew.roastery) === keyOf(roasteryName) && keyOf(brew.bean) === keyOf(from),
      { bean: cleanName(to) }
    );

  // -------------------- RATINGS --------------------

  const isRating = (value) => Number.isInteger(value) && value >= 1 && value <= MAX_RATING;

  // { rated, average, best } for some brews. Only brews that have a rating count;
  // average and best are null when none do.
  const ratingStats = (brews) => {
    const ratings = brews.map((brew) => brew.rating).filter(isRating);
    if (ratings.length === 0) return { rated: 0, average: null, best: null };
    return {
      rated: ratings.length,
      average: ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length,
      best: Math.max(...ratings),
    };
  };

  // Across every brew with the roastery, whichever bean it was
  const roasteryRatings = (brews, name) =>
    ratingStats(brews.filter((brew) => keyOf(brew.roastery) === keyOf(name)));

  const beanRatings = (brews, roasteryName, beanName) =>
    ratingStats(
      brews.filter(
        (brew) => keyOf(brew.roastery) === keyOf(roasteryName) && keyOf(brew.bean) === keyOf(beanName)
      )
    );

  return {
    MAX_NAME,
    keyOf,
    cleanName,
    empty,
    normalize,
    findRoastery,
    hasBean,
    roasteryNames,
    beanNames,
    ensure,
    fromBrews,
    renameRoastery,
    renameBean,
    removeRoastery,
    removeBean,
    merge,
    countRoastery,
    countBean,
    renameRoasteryInBrews,
    renameBeanInBrews,
    ratingStats,
    roasteryRatings,
    beanRatings,
  };
})();
