// Gear profiles: how a grinder's scale works, which maintenance reminders a
// machine or grinder has, and the sums that say what is due. A set of plain
// functions over plain data; it knows nothing about the page.
//
// The data (what gets saved and backed up):
//
//   { grinders: [profile], machines: [profile] }
//   profile: { name, scale, tasks }            scale is for grinders only
//   scale:   { min, max, step, unit }          unit: numbers | clicks | turns
//   task:    { id, label, every, unit, doneAt, snoozedAt }
//                                              unit: shots | days | weeks | months
//
// A profile is also how a machine or grinder is saved: the list of profiles is
// the list of names offered in the dropdowns, whether or not it has a scale or
// reminders. Brews point at a profile by name (ignoring case and extra spaces),
// so renaming one means rewriting its brews too: see renameInBrews. Every
// function returns new data rather than changing what it is given, and the same
// object back when nothing changed.

const gear = (() => {
  const KINDS = ["grinders", "machines"];
  const SCALE_UNITS = ["numbers", "clicks", "turns"];
  const TASK_UNITS = ["shots", "days", "weeks", "months"];
  const SCALE_LIMIT = 100; // the same limit the grind size field has always had
  const MAX_NAME = 60;
  const MAX_LABEL = 40;
  const MAX_PROFILES = 200; // also the saved list of names, so room for a lot
  const MAX_TASKS = 10;
  const MAX_EVERY = 999;
  const DAY_MS = 24 * 60 * 60 * 1000;

  const keyOf = (name) => String(name ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  const cleanName = (name) => String(name ?? "").trim().replace(/\s+/g, " ").slice(0, MAX_NAME);
  const brewField = (kind) => (kind === "grinders" ? "grinder" : "machine");

  // 0.1 + 0.2 should read as 0.3
  const shown = (value) => String(Number(Number(value).toFixed(4)));

  const empty = () => ({ grinders: [], machines: [] });

  // Starting points for "Add reminder", used in this order
  const PRESETS = {
    machines: [
      { label: "Backflush", every: 50, unit: "shots" },
      { label: "Descale", every: 3, unit: "months" },
    ],
    grinders: [{ label: "Clean burrs", every: 100, unit: "shots" }],
  };

  // -------------------- CHECKING DATA FROM STORAGE OR A BACKUP --------------------

  const cleanScale = (raw) => {
    if (!raw || typeof raw !== "object") return null;
    const min = Number(raw.min);
    const max = Number(raw.max);
    const step = Number(raw.step);
    if (![min, max, step].every(Number.isFinite)) return null;
    if (min < 0 || max > SCALE_LIMIT || min >= max || step <= 0 || step > max - min) return null;
    return { min, max, step, unit: SCALE_UNITS.includes(raw.unit) ? raw.unit : "numbers" };
  };

  const newTaskId = () => `t-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

  const cleanTask = (raw, now) => {
    if (!raw || typeof raw !== "object") return null;
    const label = String(raw.label ?? "").trim().slice(0, MAX_LABEL);
    const every = Number(raw.every);
    if (!label || !Number.isInteger(every) || every < 1 || every > MAX_EVERY) return null;
    if (!TASK_UNITS.includes(raw.unit)) return null;
    return {
      id: typeof raw.id === "string" && raw.id ? raw.id.slice(0, 40) : newTaskId(),
      label,
      every,
      unit: raw.unit,
      // Counting from now is the safe reading of a missing date
      doneAt: Number.isFinite(raw.doneAt) ? raw.doneAt : now,
      snoozedAt: Number.isFinite(raw.snoozedAt) ? raw.snoozedAt : null,
    };
  };

  const cleanProfiles = (raw, kind, now) => {
    const seen = new Set();
    const profiles = [];
    for (const item of Array.isArray(raw) ? raw : []) {
      if (!item || typeof item !== "object" || typeof item.name !== "string") continue;
      const name = cleanName(item.name);
      const key = keyOf(name);
      if (!name || seen.has(key) || profiles.length >= MAX_PROFILES) continue;
      seen.add(key);

      const ids = new Set();
      const tasks = [];
      for (const rawTask of Array.isArray(item.tasks) ? item.tasks : []) {
        const task = cleanTask(rawTask, now);
        if (!task || ids.has(task.id) || tasks.length >= MAX_TASKS) continue;
        ids.add(task.id);
        tasks.push(task);
      }
      profiles.push({
        name,
        scale: kind === "grinders" ? cleanScale(item.scale) : null,
        tasks,
      });
    }
    return profiles;
  };

  // Keep only well-formed profiles, whatever was in storage or a backup file
  const normalize = (raw, now = Date.now()) => ({
    grinders: cleanProfiles(raw?.grinders, "grinders", now),
    machines: cleanProfiles(raw?.machines, "machines", now),
  });

  // -------------------- LOOKING THINGS UP --------------------

  const find = (store, kind, name) => {
    const key = keyOf(name);
    return key ? store[kind].find((profile) => keyOf(profile.name) === key) ?? null : null;
  };

  const scaleFor = (store, grinderName) => find(store, "grinders", grinderName)?.scale ?? null;

  // -------------------- GRIND SCALE --------------------

  const wholeNumbers = (scale) => scale.step === 1 && Number.isInteger(scale.min);

  // "0–50 clicks, whole numbers"
  const describeScale = (scale) => {
    const unit = scale.unit === "numbers" ? "" : ` ${scale.unit}`;
    const steps = wholeNumbers(scale) ? "whole numbers" : `steps of ${shown(scale.step)}`;
    return `${shown(scale.min)}–${shown(scale.max)}${unit}, ${steps}`;
  };

  const rangeMessage = (scale, name) =>
    `${String(name ?? "").trim() || "This grinder"} goes from ${shown(scale.min)} to ${shown(scale.max)}.`;

  // A message when the grind size doesn't fit the grinder's scale, else null
  const checkScale = (scale, value, name) => {
    const who = String(name ?? "").trim() || "This grinder";
    if (value < scale.min || value > scale.max) return rangeMessage(scale, name);
    const steps = (value - scale.min) / scale.step;
    if (Math.abs(steps - Math.round(steps)) > 1e-6) {
      return wholeNumbers(scale)
        ? `${who} uses whole numbers.`
        : `${who} moves in steps of ${shown(scale.step)}.`;
    }
    return null;
  };

  // -------------------- REMINDERS --------------------

  // Calendar arithmetic, so a month from the 31st lands on a real date
  const addTime = (ms, count, unit) => {
    const date = new Date(ms);
    if (unit === "months") {
      const day = date.getDate();
      date.setDate(1);
      date.setMonth(date.getMonth() + count);
      const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
      date.setDate(Math.min(day, lastDay));
    } else {
      date.setDate(date.getDate() + count * (unit === "weeks" ? 7 : 1));
    }
    return date.getTime();
  };

  const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;

  // Where a reminder stands: { due, text, progress (0 to 1) }
  const taskState = (task, brews, kind, name, now) => {
    if (task.unit === "shots") {
      const key = keyOf(name);
      const field = brewField(kind);
      const count = brews.filter((brew) => keyOf(brew[field]) === key && brew.id > task.doneAt).length;
      return {
        due: count >= task.every,
        text: `${count} of ${plural(task.every, "shot")}`,
        progress: Math.min(1, count / task.every),
      };
    }

    const dueAt = addTime(task.doneAt, task.every, task.unit);
    const daysLeft = Math.ceil((dueAt - now) / DAY_MS) || 0; // no negative zero
    let text;
    if (daysLeft > 1) text = `Due in ${daysLeft} days`;
    else if (daysLeft === 1) text = "Due tomorrow";
    else if (daysLeft === 0) text = "Due today";
    else text = `Overdue by ${plural(-daysLeft, "day")}`;
    return {
      due: now >= dueAt,
      text,
      progress: Math.max(0, Math.min(1, (now - task.doneAt) / (dueAt - task.doneAt))),
    };
  };

  // "every 50 shots", "every 3 months"
  const describeTask = (task) =>
    `every ${task.every === 1 ? task.unit.replace(/s$/, "") : `${task.every} ${task.unit}`}`;

  // Every reminder that is due, with the profile it belongs to
  const dueTasks = (store, brews, now) => {
    const rows = [];
    for (const kind of ["machines", "grinders"]) {
      for (const profile of store[kind]) {
        for (const task of profile.tasks) {
          if (taskState(task, brews, kind, profile.name, now).due) {
            rows.push({ kind, name: profile.name, task });
          }
        }
      }
    }
    return rows;
  };

  // "Later" hides a reminder until the next brew is logged
  const isSnoozed = (task, brews) =>
    task.snoozedAt !== null && brews.every((brew) => brew.id <= task.snoozedAt);

  const updateTasks = (store, change) => {
    const next = {};
    for (const kind of KINDS) {
      next[kind] = store[kind].map((profile) => ({
        ...profile,
        tasks: profile.tasks.map((task) => change(task, kind, profile)),
      }));
    }
    return next;
  };

  const markDone = (store, kind, name, taskId, now) =>
    updateTasks(store, (task, taskKind, profile) =>
      taskKind === kind && keyOf(profile.name) === keyOf(name) && task.id === taskId
        ? { ...task, doneAt: now, snoozedAt: null }
        : task
    );

  const snoozeDue = (store, brews, now) =>
    updateTasks(store, (task, kind, profile) =>
      taskState(task, brews, kind, profile.name, now).due ? { ...task, snoozedAt: now } : task
    );

  // The reminder to add next: the first preset not already there, else a blank one
  const nextTask = (kind, existing, now) => {
    const labels = new Set(existing.map((task) => keyOf(task.label)));
    const preset = PRESETS[kind].find((item) => !labels.has(keyOf(item.label)));
    return {
      id: newTaskId(),
      ...(preset ?? { label: "Reminder", every: 30, unit: "days" }),
      doneAt: now,
      snoozedAt: null,
    };
  };

  // -------------------- CHANGING THE LIST --------------------

  // Replace the profile with this name, or add it. { store } or { error }.
  const saveProfile = (store, kind, profile) => {
    const key = keyOf(profile.name);
    const exists = store[kind].some((item) => keyOf(item.name) === key);
    if (!exists && store[kind].length >= MAX_PROFILES) {
      return { error: `You can keep up to ${MAX_PROFILES} ${kind}.` };
    }
    const list = exists
      ? store[kind].map((item) => (keyOf(item.name) === key ? profile : item))
      : [...store[kind], profile];
    return { store: { ...store, [kind]: list } };
  };

  const removeProfile = (store, kind, name) => ({
    ...store,
    [kind]: store[kind].filter((profile) => keyOf(profile.name) !== keyOf(name)),
  });

  // Bring in profiles from a backup, adding the ones you don't have and never
  // overwriting the ones you do
  const merge = (store, incoming) => {
    let added = 0;
    const next = { ...store };
    for (const kind of KINDS) {
      const have = new Set(store[kind].map((profile) => keyOf(profile.name)));
      const fresh = [];
      for (const profile of incoming[kind]) {
        if (have.has(keyOf(profile.name)) || store[kind].length + fresh.length >= MAX_PROFILES) continue;
        fresh.push(profile);
      }
      next[kind] = [...store[kind], ...fresh];
      added += fresh.length;
    }
    return { store: next, added };
  };

  // Save a machine or grinder by name if it isn't saved yet
  const ensure = (store, kind, name) => {
    const clean = cleanName(name);
    if (!clean || find(store, kind, clean) || store[kind].length >= MAX_PROFILES) return store;
    return { ...store, [kind]: [...store[kind], { name: clean, scale: null, tasks: [] }] };
  };

  // Save every machine and grinder the brews use, newest first
  const fromBrews = (store, brews) => {
    let next = store;
    [...brews]
      .sort((a, b) => b.id - a.id)
      .forEach((brew) => {
        next = ensure(ensure(next, "machines", brew.machine), "grinders", brew.grinder);
      });
    return next;
  };

  // { store, merged }. Renaming to a name you already have merges the two: the
  // existing one keeps its own scale and reminders and the other is dropped.
  const rename = (store, kind, from, to) => {
    const source = find(store, kind, from);
    const name = cleanName(to);
    if (!source || !name) return { store, merged: false };

    const target = keyOf(name) !== keyOf(source.name) ? find(store, kind, name) : null;
    if (target) {
      return { store: { ...store, [kind]: store[kind].filter((item) => item !== source) }, merged: true };
    }
    return {
      store: { ...store, [kind]: store[kind].map((item) => (item === source ? { ...item, name } : item)) },
      merged: false,
    };
  };

  // -------------------- BREWS THAT USE IT --------------------

  const countBrews = (brews, kind, name) =>
    brews.filter((brew) => keyOf(brew[brewField(kind)]) === keyOf(name)).length;

  // { brews, count }: the brews with the name changed, and how many changed
  const renameInBrews = (brews, kind, from, to) => {
    const field = brewField(kind);
    let count = 0;
    const next = brews.map((brew) => {
      if (keyOf(brew[field]) !== keyOf(from)) return brew;
      count++;
      return { ...brew, [field]: cleanName(to) };
    });
    return { brews: count > 0 ? next : brews, count };
  };

  // -------------------- CHECKING WHAT YOU TYPED --------------------

  const toNumber = (text) => {
    const str = String(text ?? "").trim();
    return str === "" ? null : Number(str);
  };

  // The scale boxes, as typed: all blank means "no scale", otherwise all three
  // must make sense. Returns { scale, errors } with errors as { field, message }.
  const parseScale = ({ min, max, step, unit }) => {
    const values = { min: toNumber(min), max: toNumber(max), step: toNumber(step) };
    if (Object.values(values).every((value) => value === null)) return { scale: null, errors: [] };

    const errors = [];
    const add = (field, message) => errors.push({ field, message });
    for (const [field, label] of [["min", "lowest"], ["max", "highest"], ["step", "step size"]]) {
      if (values[field] === null) add(field, `Enter the ${label} setting, or clear all three.`);
      else if (!Number.isFinite(values[field])) add(field, "Enter a number.");
    }
    if (errors.length > 0) return { scale: null, errors };

    if (values.min < 0 || values.min > SCALE_LIMIT) add("min", `Use a number from 0 to ${SCALE_LIMIT}.`);
    if (values.max < 0 || values.max > SCALE_LIMIT) add("max", `Use a number from 0 to ${SCALE_LIMIT}.`);
    if (errors.length === 0 && values.min >= values.max) add("max", "The highest setting must be above the lowest.");
    if (values.step <= 0) add("step", "The step must be above 0.");
    else if (errors.length === 0 && values.step > values.max - values.min) {
      add("step", "The step can't be bigger than the whole range.");
    }
    if (errors.length > 0) return { scale: null, errors };

    return { scale: cleanScale({ ...values, unit }), errors: [] };
  };

  // The reminder rows, as typed. Returns { tasks, errors }, with each error's
  // field set to `${index}-label` or `${index}-every`.
  const parseTasks = (rows, now) => {
    const errors = [];
    const tasks = [];
    const labels = new Set();
    rows.forEach((row, index) => {
      const label = String(row.label ?? "").trim();
      const every = toNumber(row.every);
      let ok = true;
      if (!label) {
        errors.push({ field: `${index}-label`, message: "Give this reminder a name." });
        ok = false;
      } else if (label.length > MAX_LABEL) {
        errors.push({ field: `${index}-label`, message: `Use ${MAX_LABEL} characters or fewer.` });
        ok = false;
      } else if (labels.has(keyOf(label))) {
        errors.push({ field: `${index}-label`, message: "You already have a reminder with this name." });
        ok = false;
      }
      if (!Number.isInteger(every) || every < 1 || every > MAX_EVERY) {
        errors.push({ field: `${index}-every`, message: `Use a whole number from 1 to ${MAX_EVERY}.` });
        ok = false;
      }
      if (!TASK_UNITS.includes(row.unit)) ok = false;
      labels.add(keyOf(label));
      if (ok) {
        tasks.push({
          id: row.id || newTaskId(),
          label,
          every,
          unit: row.unit,
          doneAt: Number.isFinite(row.doneAt) ? row.doneAt : now,
          snoozedAt: Number.isFinite(row.snoozedAt) ? row.snoozedAt : null,
        });
      }
    });
    return { tasks, errors };
  };

  return {
    KINDS,
    SCALE_UNITS,
    TASK_UNITS,
    MAX_NAME,
    MAX_LABEL,
    MAX_TASKS,
    keyOf,
    cleanName,
    empty,
    normalize,
    find,
    scaleFor,
    describeScale,
    rangeMessage,
    checkScale,
    taskState,
    describeTask,
    dueTasks,
    isSnoozed,
    markDone,
    snoozeDue,
    nextTask,
    ensure,
    fromBrews,
    rename,
    countBrews,
    renameInBrews,
    saveProfile,
    removeProfile,
    merge,
    parseScale,
    parseTasks,
  };
})();
