// Dark Mode
const darkToggle = document.getElementById("darkModeToggle");
const root = document.documentElement;

// Form elements
const form = document.querySelector(".coffee-tracker");
const extractionTimeDisplay = document.getElementById("extractionTime");
const tastingSuggestions = document.getElementById("tastingSuggestions");
const tagList = document.getElementById("tagList");
const tastingNotesInput = document.getElementById("tastingNotesInput");
const grindSize = document.getElementById("grindSize");
const observations = document.getElementById("observations");
const doseIn = document.getElementById("doseIn");
const doseOut = document.getElementById("doseOut");
const ratioPreview = document.getElementById("ratioPreview");
const statusArea = document.getElementById("errorContainer");
const brewLogContainer = document.getElementById("brewLogContainer");

const roastery = document.getElementById("roastery");
const bean = document.getElementById("bean");
const roastLevel = document.getElementById("roastLevel");
const machine = document.getElementById("machine");
const grinder = document.getElementById("grinder");

// Timer buttons
const startStopTimer = document.getElementById("startStop");
const clearTimer = document.getElementById("clear");

// Filter elements
const filterRoast = document.getElementById("filterBrewsByRoast");
const filterTime = document.getElementById("filterBrewsByTime");
const activeFiltersRow = document.getElementById("activeFilters");
const filterResult = document.getElementById("filterResult");
const filterAnnounce = document.getElementById("filterAnnounce");
const roastChip = document.getElementById("roastChip");
const roastChipText = document.getElementById("roastChipText");
const roastChipRemove = document.getElementById("roastChipRemove");
const clearFiltersButton = document.getElementById("clearFiltersButton");

// Export / import elements
const exportButton = document.getElementById("exportButton");
const importButton = document.getElementById("importButton");
const importFile = document.getElementById("importFile");
const libraryStatus = document.getElementById("libraryStatus");

// Bulk selection elements
const selectButton = document.getElementById("selectButton");
const bulkBar = document.getElementById("bulkBar");
const selectAll = document.getElementById("selectAll");
const selectedCount = document.getElementById("selectedCount");
const bulkDeleteButton = document.getElementById("bulkDeleteButton");
const bulkDoneButton = document.getElementById("bulkDoneButton");
const bulkCompareButton = document.getElementById("bulkCompareButton");
const bulkCsvButton = document.getElementById("bulkCsvButton");

// CSV export and the comparison dialog
const csvButton = document.getElementById("csvButton");
const compareDialog = document.getElementById("compareDialog");
const compareBody = document.getElementById("compareBody");
const compareClose = document.getElementById("compareClose");

// Form inputs keyed by the field names used in validation
const formFields = {
  roastery,
  bean,
  roastLevel,
  machine,
  grinder,
  grindSize,
  doseIn,
  extractionTime: extractionTimeDisplay,
  doseOut,
  tasteNotes: tastingNotesInput,
  observations,
};

// Validation limits
const ROAST_LEVELS = ["Light", "Medium", "Dark"];
const MAX_TEXT = 60;
const MAX_OBSERVATIONS = 500;
const MAX_TAG_LENGTH = 30;
const MAX_TAGS = 12;
const MIN_TIME_MS = 1000;
const MAX_TIME_MS = 3 * 60 * 1000;
const MIN_RATIO = 0.5;
const MAX_RATIO = 6;
const TAG_PATTERN = /^[\p{L}][\p{L}' -]*$/u;
const TIME_FORMAT_MESSAGE = "Use the format MM:SS.hh (e.g. 00:28.50).";

// Show what's filtering the list, as chips you can remove, and how many brews it leaves
let announceFilterResult = false;
let lastFilterAnnouncement = "";

const updateFilterStatus = (shown) => {
  const { roastLevel, tags } = activeFilters;
  const total = brewLog.length;
  const count = `${total} brew${total === 1 ? "" : "s"}`;
  const isFiltered = Boolean(searchQuery) || Boolean(roastLevel) || tags.length > 0;

  activeFiltersRow.hidden = !isFiltered;
  filterResult.textContent = `${shown} of ${count}`;
  roastChip.hidden = !roastLevel;
  roastChipText.textContent = `${roastLevel} roast`;
  roastChipRemove.setAttribute("aria-label", `Remove ${roastLevel} roast filter`);

  // Filters apply as they change, so say what they left (only when that changes)
  if (!announceFilterResult) return;
  announceFilterResult = false;
  const message = isFiltered ? `Showing ${shown} of ${count}` : `Showing all ${count}`;
  if (message === lastFilterAnnouncement) return;
  lastFilterAnnouncement = message;
  filterAnnounce.textContent = message;
};

// globals
let brewLog = [];
// Saved machines and grinders, with grind scales and reminders (see gear.js)
let gearStore = gear.empty();
// Saved roasteries and their beans (see beans.js)
let beansStore = beans.empty();
let editingCard = null;
// The day the brew list was last drawn, so "Today" can move on at midnight
let renderedDay = "";
let selectMode = false;
const selectedIds = new Set();
let activeFilters = { roastLevel: "", sort: "", tags: [] };
let searchQuery = "";
// Tasting notes carried over from the last saved brew
let carriedNotes = [];

// tasting notes
const commonEspressoTastingNotes = [
  "chocolate",
  "caramel",
  "hazelnut",
  "almond",
  "brown sugar",
  "vanilla",
  "citrus",
  "lemon",
  "berry",
  "cherry",
  "stone fruit",
  "floral",
  "honey",
  "toffee",
  "spice",
];

// Timer state tracking object
const timerState = {
  interval: null,
  isRunning: false,
};

// -------------------- STORAGE --------------------

// localStorage can throw (private mode, quota) or hold corrupt JSON
const readStorage = (key, fallback) => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
};

const writeStorage = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
};

const persistBrewLog = (container = statusArea) => {
  if (writeStorage("brewLog", brewLog)) {
    // Maintenance reminders count brews, so tell anything that shows them
    document.dispatchEvent(new Event("brewlogchange"));
    return true;
  }
  setStatus(
    container,
    "error",
    "Couldn't save to this browser's storage. It may be full or disabled."
  );
  return false;
};

// Save some of brews, gear profiles and saved beans together: all of them or,
// if one can't be written, none. Pass only what changed. The caller shows an
// error if this returns false.
const commitSaved = ({ brews: nextBrews, gear: nextGear, beans: nextBeans }) => {
  const writes = [];
  if (nextBrews) writes.push(["brewLog", nextBrews, brewLog]);
  if (nextGear) writes.push(["gear", nextGear, gearStore]);
  if (nextBeans) writes.push(["beans", nextBeans, beansStore]);

  const written = [];
  for (const write of writes) {
    if (!writeStorage(write[0], write[1])) {
      written.forEach(([key, , previous]) => writeStorage(key, previous));
      return false;
    }
    written.push(write);
  }

  if (nextBrews) brewLog = nextBrews;
  if (nextGear) gearStore = nextGear;
  if (nextBeans) beansStore = nextBeans;
  // Maintenance reminders count brews, and the dropdowns offer the saved names
  if (nextBrews) document.dispatchEvent(new Event("brewlogchange"));
  if (nextGear) document.dispatchEvent(new Event("gearchange"));
  if (nextBeans) document.dispatchEvent(new Event("beanschange"));
  return true;
};

const persistGear = (next) => commitSaved({ gear: next });
const persistBeans = (next) => commitSaved({ beans: next });

// Save the names a brew uses, so they are offered next time. `previous` is the
// brew as it was before an edit: only the fields that changed are saved, so a
// name you deleted isn't put back by editing an old brew that still uses it.
const rememberNames = (brew, previous = null) => {
  const changed = (field) => !previous || textKey(previous[field]) !== textKey(brew[field]);
  let nextBeans = beansStore;
  if (changed("roastery") || changed("bean")) {
    nextBeans = beans.ensure(nextBeans, brew.roastery, brew.bean);
  }
  let nextGear = gearStore;
  if (changed("machine")) nextGear = gear.ensure(nextGear, "machines", brew.machine);
  if (changed("grinder")) nextGear = gear.ensure(nextGear, "grinders", brew.grinder);

  const update = {};
  if (nextBeans !== beansStore) update.beans = nextBeans;
  if (nextGear !== gearStore) update.gear = nextGear;
  // A name that can't be saved just isn't offered; the brew itself is already in
  if (update.beans || update.gear) commitSaved(update);
};

// Keep the "fill in from your last brew" values in step with a rename. For a
// bean, pass its roastery so only that roastery's bean is changed.
const renameInLastUsed = (field, from, to, { roastery } = {}) => {
  const saved = readStorage("lastUsed", null);
  if (!saved || typeof saved !== "object" || textKey(saved[field]) !== textKey(from)) return;
  if (roastery !== undefined && textKey(saved.roastery) !== textKey(roastery)) return;
  writeStorage("lastUsed", { ...saved, [field]: to });
};

// -------------------- THEME --------------------

// The theme class is applied in <head> before paint; keep the toggle in sync
const syncThemeToggle = () => {
  const isDark = root.classList.contains("dark-mode");
  darkToggle.textContent = isDark ? "☀️" : "🌙";
  darkToggle.setAttribute(
    "aria-label",
    isDark ? "Switch to light mode" : "Switch to dark mode"
  );
  // Keep the browser / installed-app status bar matched to the navbar colour
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", isDark ? "#0e0906" : "#2f1d14");
};

syncThemeToggle();

darkToggle.addEventListener("click", () => {
  root.classList.toggle("dark-mode");
  try {
    localStorage.setItem(
      "theme",
      root.classList.contains("dark-mode") ? "dark" : "light"
    );
  } catch {
    // Theme still applies for this visit
  }
  syncThemeToggle();
});

// -------------------- MESSAGES --------------------

function showConfirm(message, onConfirm) {
  const modal = document.getElementById("confirmModal");
  const messageEl = document.getElementById("confirmMessage");
  const yesBtn = document.getElementById("confirmYes");
  const noBtn = document.getElementById("confirmNo");

  messageEl.textContent = message;
  modal.classList.remove("hidden");

  // Clean up previous handlers
  const cloneYes = yesBtn.cloneNode(true);
  const cloneNo = noBtn.cloneNode(true);
  yesBtn.replaceWith(cloneYes);
  noBtn.replaceWith(cloneNo);
  cloneYes.focus();

  cloneYes.addEventListener("click", () => {
    modal.classList.add("hidden");
    onConfirm(true);
  });

  cloneNo.addEventListener("click", () => {
    modal.classList.add("hidden");
    onConfirm(false);
  });
}

// Show one status banner (error or success); success messages fade on their own
const statusTimers = new WeakMap();

const setStatus = (container, type, message) => {
  clearTimeout(statusTimers.get(container));
  container.replaceChildren();

  const p = document.createElement("p");
  p.className = `status status-${type}`;
  p.textContent = message;
  container.appendChild(p);

  if (type === "success") {
    statusTimers.set(
      container,
      setTimeout(() => container.replaceChildren(), 4000)
    );
  }
};

const clearStatus = (container) => {
  clearTimeout(statusTimers.get(container));
  container.replaceChildren();
};

// Inline error shown under a single field
const FIELD_GROUP = ".input-group, .edit-field, .filter-group";
let fieldErrorCount = 0;

const setFieldError = (input, message) => {
  const group = input.closest(FIELD_GROUP);
  let errorEl = group.querySelector(":scope > .field-error");
  if (!errorEl) {
    errorEl = document.createElement("p");
    errorEl.className = "field-error";
    errorEl.id = `field-error-${++fieldErrorCount}`;
    group.appendChild(errorEl);
  }
  errorEl.textContent = message;

  // Remember any existing description (e.g. the timer hint) so it survives
  input.dataset.describedby ??= input.getAttribute("aria-describedby") || "";
  input.setAttribute(
    "aria-describedby",
    `${input.dataset.describedby} ${errorEl.id}`.trim()
  );
  input.setAttribute("aria-invalid", "true");
  input.classList.add("input-error");
};

const clearFieldError = (input) => {
  if (input.getAttribute("aria-invalid") !== "true") return;

  input.closest(FIELD_GROUP)?.querySelector(":scope > .field-error")?.remove();
  input.classList.remove("input-error");
  input.removeAttribute("aria-invalid");

  const describedBy = input.dataset.describedby;
  if (describedBy) {
    input.setAttribute("aria-describedby", describedBy);
  } else {
    input.removeAttribute("aria-describedby");
  }
};

const clearAllFieldErrors = (scope) => {
  scope.querySelectorAll('[aria-invalid="true"]').forEach(clearFieldError);
};

// Mark each invalid field, summarise in the banner and focus the first one
const reportErrors = (errors, inputFor, container) => {
  errors.forEach(({ field, message }) =>
    setFieldError(inputFor(field), message)
  );
  setStatus(
    container,
    "error",
    errors.length === 1
      ? "Please fix the highlighted field."
      : `Please fix the ${errors.length} highlighted fields.`
  );
  inputFor(errors[0].field).focus();
};

// Clear a field's error as soon as it's edited, and the banner once all are fixed
const watchFieldErrors = (scope, container) => {
  const onEdit = (event) => {
    clearFieldError(event.target);
    if (
      container.querySelector(".status-error") &&
      !scope.querySelector('[aria-invalid="true"]')
    ) {
      clearStatus(container);
    }
  };
  scope.addEventListener("input", onEdit);
  scope.addEventListener("change", onEdit);
};

watchFieldErrors(form, statusArea);

// -------------------- TIMER --------------------

const setStartStopLabel = (isRunning) => {
  startStopTimer.textContent = isRunning ? "Stop" : "Start";
  startStopTimer.classList.toggle("stop-button", isRunning);
  startStopTimer.classList.toggle("start-button", !isRunning);
};

// Start (or resume) from whatever time is currently shown
const startTimer = () => {
  if (timerState.isRunning) return;

  const offset = parseTime(extractionTimeDisplay.value) ?? 0;
  const startedAt = Date.now();
  clearFieldError(extractionTimeDisplay);
  extractionTimeDisplay.readOnly = true;

  timerState.interval = setInterval(() => {
    extractionTimeDisplay.value = dateToStr(Date.now() - startedAt + offset);
  }, 10);
  timerState.isRunning = true;
  setStartStopLabel(true);
  safety.keepScreenAwake();
};

const stopTimer = () => {
  clearInterval(timerState.interval);
  extractionTimeDisplay.readOnly = false;
  timerState.isRunning = false;
  setStartStopLabel(false);
  safety.allowScreenSleep();
};

const resetTimer = () => {
  stopTimer();
  extractionTimeDisplay.value = "00:00.00";
  clearFieldError(extractionTimeDisplay);
};

// Tidy a typed time on blur, or flag it if it can't be read
extractionTimeDisplay.addEventListener("blur", () => {
  // Ignore blur while the timer is running, it owns the display
  if (timerState.isRunning) return;

  const totalMilliseconds = parseTime(extractionTimeDisplay.value);
  if (totalMilliseconds === null) {
    setFieldError(extractionTimeDisplay, TIME_FORMAT_MESSAGE);
  } else {
    extractionTimeDisplay.value = dateToStr(totalMilliseconds);
  }
});

// Parse "MM:SS.HH" (hundredths optional) into milliseconds, or null if invalid
const parseTime = (str) => {
  const match = /^(\d{1,2}):(\d{1,2})(?:\.(\d{1,2}))?$/.exec(str.trim());
  if (!match) return null;

  const [, minutes, seconds, hundredths = "0"] = match;
  if (Number(seconds) >= 60) return null;

  // "30.5" means 30.50 seconds, so pad hundredths on the right
  return (
    Number(minutes) * 60000 +
    Number(seconds) * 1000 +
    Number(hundredths.padEnd(2, "0")) * 10
  );
};

// Format time (ms) into MM:SS.HH
function dateToStr(totalMilliseconds) {
  const minutes = Math.floor(totalMilliseconds / 60000);
  const seconds = Math.floor((totalMilliseconds % 60000) / 1000);
  const hundredths = Math.floor((totalMilliseconds % 1000) / 10);

  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(
    2,
    "0"
  )}.${String(hundredths).padStart(2, "0")}`;
}

// -------------------- RATIO --------------------

// "1:2.0" for an 18g dose and 36g yield, or a dash until both are usable
const formatRatio = (dose, yieldGrams) => {
  const d = Number(dose);
  const y = Number(yieldGrams);
  if (!(d > 0 && y > 0)) return "—";
  return `1:${(y / d).toFixed(1)}`;
};

// -------------------- TIMES AND DATES --------------------

// Every shot time the app shows reads like "29.4 s". The form and the saved
// brew keep the "00:29.40" the timer writes.
const formatSeconds = (seconds) => `${seconds.toFixed(1)} s`;

// "29.4 s" from a saved "00:29.40", or null when there's no usable time
const formatShotTime = (value) => {
  const ms = parseTime(String(value ?? ""));
  return ms === null ? null : formatSeconds(ms / 1000);
};

// When a brew was made, short enough to stay on one line on a phone:
// "Today 12:05 PM", "Yesterday 9:30 AM", "Thu 7:15 AM" within the week,
// then "Dec 4", or "Dec 4, 2025" in an earlier year.
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const formatBrewDate = (ms, now = new Date()) => {
  const date = new Date(ms);
  const dayStart = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  // Rounded, so a day with a clock change still counts as one day
  const daysAgo = Math.round((dayStart(now) - dayStart(date)) / MS_PER_DAY);
  const time = date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  if (daysAgo === 0) return `Today ${time}`;
  if (daysAgo === 1) return `Yesterday ${time}`;
  if (daysAgo > 1 && daysAgo < 7) {
    return `${date.toLocaleDateString(undefined, { weekday: "short" })} ${time}`;
  }
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    ...(date.getFullYear() !== now.getFullYear() && { year: "numeric" }),
  });
};

// The full date and time, for a tooltip behind the short one
const formatFullDate = (ms) =>
  new Date(ms).toLocaleString(undefined, { dateStyle: "full", timeStyle: "short" });

const updateRatioPreview = () => {
  ratioPreview.textContent = formatRatio(doseIn.value, doseOut.value);
};

doseIn.addEventListener("input", updateRatioPreview);
doseOut.addEventListener("input", updateRatioPreview);

// -------------------- RATING --------------------

const MAX_RATING = 5;
const isRating = (value) =>
  Number.isInteger(value) && value >= 1 && value <= MAX_RATING;
let ratingInputCount = 0;

// Star picker built from radio buttons; picking the current star again clears it
const createRatingInput = (group, { labelledBy, onChange }) => {
  let value = null;
  const name = `rating-${++ratingInputCount}`;

  const stars = document.createElement("div");
  stars.className = "star-rating";
  stars.setAttribute("role", "radiogroup");
  stars.setAttribute("aria-labelledby", labelledBy);

  const clearButton = document.createElement("button");
  clearButton.type = "button";
  clearButton.className = "rating-clear";
  clearButton.textContent = "Clear";
  clearButton.setAttribute("aria-label", "Clear rating");

  const set = (rating, { report = true } = {}) => {
    value = isRating(rating) ? rating : null;
    radios.forEach((radio) => {
      radio.checked = Number(radio.value) === value;
    });
    clearButton.hidden = value === null;
    if (report) onChange?.();
  };

  const radios = [];
  for (let n = 1; n <= MAX_RATING; n++) {
    const radio = document.createElement("input");
    radio.type = "radio";
    radio.name = name;
    radio.id = `${name}-${n}`;
    radio.value = String(n);
    radio.className = "star-input";
    radio.addEventListener("click", () => set(n === value ? null : n));

    const star = document.createElement("label");
    star.htmlFor = radio.id;
    star.className = "star";
    const glyph = document.createElement("span");
    glyph.setAttribute("aria-hidden", "true");
    glyph.textContent = "★";
    const text = document.createElement("span");
    text.className = "visually-hidden";
    text.textContent = `${n} star${n === 1 ? "" : "s"}`;
    star.append(glyph, text);

    stars.append(radio, star);
    radios.push(radio);
  }

  clearButton.addEventListener("click", () => {
    set(null);
    radios[0].focus();
  });

  const field = document.createElement("div");
  field.className = "rating-field";
  field.append(stars, clearButton);
  group.appendChild(field);
  set(null, { report: false });

  return {
    input: radios[0],
    get: () => value,
    // Show a rating without reporting a change
    set: (rating) => set(rating, { report: false }),
  };
};

const createRatingStars = (rating) => {
  const stars = document.createElement("span");
  stars.className = "card-rating";
  stars.setAttribute("role", "img");
  stars.setAttribute("aria-label", `Rated ${rating} out of ${MAX_RATING}`);
  const filled = document.createElement("span");
  filled.textContent = "★".repeat(rating);
  const empty = document.createElement("span");
  empty.className = "card-rating-empty";
  empty.textContent = "★".repeat(MAX_RATING - rating);
  stars.append(filled, empty);
  return stars;
};

// -------------------- VALIDATION --------------------

// Lowercase and collapse spacing so "Dark  Chocolate" matches "dark chocolate"
const normalizeTag = (tag) => tag.trim().toLowerCase().replace(/\s+/g, " ");

// Returns an error message for a tasting note, or null if it's fine
const validateTag = (tag, existing) => {
  if (tag.length > MAX_TAG_LENGTH) {
    return `Keep notes to ${MAX_TAG_LENGTH} characters or fewer.`;
  }
  if (!TAG_PATTERN.test(tag)) {
    return "Notes can only use letters, spaces, hyphens and apostrophes.";
  }
  if (existing.includes(tag)) {
    return `“${tag}” is already added.`;
  }
  if (existing.length >= MAX_TAGS) {
    return `You can add up to ${MAX_TAGS} notes.`;
  }
  return null;
};

// A number input holding non-numeric text reports an empty value; keep it invalid
const readNumber = (input) => (input.validity.badInput ? "NaN" : input.value);

// Validate brew values, returning a list of { field, message }
// `options.scale` and `options.grinderName` hold the grinder's profile, when it has a scale
const validateBrew = (values, options = {}) => {
  const errors = [];
  const add = (field, message) => errors.push({ field, message });

  const checkText = (field, missingMessage) => {
    const str = String(values[field] ?? "").trim();
    if (str === "") {
      add(field, missingMessage);
    } else if (str.length > MAX_TEXT) {
      add(field, `Use ${MAX_TEXT} characters or fewer.`);
    }
  };

  // Returns the parsed number, or null if it was missing or out of range
  const checkNumber = (field, min, max, missingMessage, rangeMessage) => {
    const str = String(values[field] ?? "").trim();
    if (str === "") {
      add(field, missingMessage);
      return null;
    }
    const num = Number(str);
    if (!Number.isFinite(num) || num < min || num > max) {
      add(field, rangeMessage);
      return null;
    }
    return num;
  };

  checkText("roastery", "Enter the roastery.");
  // The bean is optional, but still capped like the other text fields
  if (String(values.bean ?? "").trim().length > MAX_TEXT) {
    add("bean", `Use ${MAX_TEXT} characters or fewer.`);
  }

  if (!ROAST_LEVELS.includes(values.roastLevel)) {
    add("roastLevel", "Choose a roast level.");
  }

  checkText("machine", "Enter the machine you used.");
  checkText("grinder", "Enter the grinder you used.");

  // A grinder with a scale sets its own range (always within 0 to 100)
  const { scale } = options;
  const grind = checkNumber(
    "grindSize",
    scale ? scale.min : 0,
    scale ? scale.max : 100,
    "Enter a grind size.",
    scale
      ? gear.rangeMessage(scale, options.grinderName)
      : "Grind size should be between 0 and 100."
  );
  if (grind !== null && scale) {
    const message = gear.checkScale(scale, grind, options.grinderName);
    if (message) add("grindSize", message);
  }

  const dose = checkNumber(
    "doseIn",
    1,
    50,
    "Enter the dose in grams.",
    "Dose should be between 1 and 50 g."
  );

  if (values.extractionMs === null) {
    add("extractionTime", TIME_FORMAT_MESSAGE);
  } else if (values.extractionMs < MIN_TIME_MS) {
    add("extractionTime", "Time the shot, or enter at least 1 second.");
  } else if (values.extractionMs > MAX_TIME_MS) {
    add("extractionTime", "Extraction time should be under 3 minutes.");
  }

  const yieldGrams = checkNumber(
    "doseOut",
    1,
    150,
    "Enter the yield in grams.",
    "Yield should be between 1 and 150 g."
  );

  if (dose !== null && yieldGrams !== null) {
    const ratio = yieldGrams / dose;
    if (ratio < MIN_RATIO || ratio > MAX_RATIO) {
      add(
        "doseOut",
        `A ${formatRatio(dose, yieldGrams)} ratio looks off. Check your dose and yield.`
      );
    }
  }

  if (values.rating !== null && !isRating(values.rating)) {
    add("rating", `Choose a rating from 1 to ${MAX_RATING} stars.`);
  }

  const notes = values.tasteNotes;
  if (notes.length > MAX_TAGS) {
    add("tasteNotes", `You can add up to ${MAX_TAGS} notes.`);
  } else {
    for (let i = 0; i < notes.length; i++) {
      const message = validateTag(notes[i], notes.slice(0, i));
      if (message) {
        add("tasteNotes", message);
        break;
      }
    }
  }

  if (values.observations.trim().length > MAX_OBSERVATIONS) {
    add(
      "observations",
      `Keep observations to ${MAX_OBSERVATIONS} characters or fewer.`
    );
  }

  return errors;
};

// Convert validated values into the fields stored on a brew
const toBrewFields = (values) => ({
  roastery: values.roastery.trim(),
  bean: String(values.bean ?? "").trim(),
  roastLevel: values.roastLevel,
  machine: values.machine.trim(),
  grinder: values.grinder.trim(),
  grindSize: Number(values.grindSize),
  doseIn: Number(values.doseIn),
  extractionTime: dateToStr(values.extractionMs),
  doseOut: Number(values.doseOut),
  rating: values.rating,
  tasteNotes: values.tasteNotes,
  observations: values.observations.trim(),
});

// -------------------- PHOTOS & VIDEOS --------------------

const MAX_MEDIA = 10;
const MAX_PHOTO_UPLOAD_BYTES = 20 * 1024 * 1024;
const MAX_STORED_PHOTO_BYTES = 5 * 1024 * 1024;
const MAX_VIDEO_BYTES = 100 * 1024 * 1024;
const PHOTO_MAX_EDGE = 1600;
const POSTER_MAX_EDGE = 640;
const PHOTO_QUALITY = 0.82;
const POSTER_TIMEOUT_MS = 8000;
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
const VIDEO_TYPE = /^video\/[\w.+-]+$/;
const PHOTO_DATA_URL = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/;
// Used when a picker leaves a video's type blank
const VIDEO_TYPES_BY_EXTENSION = {
  mp4: "video/mp4",
  m4v: "video/x-m4v",
  mov: "video/quicktime",
  webm: "video/webm",
};
// Where older versions kept an unsaved photo
const DRAFT_PHOTO_KEY = "draft";

// Files live in IndexedDB since localStorage is only ~5 MB. A brew lists its
// photos and videos as { key, type }; a video's thumbnail sits under posterKey.
let photoDbPromise = null;

const openPhotoDb = () => {
  photoDbPromise ??= new Promise((resolve, reject) => {
    const request = indexedDB.open("espresso-plus-plus", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("photos");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }).catch((error) => {
    photoDbPromise = null; // allow a retry later
    throw error;
  });
  return photoDbPromise;
};

// The store keeps its original "photos" name so existing photos stay put
const mediaTransaction = async (mode, work) => {
  const db = await openPhotoDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("photos", mode);
    const request = work(tx.objectStore("photos"));
    tx.oncomplete = () => resolve(request?.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
};

const posterKey = (key) => `${key}:poster`;
const thumbnailKey = (item) =>
  item.type === "video" ? posterKey(item.key) : item.key;
const toMediaRef = ({ key, type }) => ({ key, type });
const newMediaKey = () =>
  `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

const getMediaBlob = (key) =>
  mediaTransaction("readonly", (store) => store.get(key));

// A blob made from a picked file (or a slice of a picked zip) is only a view of
// that file. WebKit on iPhone saves it as a link to the file instead of a copy,
// and iOS later deletes its temporary copy, leaving the photo or video broken.
// Copying the bytes into a standalone blob first makes the saved copy real.
const detachBlob = async (blob) =>
  new Blob([await blob.arrayBuffer()], { type: blob.type });

// Store a new item's file, and a video's thumbnail, in one transaction
const storeMedia = async (item) => {
  const blob = await detachBlob(item.blob);
  const poster = item.poster ? await detachBlob(item.poster) : null;
  return mediaTransaction("readwrite", (store) => {
    store.put(blob, item.key);
    if (poster) store.put(poster, posterKey(item.key));
  });
};

// Nothing points at these items any more, so a failed delete is harmless
const deleteMedia = (items) =>
  items.length === 0
    ? Promise.resolve()
    : mediaTransaction("readwrite", (store) => {
        items.forEach(({ key }) => {
          store.delete(key);
          store.delete(posterKey(key));
        });
      }).catch(() => {});

// Keep only well-formed { key, type } entries, e.g. from storage or a draft
const readMediaRefs = (value) =>
  Array.isArray(value)
    ? value
        .filter(
          (item) =>
            item &&
            (typeof item.key === "string" || Number.isFinite(item.key)) &&
            (item.type === "photo" || item.type === "video")
        )
        .slice(0, MAX_MEDIA)
        .map(toMediaRef)
    : [];

// "1 photo", "3 photos and 1 video"
const formatMediaCount = (items) => {
  const photos = items.filter((item) => item.type === "photo").length;
  const videos = items.length - photos;
  const parts = [];
  if (photos) parts.push(`${photos} photo${photos === 1 ? "" : "s"}`);
  if (videos) parts.push(`${videos} video${videos === 1 ? "" : "s"}`);
  return parts.join(" and ");
};

// Object URLs for stored files, shared by cards, edit forms and the viewer
const mediaUrls = new Map();

const loadMediaUrl = (key) => {
  if (!mediaUrls.has(key)) {
    mediaUrls.set(
      key,
      getMediaBlob(key)
        .then((blob) => (blob ? URL.createObjectURL(blob) : null))
        .catch(() => null)
    );
  }
  return mediaUrls.get(key);
};

const forgetMediaUrls = (items) => {
  items.forEach(({ key }) => {
    [key, posterKey(key)].forEach((urlKey) => {
      mediaUrls.get(urlKey)?.then((url) => url && URL.revokeObjectURL(url));
      mediaUrls.delete(urlKey);
    });
  });
};

// Shrink a picked image to a reasonable JPEG; throws an Error with a user-facing message
const compressPhoto = async (file) => {
  if (!file.type.startsWith("image/")) {
    throw new Error("Choose an image file, such as a JPG or PNG.");
  }
  if (file.size > MAX_PHOTO_UPLOAD_BYTES) {
    throw new Error("That photo is over 20 MB. Choose a smaller one.");
  }

  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("Couldn't read that image. Try a JPG or PNG.");
  }

  const scale = Math.min(1, PHOTO_MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d");
  // JPEG has no transparency, so give see-through PNGs a white background
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  const blob = await new Promise((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", PHOTO_QUALITY)
  );
  if (!blob) throw new Error("Couldn't process that image. Try another one.");
  return blob;
};

// Grab an early frame of a video as a JPEG thumbnail, or null if the browser can't decode it
const createVideoPoster = (blob) =>
  new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const video = document.createElement("video");
    let timer;
    let done = false;

    const finish = (poster) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(url);
      resolve(poster);
    };
    timer = setTimeout(() => finish(null), POSTER_TIMEOUT_MS);

    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.addEventListener("error", () => finish(null), { once: true });
    video.addEventListener(
      "loadedmetadata",
      () => {
        // Skip the very first frame, which is often black
        video.currentTime = Number.isFinite(video.duration)
          ? Math.min(0.5, video.duration / 2)
          : 0.1;
      },
      { once: true }
    );
    video.addEventListener(
      "seeked",
      () => {
        if (!video.videoWidth) {
          finish(null);
          return;
        }
        const scale = Math.min(
          1,
          POSTER_MAX_EDGE / Math.max(video.videoWidth, video.videoHeight)
        );
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(video.videoWidth * scale);
        canvas.height = Math.round(video.videoHeight * scale);
        canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(finish, "image/jpeg", PHOTO_QUALITY);
      },
      { once: true }
    );
    video.src = url;
  });

// "photo", "video", or null for a file that's neither
const mediaKind = (file) => {
  if (file.type.startsWith("image/")) return "photo";
  if (file.type.startsWith("video/")) return "video";
  const extension = file.name.split(".").pop().toLowerCase();
  if (!file.type && VIDEO_TYPES_BY_EXTENSION[extension]) return "video";
  return null;
};

// Turn a picked file into a new item ready to store; throws an Error with a user-facing message
const prepareMedia = async (file) => {
  const kind = mediaKind(file);
  if (kind === "photo") {
    return { key: newMediaKey(), type: "photo", blob: await compressPhoto(file) };
  }
  if (kind !== "video") {
    throw new Error("Choose a photo or video file.");
  }
  if (file.size > MAX_VIDEO_BYTES) {
    throw new Error("Videos can be up to 100 MB. Try a shorter clip.");
  }

  const extension = file.name.split(".").pop().toLowerCase();
  const type = file.type || VIDEO_TYPES_BY_EXTENSION[extension];
  // A plain Blob drops the file name; it still points at the same data
  const blob = new Blob([file], { type });
  return {
    key: newMediaKey(),
    type: "video",
    blob,
    poster: await createVideoPoster(blob),
  };
};

// Turn a data URL from an older JSON backup back into an image blob, or null if it isn't one
const dataUrlToPhoto = async (value) => {
  if (typeof value !== "string" || !PHOTO_DATA_URL.test(value)) return null;
  try {
    const blob = await (await fetch(value)).blob();
    return PHOTO_TYPES.includes(blob.type) && blob.size <= MAX_STORED_PHOTO_BYTES
      ? blob
      : null;
  } catch {
    return null;
  }
};

// Phones and tablets get camera shortcuts; iPadOS reports a desktop user agent,
// so a touch-only pointer counts too
const isMobileDevice =
  navigator.userAgentData?.mobile ||
  /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
  window.matchMedia("(pointer: coarse) and (hover: none)").matches;

// Build a picker for a brew's photos and videos inside a field group. Items are
// { key, type } once stored; new ones also carry { blob, poster } until saved.
const createMediaField = (group, { id, onChange }) => {
  let items = [];
  let busy = false;
  // Object URLs made here for new items' thumbnails, keyed by item key
  const ownUrls = new Map();

  const input = document.createElement("input");
  input.type = "file";
  input.id = id;
  input.accept = "image/*,video/*";
  input.multiple = true;
  input.className = "media-input";

  const addTile = document.createElement("label");
  addTile.htmlFor = id;
  addTile.className = "media-add";
  const addTitle = document.createElement("span");
  addTitle.className = "media-add-title";
  const addHint = document.createElement("span");
  addHint.className = "media-add-hint";
  addTile.append(addTitle, addHint);

  const grid = document.createElement("div");
  grid.className = "media-grid";
  grid.append(input, addTile);

  // Inputs that open the rear camera directly
  const createCameraInput = (accept) => {
    const cameraInput = document.createElement("input");
    cameraInput.type = "file";
    cameraInput.accept = accept;
    cameraInput.setAttribute("capture", "environment");
    cameraInput.className = "media-input";
    cameraInput.tabIndex = -1;
    cameraInput.setAttribute("aria-hidden", "true");
    return cameraInput;
  };
  const photoCamera = createCameraInput("image/*");
  const videoCamera = createCameraInput("video/*");
  const takePhotoButton = createCardButton("Take photo", "edit-btn");
  const recordVideoButton = createCardButton("Record video", "edit-btn");
  const cameraBar = document.createElement("div");
  cameraBar.className = "media-camera";
  cameraBar.append(takePhotoButton, recordVideoButton);

  const hint = document.createElement("p");
  hint.className = "field-hint";
  hint.id = `${id}-hint`;
  hint.textContent = `Up to ${MAX_MEDIA} photos or videos. Videos can be up to 100 MB.`;
  input.setAttribute("aria-describedby", hint.id);

  const widget = document.createElement("div");
  widget.className = "media-field";
  widget.append(grid, cameraBar, photoCamera, videoCamera, hint);
  group.appendChild(widget);

  const thumbnailUrl = (item) => {
    if (!item.blob) return loadMediaUrl(thumbnailKey(item));
    const source = item.type === "video" ? item.poster : item.blob;
    if (!source) return Promise.resolve(null);
    if (!ownUrls.has(item.key)) ownUrls.set(item.key, URL.createObjectURL(source));
    return Promise.resolve(ownUrls.get(item.key));
  };

  const releaseUrl = (item) => {
    const url = ownUrls.get(item.key);
    if (url) URL.revokeObjectURL(url);
    ownUrls.delete(item.key);
  };

  const createThumb = (item, index) => {
    const label = `${item.type === "video" ? "Video" : "Photo"} ${index + 1}`;
    const thumb = document.createElement("div");
    thumb.className = "media-thumb";

    const image = document.createElement("img");
    image.alt = label;
    thumb.appendChild(image);
    thumbnailUrl(item).then((url) => {
      if (url) {
        image.src = url;
      } else {
        // No preview (e.g. a video the browser can't decode): show its label instead
        image.remove();
        const fallback = document.createElement("span");
        fallback.className = "media-fallback";
        fallback.textContent = label;
        thumb.prepend(fallback);
      }
    });

    if (item.type === "video") {
      const play = document.createElement("span");
      play.className = "media-play";
      play.setAttribute("aria-hidden", "true");
      thumb.appendChild(play);
    }

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "media-remove";
    remove.setAttribute("aria-label", `Remove ${label.toLowerCase()}`);
    remove.textContent = "×";
    remove.addEventListener("click", () => removeItem(item));
    thumb.appendChild(remove);
    return thumb;
  };

  const updateAddTile = () => {
    const hasMedia = items.length > 0;
    addTitle.textContent = busy ? "Processing…" : hasMedia ? "Add" : "Add photos or videos";
    addHint.textContent = busy
      ? "This only takes a moment."
      : isMobileDevice
        ? "Tap to choose from your library"
        : "Click to choose, or drag them here";
  };

  const render = () => {
    grid.querySelectorAll(".media-thumb").forEach((thumb) => thumb.remove());
    items.forEach((item, index) => input.before(createThumb(item, index)));

    const full = items.length >= MAX_MEDIA;
    widget.classList.toggle("has-media", items.length > 0);
    addTile.hidden = full;
    input.disabled = full;
    cameraBar.hidden = full || !isMobileDevice;
    updateAddTile();
  };

  const setBusy = (isBusy) => {
    busy = isBusy;
    widget.classList.toggle("is-busy", isBusy);
    takePhotoButton.disabled = isBusy;
    recordVideoButton.disabled = isBusy;
    updateAddTile();
  };

  const removeItem = (item) => {
    const index = items.indexOf(item);
    items = items.filter((entry) => entry !== item);
    releaseUrl(item);
    clearFieldError(input);
    render();

    // Keep focus nearby: the next item's remove button, else the previous, else the picker
    const buttons = grid.querySelectorAll(".media-remove");
    (buttons[index] ?? buttons[index - 1] ?? input).focus();
    onChange?.({ added: [], removed: [item] });
  };

  const handleFiles = async (fileList) => {
    const files = [...fileList];
    if (files.length === 0 || busy) return;
    clearFieldError(input);

    const room = MAX_MEDIA - items.length;
    const problems = [];
    if (files.length > room) {
      const skipped = files.length - room;
      problems.push(
        `A brew can have up to ${MAX_MEDIA} photos or videos, so ${skipped} ${
          skipped === 1 ? "was" : "were"
        } skipped.`
      );
    }

    const added = [];
    setBusy(true);
    try {
      for (const file of files.slice(0, room)) {
        try {
          added.push(await prepareMedia(file));
        } catch (error) {
          problems.push(`${file.name}: ${error.message}`);
        }
      }
    } finally {
      setBusy(false);
      input.value = "";
      photoCamera.value = "";
      videoCamera.value = "";
    }

    if (added.length > 0) {
      items = [...items, ...added];
      render();
      onChange?.({ added, removed: [] });
    }
    if (problems.length > 0) setFieldError(input, problems.join(" "));
  };

  input.addEventListener("change", () => handleFiles(input.files));
  photoCamera.addEventListener("change", () => handleFiles(photoCamera.files));
  videoCamera.addEventListener("change", () => handleFiles(videoCamera.files));
  takePhotoButton.addEventListener("click", () => photoCamera.click());
  recordVideoButton.addEventListener("click", () => videoCamera.click());

  widget.addEventListener("dragover", (event) => {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    widget.classList.add("is-dragging");
  });
  widget.addEventListener("dragleave", (event) => {
    if (!widget.contains(event.relatedTarget)) {
      widget.classList.remove("is-dragging");
    }
  });
  widget.addEventListener("drop", (event) => {
    event.preventDefault();
    widget.classList.remove("is-dragging");
    handleFiles(event.dataTransfer.files);
  });

  const reset = (refs) => {
    items.forEach(releaseUrl);
    items = refs.map(toMediaRef);
    render();
  };
  reset([]);

  return {
    input,
    getItems: () => [...items],
    // Show stored items without reporting a change
    setItems: reset,
    clear: () => reset([]),
    isBusy: () => busy,
  };
};

// Full-size viewer that steps through a brew's photos and videos
const mediaViewer = document.getElementById("mediaViewer");
const viewerStage = document.getElementById("viewerStage");
const viewerCounter = document.getElementById("viewerCounter");
const viewerPrev = document.getElementById("viewerPrev");
const viewerNext = document.getElementById("viewerNext");
let viewerItems = [];
let viewerIndex = 0;
let viewerBrewLabel = "";
// Bumped on every change so a slow load can't replace a newer item
let viewerShowing = 0;

const viewerMessage = (text) => {
  const message = document.createElement("p");
  message.className = "viewer-message";
  message.textContent = text;
  return message;
};

const showViewerItem = async (index) => {
  const total = viewerItems.length;
  viewerIndex = (index + total) % total;
  const item = viewerItems[viewerIndex];
  const showing = ++viewerShowing;

  viewerPrev.hidden = total < 2;
  viewerNext.hidden = total < 2;
  viewerCounter.hidden = total < 2;
  viewerCounter.textContent = `${viewerIndex + 1} / ${total}`;

  const url = await loadMediaUrl(item.key);
  if (showing !== viewerShowing) return;

  const kind = item.type === "video" ? "video" : "photo";
  let element;
  if (!url) {
    element = viewerMessage(`This ${kind} is no longer available.`);
  } else if (item.type === "video") {
    element = document.createElement("video");
    element.controls = true;
    element.playsInline = true;
    element.preload = "metadata";
    element.src = url;
    element.addEventListener("error", () =>
      element.replaceWith(viewerMessage("This browser can't play this video."))
    );
  } else {
    element = document.createElement("img");
    element.src = url;
    element.alt =
      total > 1
        ? `Photo ${viewerIndex + 1} of ${total} from the ${viewerBrewLabel} brew`
        : `Photo of the ${viewerBrewLabel} brew`;
  }
  viewerStage.replaceChildren(element);
};

const openMediaViewer = (brew, index = 0) => {
  viewerItems = brew.media;
  viewerBrewLabel = brewTitle(brew) || "untitled";
  viewerStage.replaceChildren();
  showViewerItem(index);
  mediaViewer.showModal();
};

viewerPrev.addEventListener("click", () => showViewerItem(viewerIndex - 1));
viewerNext.addEventListener("click", () => showViewerItem(viewerIndex + 1));
document
  .getElementById("viewerClose")
  .addEventListener("click", () => mediaViewer.close());

mediaViewer.addEventListener("keydown", (event) => {
  // A focused video uses the arrow keys to seek
  if (viewerItems.length < 2 || event.target.tagName === "VIDEO") return;
  if (event.key === "ArrowLeft") showViewerItem(viewerIndex - 1);
  else if (event.key === "ArrowRight") showViewerItem(viewerIndex + 1);
});

// Clicking the dimmed backdrop (the dialog itself, not its contents) closes it
mediaViewer.addEventListener("click", (event) => {
  if (event.target === mediaViewer) mediaViewer.close();
});

// Stop any playing video once the viewer closes
mediaViewer.addEventListener("close", () => {
  viewerShowing++;
  viewerStage.replaceChildren();
});

// -------------------- CARDS --------------------

const createCardButton = (label, className, type = "button") => {
  const button = document.createElement("button");
  button.type = type;
  button.classList.add("card-btn", className);
  button.textContent = label;
  return button;
};

const createStat = (label, value) => {
  const stat = document.createElement("div");
  stat.className = "stat";
  const dt = document.createElement("dt");
  dt.textContent = label;
  const dd = document.createElement("dd");
  dd.textContent = value;
  stat.append(dt, dd);
  return stat;
};

const formatGrams = (value) =>
  Number.isFinite(Number(value)) && value !== "" && value != null
    ? `${value} g`
    : "—";

// A brew's headline: its bean when it has one, otherwise its roastery
const brewTitle = (brew) => brew.bean || brew.roastery || "";

// Compare names ignoring case and extra spaces
const textKey = (value) =>
  String(value ?? "").trim().toLowerCase().replace(/\s+/g, " ");

// Saved names with the ones you used most recently first, and those not used in
// any brew yet after them, A to Z
const recentFirst = (names, brews, pick) => {
  const lastUsed = new Map();
  brews.forEach((brew) => {
    const key = textKey(pick(brew));
    if (key && brew.id > (lastUsed.get(key) ?? 0)) lastUsed.set(key, brew.id);
  });
  const usedAt = (name) => lastUsed.get(textKey(name)) ?? 0;
  return [...names].sort((a, b) => usedAt(b) - usedAt(a) || a.localeCompare(b));
};

// The dropdowns offer what you have saved on the Saved tab (and every brew you
// log adds its names there)
const roasteryOptions = () =>
  recentFirst(beans.roasteryNames(beansStore), brewLog, (brew) => brew.roastery);

// Beans from the roastery typed so far when it is one you have saved and has
// beans, otherwise every saved bean
const beanOptions = (roasteryText) => {
  const names = beans.beanNames(beansStore, roasteryText);
  const roastery = beans.findRoastery(beansStore, roasteryText);
  const scoped = roastery !== null && roastery.beans.length > 0;
  const brews = scoped ? brewLog.filter((brew) => textKey(brew.roastery) === textKey(roastery.name)) : brewLog;
  return recentFirst(names, brews, (brew) => brew.bean);
};

const gearOptions = (kind) => {
  const field = kind === "grinders" ? "grinder" : "machine";
  return recentFirst(
    gearStore[kind].map((profile) => profile.name),
    brewLog,
    (brew) => brew[field]
  );
};

// The grinder's scale, as the options validateBrew takes; empty without one
const grindScaleFor = (grinderText) => {
  const profile = gear.find(gearStore, "grinders", grinderText);
  return profile?.scale ? { scale: profile.scale, grinderName: profile.name } : {};
};

// The text a search looks through: the roastery, bean, gear, tasting notes and observations
const searchableText = (brew) =>
  [brew.roastery, brew.bean, brew.machine, brew.grinder, brew.observations, ...brew.tasteNotes]
    .join(" ")
    .toLowerCase();

// Brews matching the search and applied filters, in the chosen order
const getVisibleBrews = () => {
  const { roastLevel, sort, tags } = activeFilters;
  // Every word searched for has to appear somewhere in the brew
  const terms = searchQuery.toLowerCase().split(/\s+/).filter(Boolean);

  const visible = brewLog.filter((brew) => {
    const notes = brew.tasteNotes.map((note) => note.toLowerCase());
    if (roastLevel && brew.roastLevel !== roastLevel) return false;
    if (!tags.every((tag) => notes.includes(tag))) return false;
    if (terms.length === 0) return true;
    const text = searchableText(brew);
    return terms.every((term) => text.includes(term));
  });

  // ids are creation timestamps; unrated brews sort after rated ones
  return visible.sort((a, b) => {
    if (sort === "Oldest") return a.id - b.id;
    if (sort === "Rating") return (b.rating ?? 0) - (a.rating ?? 0) || b.id - a.id;
    return b.id - a.id;
  });
};

// Cover of a brew's photos and videos, shown on the right of its card
const createCardMedia = (brew) => {
  const [cover] = brew.media;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "card-photo";
  button.setAttribute(
    "aria-label",
    `View ${formatMediaCount(brew.media)} of the ${brewTitle(brew) || "untitled"} brew`
  );

  const image = document.createElement("img");
  image.alt = "";
  image.loading = "lazy";
  button.appendChild(image);

  if (cover.type === "video") {
    const play = document.createElement("span");
    play.className = "media-play";
    play.setAttribute("aria-hidden", "true");
    button.appendChild(play);
  }
  if (brew.media.length > 1) {
    const more = document.createElement("span");
    more.className = "media-count";
    more.setAttribute("aria-hidden", "true");
    more.textContent = `+${brew.media.length - 1}`;
    button.appendChild(more);
  }

  loadMediaUrl(thumbnailKey(cover)).then((url) => {
    if (url) {
      image.src = url;
    } else if (brew.media.length === 1 && cover.type === "photo") {
      // The only photo is gone, so there's nothing to show
      button.remove();
    } else {
      button.classList.add("no-preview");
    }
  });

  button.addEventListener("click", () => {
    if (!selectMode) openMediaViewer(brew);
  });
  return button;
};

// Brews whose cards are open, kept across re-renders (such as after an edit)
const openCardIds = new Set();

// Small text helper for the card summary
const createSpan = (className, text) => {
  const span = document.createElement("span");
  span.className = className;
  if (text !== undefined) span.textContent = text;
  return span;
};

// Build the card for a brew (all user text goes through textContent). It shows
// a short summary (title, roastery and date, stars, the key numbers) and opens
// in place to the full recipe, notes, photos and the Edit, Share and Delete buttons.
// `showGear` says whether the machine and grinder are worth repeating: not when
// every brew uses the same ones.
const createBrewCard = (brew, showGear = { machine: true, grinder: true }) => {
  const card = document.createElement("article");
  card.className = "brew-card is-compact";
  card.dataset.roast = String(brew.roastLevel || "").toLowerCase();
  const detailsId = `brew-${brew.id}-details`;
  const isOpen = !selectMode && openCardIds.has(brew.id);
  card.classList.toggle("is-open", isOpen);

  // -- Summary: a button that opens the card (a plain block while selecting)
  const row = document.createElement("div");
  row.className = "card-summary-row";
  const heading = document.createElement("h3");
  heading.className = "card-heading";
  const toggle = document.createElement(selectMode ? "div" : "button");
  toggle.className = "card-toggle";
  if (!selectMode) {
    toggle.type = "button";
    toggle.setAttribute("aria-expanded", String(isOpen));
    toggle.setAttribute("aria-controls", detailsId);
  }

  toggle.appendChild(createSpan("card-title", brewTitle(brew) || "Untitled brew"));
  if (isRating(brew.rating)) toggle.appendChild(createRatingStars(brew.rating));

  // Roast, roastery (when the bean is the title) and when it was brewed. The
  // roast badge is the card's one roast marker.
  const sub = createSpan("card-sub");
  if (brew.roastLevel) sub.appendChild(createSpan("roast-badge", brew.roastLevel));
  if (brew.bean && brew.roastery) {
    sub.append(createSpan("card-roastery", brew.roastery), " · ");
  }
  const time = document.createElement("time");
  const brewedAt = new Date(brew.id);
  time.dateTime = brewedAt.toISOString();
  time.textContent = formatBrewDate(brew.id);
  time.title = formatFullDate(brew.id);
  sub.appendChild(time);
  toggle.appendChild(sub);

  // The numbers you dial in by: dose to yield, ratio and time
  const key = createSpan("card-key");
  const doseText = formatGrams(brew.doseIn);
  const yieldText = formatGrams(brew.doseOut);
  const ratioText = formatRatio(brew.doseIn, brew.doseOut);
  const timeText = formatShotTime(brew.extractionTime);
  const keyParts = [
    doseText !== "—" && yieldText !== "—" && `${doseText} → ${yieldText}`,
    ratioText !== "—" && ratioText,
    timeText,
  ].filter(Boolean);
  keyParts.forEach((part, index) => {
    if (index > 0) key.append(" · ");
    key.appendChild(createSpan("card-key-part", part));
  });
  if (keyParts.length) toggle.appendChild(key);

  if (!selectMode) {
    const chevron = createSpan("card-chevron");
    chevron.setAttribute("aria-hidden", "true");
    toggle.appendChild(chevron);
    // Read as one clear sentence rather than the run-together pieces
    toggle.setAttribute(
      "aria-label",
      [
        brewTitle(brew) || "Untitled brew",
        brew.roastLevel && `${brew.roastLevel} roast`,
        brew.bean && brew.roastery,
        time.textContent,
        isRating(brew.rating) && `rated ${brew.rating} out of ${MAX_RATING}`,
        doseText !== "—" && yieldText !== "—" && `dose ${doseText}, yield ${yieldText}`,
        ratioText !== "—" && `ratio ${ratioText}`,
        timeText && `time ${timeText.replace(" s", " seconds")}`,
      ]
        .filter(Boolean)
        .join(", ")
    );
  }
  heading.appendChild(toggle);
  row.appendChild(heading);
  card.appendChild(row);

  if (selectMode) {
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.className = "card-select";
    checkbox.checked = selectedIds.has(brew.id);
    checkbox.setAttribute("aria-label", `Select ${brewTitle(brew) || "untitled"} brew`);
    row.prepend(checkbox);
    card.classList.add("is-selectable");
    card.classList.toggle("is-selected", checkbox.checked);

    checkbox.addEventListener("change", () =>
      setBrewSelected(card, brew.id, checkbox.checked)
    );
    // Clicking anywhere on the card toggles it
    card.addEventListener("click", (event) => {
      if (event.target === checkbox) return;
      checkbox.checked = !checkbox.checked;
      setBrewSelected(card, brew.id, checkbox.checked);
    });
    // Selecting works on the summaries alone
    return card;
  }

  // -- Details, shown when the card is open
  const details = document.createElement("div");
  details.className = "card-details";
  details.id = detailsId;
  details.hidden = !isOpen;

  const gearParts = [
    showGear.machine && brew.machine,
    showGear.grinder && brew.grinder,
    brew.grindSize != null && brew.grindSize !== "" && `Grind ${brew.grindSize}`,
  ].filter(Boolean);
  if (gearParts.length) {
    const gearLine = document.createElement("p");
    gearLine.className = "card-gear";
    gearLine.appendChild(createSpan("card-gear-text", gearParts.join(" · ")));
    details.appendChild(gearLine);
  }

  // Brew details on the left, photos and videos (if any) on the right
  const body = document.createElement("div");
  body.className = "card-body";
  const main = document.createElement("div");
  main.className = "card-main";
  body.appendChild(main);
  if (brew.media.length > 0) body.appendChild(createCardMedia(brew));
  details.appendChild(body);

  const stats = document.createElement("dl");
  stats.className = "card-stats";
  stats.append(
    createStat("Dose", formatGrams(brew.doseIn)),
    createStat("Yield", formatGrams(brew.doseOut)),
    createStat("Ratio", formatRatio(brew.doseIn, brew.doseOut)),
    createStat("Time", timeText ?? "—")
  );
  main.appendChild(stats);

  if (brew.tasteNotes.length) {
    const notes = document.createElement("div");
    notes.className = "card-notes";
    brew.tasteNotes.forEach((note) => {
      const chip = document.createElement("span");
      chip.className = "note-chip";
      chip.textContent = note;
      notes.appendChild(chip);
    });
    main.appendChild(notes);
  }

  if (brew.observations) {
    const obs = document.createElement("p");
    obs.className = "card-observations";
    obs.textContent = brew.observations;
    main.appendChild(obs);
  }

  const actions = document.createElement("div");
  actions.className = "card-actions";
  const editButton = createCardButton("Edit", "edit-btn");
  const shareButton = createCardButton("Share", "share-btn");
  const deleteButton = createCardButton("Delete", "delete-btn");
  const label = brewTitle(brew) || "this";
  editButton.setAttribute("aria-label", `Edit ${label} brew`);
  shareButton.setAttribute("aria-label", `Share ${label} brew as a picture`);
  deleteButton.setAttribute("aria-label", `Delete ${label} brew`);
  actions.append(editButton, shareButton, deleteButton);
  details.appendChild(actions);
  card.appendChild(details);

  toggle.addEventListener("click", () => {
    const open = details.hidden;
    details.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
    card.classList.toggle("is-open", open);
    if (open) openCardIds.add(brew.id);
    else openCardIds.delete(brew.id);
  });

  editButton.addEventListener("click", () => {
    if (editingCard) return; // one edit at a time
    openEditor(card, brew);
  });
  shareButton.addEventListener("click", () => shareBrewCard(brew, shareButton));
  deleteButton.addEventListener("click", () => cardDelete(brew.id));

  return card;
};

// Fields shown in the inline edit form
const EDIT_FIELDS = [
  { name: "roastery", label: "Roastery", type: "text", maxLength: MAX_TEXT },
  { name: "bean", label: "Bean (optional)", type: "text", maxLength: MAX_TEXT },
  { name: "roastLevel", label: "Roast level", type: "select" },
  { name: "machine", label: "Machine", type: "text", maxLength: MAX_TEXT },
  { name: "grinder", label: "Grinder", type: "text", maxLength: MAX_TEXT },
  { name: "grindSize", label: "Grind size", type: "number" },
  { name: "doseIn", label: "Dose (g)", type: "number" },
  { name: "doseOut", label: "Yield (g)", type: "number" },
  {
    name: "extractionTime",
    label: "Time",
    type: "text",
    placeholder: "00:28.50",
  },
  { name: "rating", label: "Rating", type: "rating" },
  {
    name: "tasteNotes",
    label: "Tasting notes",
    type: "text",
    placeholder: "chocolate, cherry",
  },
  {
    name: "observations",
    label: "Observations",
    type: "textarea",
    maxLength: MAX_OBSERVATIONS,
  },
];

// Swap a card's contents for an edit form
const openEditor = (card, brew) => {
  editingCard = card;
  // The edit form fills the whole card, with the card's own padding
  card.classList.remove("is-compact", "is-open");
  card.replaceChildren();

  const editForm = document.createElement("form");
  editForm.className = "edit-form";
  editForm.noValidate = true;

  const status = document.createElement("div");
  status.className = "status-area edit-errors";
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  editForm.appendChild(status);

  const inputs = {};
  let rating;
  EDIT_FIELDS.forEach(({ name, label, type, maxLength, placeholder }) => {
    const field = document.createElement("div");
    field.className = "edit-field";

    const id = `edit-${brew.id}-${name}`;
    if (type === "rating") {
      // A group of stars is named by a plain element rather than a <label>
      const labelEl = document.createElement("span");
      labelEl.id = id;
      labelEl.className = "label";
      labelEl.textContent = label;
      field.appendChild(labelEl);
      editForm.appendChild(field);
      rating = createRatingInput(field, { labelledBy: id });
      inputs[name] = rating.input;
      return;
    }

    const labelEl = document.createElement("label");
    labelEl.htmlFor = id;
    labelEl.textContent = label;

    let input;
    if (type === "select") {
      input = document.createElement("select");
      ROAST_LEVELS.forEach((level) => input.add(new Option(level, level)));
    } else if (type === "textarea") {
      input = document.createElement("textarea");
      input.rows = 3;
    } else {
      input = document.createElement("input");
      input.type = type;
      if (type === "number") {
        input.step = "any";
        input.inputMode = "decimal";
      }
    }
    input.id = id;
    if (maxLength) input.maxLength = maxLength;
    if (placeholder) input.placeholder = placeholder;

    field.append(labelEl, input);
    editForm.appendChild(field);
    inputs[name] = input;
  });

  inputs.roastery.value = brew.roastery ?? "";
  inputs.bean.value = brew.bean ?? "";
  inputs.roastLevel.value = brew.roastLevel ?? "";
  inputs.machine.value = brew.machine ?? "";
  inputs.grinder.value = brew.grinder ?? "";
  inputs.grindSize.value = brew.grindSize ?? "";
  inputs.doseIn.value = brew.doseIn ?? "";
  inputs.doseOut.value = brew.doseOut ?? "";
  inputs.extractionTime.value = brew.extractionTime ?? "";
  rating.set(brew.rating);
  inputs.tasteNotes.value = brew.tasteNotes.join(", ");
  inputs.observations.value = brew.observations ?? "";

  // New photos and videos are only stored once the edit is saved
  const mediaGroup = document.createElement("div");
  mediaGroup.className = "edit-field";
  const mediaLabel = document.createElement("label");
  mediaLabel.htmlFor = `edit-${brew.id}-media`;
  mediaLabel.textContent = "Photos & videos";
  mediaGroup.appendChild(mediaLabel);
  editForm.appendChild(mediaGroup);

  const editMedia = createMediaField(mediaGroup, { id: `edit-${brew.id}-media` });
  editMedia.setItems(brew.media);
  inputs.media = editMedia.input;

  const actions = document.createElement("div");
  actions.className = "card-actions";
  const cancelButton = createCardButton("Cancel", "cancel-btn");
  actions.append(createCardButton("Save", "save-btn", "submit"), cancelButton);
  editForm.appendChild(actions);

  // The same saved roasteries and beans as the main form offers
  createCombobox({ input: inputs.roastery, getOptions: roasteryOptions, label: "roasteries" });
  createCombobox({
    input: inputs.bean,
    getOptions: () => beanOptions(inputs.roastery.value),
    label: "beans",
  });
  createCombobox({ input: inputs.machine, getOptions: () => gearOptions("machines"), label: "machines" });
  createCombobox({ input: inputs.grinder, getOptions: () => gearOptions("grinders"), label: "grinders" });

  card.appendChild(editForm);
  watchFieldErrors(editForm, status);
  inputs.roastery.focus();

  editForm.addEventListener("submit", (event) => {
    event.preventDefault();
    clearAllFieldErrors(editForm);

    const values = {
      roastery: inputs.roastery.value,
      bean: inputs.bean.value,
      roastLevel: inputs.roastLevel.value,
      machine: inputs.machine.value,
      grinder: inputs.grinder.value,
      grindSize: readNumber(inputs.grindSize),
      doseIn: readNumber(inputs.doseIn),
      extractionMs: parseTime(inputs.extractionTime.value),
      doseOut: readNumber(inputs.doseOut),
      rating: rating.get(),
      tasteNotes: inputs.tasteNotes.value
        .split(",")
        .map(normalizeTag)
        .filter(Boolean),
      observations: inputs.observations.value,
    };

    const errors = validateBrew(values, grindScaleFor(values.grinder));
    if (editMedia.isBusy()) {
      errors.push({ field: "media", message: "Still processing your photos and videos. Try again in a moment." });
    }
    if (errors.length > 0) {
      reportErrors(errors, (field) => inputs[field], status);
      return;
    }
    clearStatus(status);

    showConfirm("Save changes to this brew?", async (confirmed) => {
      if (!confirmed) return;

      // Store what was added before the brew points at it
      const items = editMedia.getItems();
      const added = items.filter((item) => item.blob);
      const kept = new Set(items.map((item) => item.key));
      const removed = brew.media.filter((item) => !kept.has(item.key));
      try {
        await Promise.all(added.map(storeMedia));
      } catch {
        deleteMedia(added);
        setStatus(status, "error", "Couldn't save your photos and videos. Your browser's storage may be full.");
        return;
      }

      const updatedBrew = {
        ...brew,
        ...toBrewFields(values),
        media: items.map(toMediaRef),
      };
      const previousLog = brewLog;
      brewLog = brewLog.map((entry) =>
        entry.id === brew.id ? updatedBrew : entry
      );

      if (!persistBrewLog(status)) {
        brewLog = previousLog;
        deleteMedia(added);
        return;
      }
      deleteMedia(removed);
      forgetMediaUrls(removed);
      editMedia.clear();
      // Only names you changed in this edit are saved
      rememberNames(updatedBrew, brew);
      renderCoffeeCard();
    });
  });

  cancelButton.addEventListener("click", () => {
    showConfirm("Discard your changes?", (confirmed) => {
      if (confirmed) {
        editMedia.clear();
        renderCoffeeCard();
      }
    });
  });
};

// Render each saved brew as a card in the UI
const renderCoffeeCard = () => {
  brewLogContainer.replaceChildren();
  // Re-rendering discards any open edit form
  editingCard = null;
  renderedDay = new Date().toDateString();

  const visibleBrews = getVisibleBrews();
  updateFilterStatus(visibleBrews.length);
  updateBackupBanner();
  // The saved roasteries and beans may have changed
  roasteryBox.refresh();
  beanBox.refresh();
  machineBox.refresh();
  grinderBox.refresh();

  // Only brews on screen can stay selected, so hidden ones are never deleted
  const visibleIds = new Set(visibleBrews.map((brew) => brew.id));
  selectedIds.forEach((id) => {
    if (!visibleIds.has(id)) selectedIds.delete(id);
  });
  selectButton.disabled = brewLog.length === 0;
  if (selectMode && brewLog.length === 0) setSelectMode(false, { render: false });
  updateBulkBar(visibleBrews.length);

  if (visibleBrews.length === 0) {
    const emptyMessage = document.createElement("p");
    emptyMessage.className = "empty-state";
    if (brewLog.length === 0) {
      const logLink = document.createElement("a");
      logLink.href = "#log";
      logLink.textContent = "Log your first shot";
      emptyMessage.append("No brews yet. ", logLink, " and it shows up here.");
    } else {
      const hasFilters =
        Boolean(activeFilters.roastLevel) || activeFilters.tags.length > 0;
      emptyMessage.textContent = hasFilters
        ? "No brews match these filters."
        : `No brews match “${searchQuery}”.`;
      const clearLabel = !searchQuery
        ? "Clear filters"
        : hasFilters
          ? "Clear search and filters"
          : "Clear search";
      const clearButton = createCardButton(clearLabel, "link-btn");
      clearButton.classList.remove("card-btn");
      clearButton.addEventListener("click", () => {
        clearFilters();
        searchInput.focus();
      });
      emptyMessage.appendChild(clearButton);
    }
    brewLogContainer.appendChild(emptyMessage);
    return;
  }

  // Machine and grinder go unsaid when every brew uses the same ones
  const sharedByAll = (field) =>
    brewLog.length > 1 && new Set(brewLog.map((brew) => textKey(brew[field]))).size === 1;
  const showGear = { machine: !sharedByAll("machine"), grinder: !sharedByAll("grinder") };
  visibleBrews.forEach((brew) =>
    brewLogContainer.appendChild(createBrewCard(brew, showGear))
  );
};

const cardDelete = (id) => {
  showConfirm("Delete this brew? This can't be undone.", (confirmed) => {
    if (!confirmed) return;

    const previousLog = brewLog;
    const media = brewLog.find((entry) => entry.id === id)?.media ?? [];
    brewLog = brewLog.filter((entry) => entry.id !== id);
    if (!persistBrewLog()) {
      brewLog = previousLog;
      return;
    }
    deleteMedia(media);
    forgetMediaUrls(media);
    renderCoffeeCard();
  });
};

// -------------------- BULK DELETE --------------------

const updateBulkBar = (shown = getVisibleBrews().length) => {
  const count = selectedIds.size;
  selectedCount.textContent = `${count} selected`;
  bulkDeleteButton.disabled = count === 0;
  bulkDeleteButton.textContent = count > 0 ? `Delete (${count})` : "Delete";
  bulkCsvButton.disabled = count === 0;
  bulkCsvButton.textContent = count > 0 ? `Download CSV (${count})` : "Download CSV";
  bulkCompareButton.disabled = count !== 2; // a comparison needs exactly two
  selectAll.disabled = shown === 0;
  selectAll.checked = shown > 0 && count === shown;
  selectAll.indeterminate = count > 0 && count < shown;
};

const setBrewSelected = (card, id, selected) => {
  if (selected) {
    selectedIds.add(id);
  } else {
    selectedIds.delete(id);
  }
  card.classList.toggle("is-selected", selected);
  updateBulkBar();
};

const setSelectMode = (on, { render = true } = {}) => {
  selectMode = on;
  selectedIds.clear();
  bulkBar.hidden = !on;
  selectButton.setAttribute("aria-pressed", String(on));
  selectButton.textContent = on ? "Cancel" : "Select";
  brewLogContainer.classList.toggle("selecting", on);
  if (render) renderCoffeeCard();
};

selectButton.addEventListener("click", () => {
  if (!selectMode && editingCard) {
    setStatus(libraryStatus, "error", "Finish editing your brew first.");
    return;
  }
  setSelectMode(!selectMode);
  if (selectMode) selectAll.focus();
});

bulkDoneButton.addEventListener("click", () => {
  setSelectMode(false);
  selectButton.focus();
});

selectAll.addEventListener("change", () => {
  const select = selectAll.checked;
  brewLogContainer.querySelectorAll(".brew-card").forEach((card) => {
    const checkbox = card.querySelector(".card-select");
    if (checkbox && checkbox.checked !== select) checkbox.click();
  });
});

document.addEventListener("keydown", (event) => {
  const modalOpen =
    !document.getElementById("confirmModal").classList.contains("hidden") ||
    mediaViewer.open ||
    compareDialog.open;
  if (event.key === "Escape" && selectMode && !modalOpen) {
    setSelectMode(false);
    selectButton.focus();
  }
});

bulkDeleteButton.addEventListener("click", () => {
  const ids = [...selectedIds];
  if (ids.length === 0) return;
  const label = ids.length === 1 ? "this brew" : `these ${ids.length} brews`;

  showConfirm(`Delete ${label}? This can't be undone.`, (confirmed) => {
    if (!confirmed) return;

    const doomed = new Set(ids);
    const previousLog = brewLog;
    const media = brewLog
      .filter((entry) => doomed.has(entry.id))
      .flatMap((entry) => entry.media);
    brewLog = brewLog.filter((entry) => !doomed.has(entry.id));
    if (!persistBrewLog(libraryStatus)) {
      brewLog = previousLog;
      return;
    }
    deleteMedia(media);
    forgetMediaUrls(media);
    setSelectMode(false);
    setStatus(
      libraryStatus,
      "success",
      `Deleted ${ids.length} brew${ids.length === 1 ? "" : "s"}.`
    );
  });
});

// -------------------- TAG INPUTS --------------------

// Wire up a tag input with autocomplete suggestions
const createTagInput = ({
  input,
  suggestions,
  list,
  getOptions,
  onChange,
  removeLabel = (tag) => `Remove ${tag}`,
}) => {
  let tags = [];

  const hideSuggestions = () => {
    suggestions.replaceChildren();
    suggestions.style.display = "none";
  };

  const addTag = (tag) => {
    tags.push(tag);

    const span = document.createElement("span");
    span.classList.add("remove-tag");

    const text = document.createTextNode(tag);
    const button = document.createElement("button");
    button.type = "button"; // a default submit button would submit the form
    button.classList.add("remove-btn");
    button.setAttribute("aria-label", removeLabel(tag));
    button.textContent = "×";

    button.addEventListener("click", () => {
      span.remove();
      tags = tags.filter((t) => t !== tag);
      clearFieldError(input);
      onChange?.("remove");
    });

    span.append(text, button);
    list.appendChild(span);

    input.value = "";
    hideSuggestions();
  };

  const removeAll = () => {
    tags = [];
    list.replaceChildren();
    input.value = "";
    clearFieldError(input);
  };

  // Returns an error message if the tag was rejected
  const tryAddTag = (raw) => {
    const tag = normalizeTag(raw);
    if (!tag) return null;

    const error = validateTag(tag, tags);
    if (error) {
      setFieldError(input, error);
      return error;
    }
    clearFieldError(input);
    addTag(tag);
    onChange?.("add");
    return null;
  };

  input.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    tryAddTag(input.value);
  });

  input.addEventListener("input", () => {
    clearFieldError(input);
    suggestions.replaceChildren();
    const userInput = normalizeTag(input.value);

    const matches = userInput
      ? getOptions()
          .filter((note) => note.includes(userInput) && !tags.includes(note))
          .slice(0, 8)
      : [];

    if (matches.length === 0) {
      hideSuggestions();
      return;
    }

    suggestions.style.display = "block";
    matches.forEach((note) => {
      const li = document.createElement("li");
      li.classList.add("autocomplete-item");
      li.textContent = note;
      li.addEventListener("click", () => tryAddTag(note));
      suggestions.appendChild(li);
    });
  });

  input.addEventListener("blur", () => {
    setTimeout(hideSuggestions, 150);
  });

  return {
    getTags: () => [...tags],
    // Add anything typed but not yet entered, so it isn't silently dropped
    commitPending: () => tryAddTag(input.value),
    clear: removeAll,
    // Replace the tags, skipping any that wouldn't pass validation (e.g. from storage)
    set: (newTags) => {
      removeAll();
      newTags.forEach((raw) => {
        const tag = normalizeTag(String(raw));
        if (tag && !validateTag(tag, tags)) addTag(tag);
      });
    },
  };
};

// tasting Notes Input
const tastingNotes = createTagInput({
  input: tastingNotesInput,
  suggestions: tastingSuggestions,
  list: tagList,
  getOptions: () => commonEspressoTastingNotes,
  onChange: () => saveDraft(),
});

// Filter tasting notes: suggest common notes plus any used in saved brews
const filterTastingNotes = createTagInput({
  input: document.getElementById("filterTastingNotesInput"),
  suggestions: document.getElementById("filterTastingSuggestions"),
  list: document.getElementById("filterTagList"),
  getOptions: () => [
    ...new Set([
      ...commonEspressoTastingNotes,
      ...brewLog.flatMap((brew) =>
        brew.tasteNotes.map((note) => note.toLowerCase())
      ),
    ]),
  ],
  removeLabel: (tag) => `Remove ${tag} filter`,
  onChange: (change) => {
    applyCurrentFilters();
    if (change === "remove") focusAfterChipRemoved();
  },
});

// Put the filter controls in line with a set of filters
const showFilters = ({ roastLevel, sort, tags }) => {
  filterRoast.value = roastLevel;
  filterTime.value = sort;
  filterTastingNotes.set(tags);
};

const applyFilters = (filters) => {
  activeFilters = filters;
  writeStorage("filters", activeFilters);
  announceFilterResult = true;
  // Re-rendering would throw away an open edit form; the list catches up when it closes
  if (editingCard) {
    updateFilterStatus(getVisibleBrews().length);
  } else {
    renderCoffeeCard();
  }
};

// Filters apply as soon as they change, like the search
const applyCurrentFilters = () =>
  applyFilters({
    roastLevel: filterRoast.value,
    sort: filterTime.value,
    tags: filterTastingNotes.getTags(),
  });

// Clear the search and filters; the chosen order stays
const clearFilters = () => {
  searchInput.value = "";
  searchQuery = "";
  const cleared = { roastLevel: "", sort: activeFilters.sort, tags: [] };
  showFilters(cleared);
  applyFilters(cleared);
};

// A removed chip takes the focus with it: move it to the next chip, or the search
const focusAfterChipRemoved = () => {
  const next = activeFiltersRow.hidden
    ? null
    : activeFiltersRow.querySelector(".remove-tag:not([hidden]) .remove-btn");
  (next || searchInput).focus();
};

// Only trust stored filters that the controls could have produced
const readSavedFilters = () => {
  const saved = readStorage("filters", null);
  if (!saved || typeof saved !== "object") return null;

  return {
    roastLevel: ROAST_LEVELS.includes(saved.roastLevel) ? saved.roastLevel : "",
    sort: ["Oldest", "Rating"].includes(saved.sort) ? saved.sort : "",
    tags: Array.isArray(saved.tags)
      ? saved.tags.filter((tag) => typeof tag === "string")
      : [],
  };
};

filterRoast.addEventListener("change", applyCurrentFilters);
filterTime.addEventListener("change", applyCurrentFilters);

roastChipRemove.addEventListener("click", () => {
  filterRoast.value = "";
  applyCurrentFilters();
  focusAfterChipRemoved();
});

clearFiltersButton.addEventListener("click", () => {
  clearFilters();
  searchInput.focus();
});

// Search applies as you type and isn't remembered between visits
const searchInput = document.getElementById("searchBrews");

searchInput.addEventListener("input", () => {
  searchQuery = searchInput.value.trim();
  announceFilterResult = true;
  // Re-rendering would throw away an open edit form; the search applies when it closes
  if (editingCard) {
    updateFilterStatus(getVisibleBrews().length);
  } else {
    renderCoffeeCard();
  }
});

// -------------------- DRAFT --------------------

const shotRating = createRatingInput(document.getElementById("ratingGroup"), {
  labelledBy: "ratingLabel",
  onChange: () => saveDraft(),
});
formFields.rating = shotRating.input;

// Main form photos and videos are stored as soon as they're added, so the
// draft can keep them; saving the brew then just points at them
const mainMedia = createMediaField(document.getElementById("mediaGroup"), {
  id: "mediaInput",
  onChange: ({ added, removed }) => {
    added.forEach((item) => {
      item.saved = storeMedia(item);
      item.saved.catch(() => {}); // retried when the brew is saved
    });
    deleteMedia(removed);
    forgetMediaUrls(removed);
    saveDraft();
  },
});
formFields.media = mainMedia.input;

// Roastery and bean: type anything new, or pick from what you have saved
const roasteryBox = createCombobox({
  input: roastery,
  getOptions: roasteryOptions,
  label: "roasteries",
});
const beanBox = createCombobox({
  input: bean,
  getOptions: () => beanOptions(roastery.value),
  label: "beans",
});
// Machine and grinder work the same way, so a name is always spelled the same
// and brews line up with their gear profile
const machineBox = createCombobox({
  input: machine,
  getOptions: () => gearOptions("machines"),
  label: "machines",
});
const grinderBox = createCombobox({
  input: grinder,
  getOptions: () => gearOptions("grinders"),
  label: "grinders",
});

// When the grinder has a scale, say what it is and let the field step by it
const grindHint = document.getElementById("grindHint");
const updateGrindHint = () => {
  const profile = gear.find(gearStore, "grinders", grinder.value);
  const scale = profile?.scale ?? null;
  grindHint.textContent = scale ? `${profile.name}: ${gear.describeScale(scale)}` : "";
  grindHint.hidden = !scale;
  grindSize.min = scale ? scale.min : 0;
  grindSize.max = scale ? scale.max : 100;
  grindSize.step = scale ? scale.step : "any";
};
grinder.addEventListener("input", updateGrindHint);
grinder.addEventListener("change", updateGrindHint);
// A profile added or edited on the Gear tab shows up in the form straight away
document.addEventListener("gearchange", () => {
  machineBox.refresh();
  grinderBox.refresh();
  updateGrindHint();
});
document.addEventListener("beanschange", () => {
  roasteryBox.refresh();
  beanBox.refresh();
});

// Wait for an added item to finish storing, retrying once if it failed
const ensureStored = async (item) => {
  if (!item.blob) return; // restored from a draft, so already stored
  try {
    await (item.saved ??= storeMedia(item));
  } catch {
    item.saved = storeMedia(item);
    await item.saved;
  }
};

const DRAFT_TEXT_FIELDS = [
  "roastery",
  "bean",
  "roastLevel",
  "machine",
  "grinder",
  "grindSize",
  "doseIn",
  "doseOut",
  "observations",
];

// Keep the unfinished form so a refresh or closed tab doesn't lose it
const saveDraft = () => {
  const draft = {
    tasteNotes: tastingNotes.getTags(),
    rating: shotRating.get(),
    media: mainMedia.getItems().map(toMediaRef),
  };
  DRAFT_TEXT_FIELDS.forEach((key) => {
    draft[key] = formFields[key].value;
  });
  // Mid-shot times are meaningless after a reload, so only keep a stopped time
  if (!timerState.isRunning && parseTime(extractionTimeDisplay.value)) {
    draft.extractionTime = extractionTimeDisplay.value;
  }

  // Carried-over values don't count, like the pre-filled roastery, bean and gear
  const hasContent =
    draft.media.length > 0 ||
    draft.rating !== null ||
    draft.tasteNotes.join() !== carriedNotes.join() ||
    draft.extractionTime ||
    ["grindSize", "doseIn", "doseOut", "observations"].some(
      (key) => draft[key].trim() !== ""
    );

  if (hasContent) {
    writeStorage("draft", draft);
  } else {
    clearDraft();
  }
};

// The draft's photos and videos stay stored: a saved brew now points at them
const clearDraft = () => {
  try {
    localStorage.removeItem("draft");
  } catch {
    // Storage unavailable: nothing to clear
  }
};

// Returns true if a draft was put back into the form
const restoreDraft = () => {
  const draft = readStorage("draft", null);
  if (!draft || typeof draft !== "object") return false;

  DRAFT_TEXT_FIELDS.forEach((key) => {
    if (typeof draft[key] === "string" && draft[key] !== "") {
      formFields[key].value = draft[key];
    }
  });
  // A draft saved before the split holds a single "brand", which was the roastery
  if (
    typeof draft.brand === "string" &&
    draft.brand !== "" &&
    !(typeof draft.roastery === "string" && draft.roastery !== "")
  ) {
    roastery.value = draft.brand;
  }
  if (!ROAST_LEVELS.includes(roastLevel.value)) roastLevel.value = "";
  const draftMs =
    typeof draft.extractionTime === "string"
      ? parseTime(draft.extractionTime)
      : null;
  if (draftMs !== null) extractionTimeDisplay.value = dateToStr(draftMs);
  if (Array.isArray(draft.tasteNotes)) tastingNotes.set(draft.tasteNotes);
  if (isRating(draft.rating)) shotRating.set(draft.rating);
  if (Array.isArray(draft.media)) {
    mainMedia.setItems(readMediaRefs(draft.media));
  } else if (draft.hasPhoto === true) {
    mainMedia.setItems([{ key: DRAFT_PHOTO_KEY, type: "photo" }]);
  }

  updateRatioPreview();
  updateGrindHint();
  return true;
};

form.addEventListener("input", saveDraft);
form.addEventListener("change", saveDraft);

// -------------------- SAVE --------------------

// Fill the roastery/bean/roast/machine/grinder fields and tasting notes from the last brew
const applyPreferences = (preferences) => {
  if (!preferences || typeof preferences !== "object") return;

  // Values remembered before the split hold a single "brand", the roastery
  const remembered =
    typeof preferences.roastery !== "string" && typeof preferences.brand === "string"
      ? { ...preferences, roastery: preferences.brand }
      : preferences;

  // Only fill in what is still saved, so a roastery, bean, machine or grinder you
  // deleted isn't put back in the form
  const stillSaved = {
    roastery: (name) => beans.findRoastery(beansStore, name) !== null,
    bean: (name) => name === "" || beans.hasBean(beansStore, remembered.roastery, name),
    machine: (name) => gear.find(gearStore, "machines", name) !== null,
    grinder: (name) => gear.find(gearStore, "grinders", name) !== null,
  };
  ["roastery", "bean", "machine", "grinder"].forEach((key) => {
    if (typeof remembered[key] === "string" && stillSaved[key](remembered[key])) {
      formFields[key].value = remembered[key];
    }
  });
  if (ROAST_LEVELS.includes(preferences.roastLevel)) {
    roastLevel.value = preferences.roastLevel;
  }
  if (Array.isArray(preferences.tasteNotes)) {
    tastingNotes.set(preferences.tasteNotes);
    carriedNotes = tastingNotes.getTags();
  }
  updateGrindHint();
};

// -------------------- BEANS & GEAR SUMMARY --------------------

// Most shots reuse the same beans and gear. Once the roastery, machine and
// grinder are filled in (from your last brew or a restored draft), the section
// folds into a one-line summary with a Change button, so the form opens at The Shot.
const setupFields = document.getElementById("setupFields");
const setupSummary = document.getElementById("setupSummary");
const setupSummaryBean = document.getElementById("setupSummaryBean");
const setupSummaryGear = document.getElementById("setupSummaryGear");
const setupChange = document.getElementById("setupChange");
const SETUP_FIELDS = ["roastery", "bean", "roastLevel", "machine", "grinder"];

const setSetupFolded = (folded) => {
  setupSummary.hidden = !folded;
  setupFields.hidden = folded;
};

const foldSetupIfFilled = () => {
  const filled = [roastery, machine, grinder].every((input) => input.value.trim() !== "");
  if (filled) {
    setupSummaryBean.textContent = [roastery.value, bean.value, roastLevel.value]
      .map((value) => value.trim())
      .filter(Boolean)
      .join(" · ");
    setupSummaryGear.textContent = `${machine.value.trim()} · ${grinder.value.trim()}`;
  }
  setSetupFolded(filled);
};

setupChange.addEventListener("click", () => {
  setSetupFolded(false);
  roastery.focus();
});

// Reset form inputs, tags and timer
const resetForm = () => {
  form.reset();
  resetTimer();
  tastingNotes.clear();
  shotRating.set(null);
  mainMedia.clear();
  clearAllFieldErrors(form);
  updateRatioPreview();
  updateGrindHint();
};

// Handle form submit: validate, log, render
const saveButton = document.getElementById("saveButton");

const saveCoffeeLog = async (event) => {
  event.preventDefault();
  if (saveButton.disabled) return; // a save is already in progress
  if (timerState.isRunning) stopTimer();
  clearAllFieldErrors(form);

  const pendingTagError = tastingNotes.commitPending();

  const values = {
    roastery: roastery.value,
    bean: bean.value,
    roastLevel: roastLevel.value,
    machine: machine.value,
    grinder: grinder.value,
    grindSize: readNumber(grindSize),
    doseIn: readNumber(doseIn),
    extractionMs: parseTime(extractionTimeDisplay.value),
    doseOut: readNumber(doseOut),
    rating: shotRating.get(),
    tasteNotes: tastingNotes.getTags(),
    observations: observations.value,
  };

  const errors = validateBrew(values, grindScaleFor(values.grinder));
  if (pendingTagError && !errors.some(({ field }) => field === "tasteNotes")) {
    errors.push({ field: "tasteNotes", message: pendingTagError });
  }
  if (mainMedia.isBusy()) {
    errors.push({ field: "media", message: "Still processing your photos and videos. Try again in a moment." });
  }
  if (errors.length > 0) {
    // A problem with the beans or gear has to be visible to be fixed
    if (errors.some(({ field }) => SETUP_FIELDS.includes(field))) setSetupFolded(false);
    reportErrors(errors, (field) => formFields[field], statusArea);
    return;
  }

  // Make sure every photo and video is stored so the brew never points at a missing one
  const items = mainMedia.getItems();
  saveButton.disabled = true;
  try {
    await Promise.all(items.map(ensureStored));
  } catch {
    setStatus(statusArea, "error", "Couldn't save your photos and videos. Your browser's storage may be full.");
    return;
  } finally {
    saveButton.disabled = false;
  }

  // Create a new brew entry object and save it
  const coffeeBrew = {
    id: Date.now(),
    ...toBrewFields(values),
    media: items.map(toMediaRef),
  };
  brewLog.unshift(coffeeBrew);
  if (!persistBrewLog()) {
    // The photos and videos stay with the unsaved form
    brewLog.shift();
    return;
  }

  // Now there is data worth protecting from the browser clearing it
  safety.requestPersistentStorage();
  // Offer these names in the dropdowns next time
  rememberNames(coffeeBrew);

  // last used fields for loading in
  const lastUsed = {
    roastery: coffeeBrew.roastery,
    bean: coffeeBrew.bean,
    roastLevel: coffeeBrew.roastLevel,
    machine: coffeeBrew.machine,
    grinder: coffeeBrew.grinder,
    tasteNotes: coffeeBrew.tasteNotes,
  };
  writeStorage("lastUsed", lastUsed);

  // render card and clear form, display save message
  renderCoffeeCard();
  resetForm();
  applyPreferences(lastUsed);
  foldSetupIfFilled();
  clearDraft();
  setStatus(statusArea, "success", "Brew saved.");
  // The list lives on the Brews tab now, so point there
  const brewsLink = document.createElement("a");
  brewsLink.href = "#brews";
  brewsLink.textContent = "See it in Brews";
  statusArea.querySelector(".status")?.append(" ", brewsLink);
};

// -------------------- EXPORT / IMPORT --------------------

const EXPORT_APP_NAME = "espresso-plus-plus";
const BACKUP_MANIFEST = "brews.json";
// Older backups are a single JSON file with photos inside
const MAX_JSON_IMPORT_BYTES = 100 * 1024 * 1024;
const EXTENSIONS_BY_TYPE = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "video/mp4": "mp4",
  "video/quicktime": "mov",
  "video/webm": "webm",
  "video/x-m4v": "m4v",
};

const extensionFor = (mime) =>
  EXTENSIONS_BY_TYPE[mime] ??
  (mime.split("/")[1]?.replace(/[^a-z0-9]/gi, "") || "bin");

// Gather brews.json plus every photo and video as files for the backup zip
const collectBackupFiles = async () => {
  const files = [];
  const brews = [];

  for (const { media, ...brew } of brewLog) {
    const refs = [];
    for (const [index, item] of media.entries()) {
      const blob = await getMediaBlob(item.key).catch(() => null);
      if (!blob) continue;

      const mime = blob.type || (item.type === "photo" ? "image/jpeg" : "video/mp4");
      const path = `media/${brew.id}-${index + 1}`;
      const ref = { type: item.type, file: `${path}.${extensionFor(mime)}`, mime };
      files.push({ name: ref.file, blob });

      if (item.type === "video") {
        const poster = await getMediaBlob(posterKey(item.key)).catch(() => null);
        if (poster) {
          ref.poster = `${path}-poster.jpg`;
          files.push({ name: ref.poster, blob: poster });
        }
      }
      refs.push(ref);
    }
    brews.push({ ...brew, media: refs });
  }

  const manifest = {
    app: EXPORT_APP_NAME,
    // 4 split the old "brand" into roastery and bean; 5 added gear profiles;
    // 6 added the saved roasteries and beans
    version: 6,
    exportedAt: new Date().toISOString(),
    brews,
    gear: gearStore,
    beans: beansStore,
  };
  files.unshift({
    name: BACKUP_MANIFEST,
    blob: new Blob([JSON.stringify(manifest, null, 2)], {
      type: "application/json",
    }),
  });
  return { files, brews };
};

const downloadBlob = (blob, filename) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  // Give the browser time to start a large download before letting go of it
  setTimeout(() => URL.revokeObjectURL(url), 60000);
};

// Phones and tablets hand a file to the share sheet (Save to Files, Drive, ...);
// everything else downloads it. Resolves "done", "cancelled" or "needs-tap".
const deliverFile = async (blob, filename, { title, retry = false } = {}) => {
  // Browsers match the type exactly, so drop any ";charset=..." from it
  const file = new File([blob], filename, { type: blob.type.split(";")[0] });
  const canShare =
    isMobileDevice &&
    typeof navigator.share === "function" &&
    typeof navigator.canShare === "function" &&
    navigator.canShare({ files: [file] });

  if (!canShare) {
    downloadBlob(blob, filename);
    return "done";
  }

  try {
    await navigator.share({ files: [file], title });
    return "done";
  } catch (error) {
    if (error?.name === "AbortError") return "cancelled";
    // Browsers want a fresh tap when making the file took a while
    if (error?.name === "NotAllowedError" && !retry) return "needs-tap";
    downloadBlob(blob, filename);
    return "done";
  }
};

// The share sheet needs a tap of its own when the file took a while to make
const offerSave = (blob, filename, { title, message, buttonLabel, onDone }) => {
  clearStatus(libraryStatus);

  const note = document.createElement("div");
  note.className = "status status-info backup-ready";
  const text = document.createElement("span");
  text.textContent = message;
  const save = document.createElement("button");
  save.type = "button";
  save.className = "library-btn";
  save.textContent = buttonLabel;

  save.addEventListener("click", async () => {
    save.disabled = true;
    const outcome = await deliverFile(blob, filename, { title, retry: true });
    if (outcome === "cancelled") {
      save.disabled = false;
      return;
    }
    onDone();
  });

  note.append(text, save);
  libraryStatus.appendChild(note);
  // The tap may have come from a brew card far below this message
  libraryStatus.scrollIntoView({ block: "nearest" });
};

// Send a file out, offering a button for the fresh tap if the browser wants one
const sendFile = async (blob, filename, { title, readyMessage, buttonLabel, onDone }) => {
  const outcome = await deliverFile(blob, filename, { title });
  if (outcome === "cancelled") {
    clearStatus(libraryStatus);
  } else if (outcome === "needs-tap") {
    offerSave(blob, filename, { title, message: readyMessage, buttonLabel, onDone });
  } else {
    onDone();
  }
};

// -------------------- BACKUP REMINDER --------------------

const backupBanner = document.getElementById("backupBanner");
const backupMessage = document.getElementById("backupMessage");
const backupNowButton = document.getElementById("backupNow");
const backupLaterButton = document.getElementById("backupLater");

const BACKUP_REMIND_AFTER = 10; // unbacked brews before the first nudge
const BACKUP_SNOOZE_BREWS = 5; // more brews before "Later" nudges again

// A brew's id is when it was created, so anything newer than the last export
// is not in any backup yet
const readBackupState = () => {
  const saved = readStorage("backup", null);
  return {
    lastExportAt: Number.isFinite(saved?.lastExportAt) ? saved.lastExportAt : 0,
    remindAt:
      Number.isFinite(saved?.remindAt) && saved.remindAt > 0
        ? saved.remindAt
        : BACKUP_REMIND_AFTER,
  };
};

const countUnbackedBrews = () => {
  const { lastExportAt } = readBackupState();
  return brewLog.filter((brew) => brew.id > lastExportAt).length;
};

const markBackedUp = (at) => {
  writeStorage("backup", { lastExportAt: at, remindAt: BACKUP_REMIND_AFTER });
};

const updateBackupBanner = () => {
  const unbacked = countUnbackedBrews();
  const show = unbacked > 0 && unbacked >= readBackupState().remindAt;
  backupBanner.hidden = !show;
  if (show) {
    backupMessage.textContent = `${unbacked} brews aren't backed up yet.`;
  }
};

const finishBackup = (brews, startedAt) => {
  // Brews saved while the zip was being built stay "not backed up"
  markBackedUp(startedAt);
  updateBackupBanner();

  const media = brews.flatMap((brew) => brew.media);
  let message = `Backed up ${brews.length} brew${brews.length === 1 ? "" : "s"}`;
  if (media.length > 0) message += ` with ${formatMediaCount(media)}`;
  setStatus(libraryStatus, "success", `${message}.`);
};

const exportBrews = async () => {
  if (brewLog.length === 0) {
    setStatus(libraryStatus, "error", "No brews to back up yet.");
    return;
  }

  exportButton.disabled = true;
  backupNowButton.disabled = true;
  const startedAt = Date.now();
  setStatus(libraryStatus, "info", "Preparing your backup…");
  try {
    const { files, brews } = await collectBackupFiles();
    const zip = await createZip(files);
    const filename = `espresso-brews-${new Date().toISOString().slice(0, 10)}.zip`;

    await sendFile(zip, filename, {
      title: "Espresso++ backup",
      readyMessage: "Your backup is ready.",
      buttonLabel: "Save backup",
      onDone: () => finishBackup(brews, startedAt),
    });
  } catch {
    setStatus(libraryStatus, "error", "Couldn't create the backup. It may be too large.");
  } finally {
    exportButton.disabled = false;
    backupNowButton.disabled = false;
  }
};

// -------------------- CSV EXPORT --------------------

// A spreadsheet-friendly list of brews. Not a backup: no photos, and it can't
// be imported back, so it never counts towards the backup reminder.
const exportCsv = async (brews, { selectedOnly = false } = {}) => {
  if (brews.length === 0) {
    setStatus(libraryStatus, "error", "No brews to download yet.");
    return;
  }

  const csv = createBrewsCsv(brews);
  const today = new Date().toISOString().slice(0, 10);
  const filename = `espresso-brews${selectedOnly ? "-selected" : ""}-${today}.csv`;
  const count = `${brews.length} brew${brews.length === 1 ? "" : "s"}`;

  try {
    await sendFile(csv, filename, {
      title: "Espresso++ brews",
      readyMessage: "Your spreadsheet is ready.",
      buttonLabel: "Save CSV",
      onDone: () => setStatus(libraryStatus, "success", `Saved ${count} as a CSV file.`),
    });
  } catch {
    setStatus(libraryStatus, "error", "Couldn't create the CSV file.");
  }
};

// -------------------- SHARE CARD --------------------

const toCardData = (brew) => {
  const seconds = parseTime(brew.extractionTime || "");
  const gear = [
    brew.machine,
    brew.grinder,
    brew.grindSize != null && brew.grindSize !== "" && `Grind ${brew.grindSize}`,
  ].filter(Boolean);

  return {
    title: brewTitle(brew) || "Untitled brew",
    // With only a roastery, it is already the title
    roastery: brew.bean ? brew.roastery : "",
    rating: isRating(brew.rating) ? brew.rating : null,
    stats: [
      { label: "Dose", value: formatGrams(brew.doseIn) },
      { label: "Yield", value: formatGrams(brew.doseOut) },
      { label: "Ratio", value: formatRatio(brew.doseIn, brew.doseOut) },
      { label: "Time", value: seconds === null ? "—" : formatSeconds(seconds / 1000) },
    ],
    gear: gear.join(" · "),
    notes: brew.tasteNotes,
    dateText: new Date(brew.id).toLocaleDateString(undefined, { dateStyle: "long" }),
  };
};

// Letters and digits only, for a file name
const fileSlug = (text) =>
  text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);

const shareBrewCard = async (brew, button) => {
  button.disabled = true;
  setStatus(libraryStatus, "info", "Making your picture…");
  libraryStatus.scrollIntoView({ block: "nearest" });
  try {
    // The first photo, or a video's still. Without one the card draws the cup.
    const first = brew.media[0];
    const photo = first ? await getMediaBlob(thumbnailKey(first)).catch(() => null) : null;
    const image = await createShareCard(toCardData(brew), photo ?? null);

    const date = new Date(brew.id).toISOString().slice(0, 10);
    const filename = `espresso-${fileSlug(brewTitle(brew)) || "brew"}-${date}.png`;
    await sendFile(image, filename, {
      title: brewTitle(brew) || "Espresso++ brew",
      readyMessage: "Your picture is ready.",
      buttonLabel: "Share picture",
      onDone: () => setStatus(libraryStatus, "success", "Made a picture of your brew."),
    });
  } catch {
    setStatus(libraryStatus, "error", "Couldn't make the picture.");
  } finally {
    button.disabled = false;
    libraryStatus.scrollIntoView({ block: "nearest" });
  }
};

// -------------------- COMPARE --------------------

const openComparison = () => {
  const picked = brewLog.filter((brew) => selectedIds.has(brew.id));
  if (picked.length !== 2) return;

  // Oldest first, so the table reads as "what changed since"
  const [older, newer] = picked.sort((a, b) => a.id - b.id);
  compareBody.replaceChildren(
    comparison.render(older, newer, {
      formatDate: formatBrewDate,
      getThumbnailUrl: (brew) =>
        brew.media[0] ? loadMediaUrl(thumbnailKey(brew.media[0])) : null,
    })
  );
  compareBody.scrollTop = 0;
  compareDialog.showModal();
};

// Run an imported entry through the same checks as the form; null if unusable
const normalizeImportedBrew = (raw) => {
  if (!raw || typeof raw !== "object" || !Number.isFinite(raw.id)) return null;

  const tasteNotes = Array.isArray(raw.tasteNotes)
    ? raw.tasteNotes.map((note) => normalizeTag(String(note)))
    : [];
  const values = {
    // Backups from before the split hold a single "brand", which was the roastery
    roastery: String(raw.roastery ?? raw.brand ?? ""),
    bean: String(raw.bean ?? ""),
    roastLevel: raw.roastLevel,
    machine: String(raw.machine ?? ""),
    grinder: String(raw.grinder ?? ""),
    grindSize: raw.grindSize,
    doseIn: raw.doseIn,
    extractionMs: parseTime(String(raw.extractionTime ?? "")),
    doseOut: raw.doseOut,
    rating: raw.rating ?? null,
    tasteNotes,
    observations: String(raw.observations ?? ""),
  };

  if (validateBrew(values).length > 0) return null;
  return { id: raw.id, ...toBrewFields(values), media: [] };
};

// One photo or video listed in a zip backup, ready to store; null if it can't be used
const readBackupMedia = (ref, files) => {
  if (!ref || typeof ref !== "object") return null;
  const file = files.get(ref.file);
  if (!file) return null;

  if (
    ref.type === "photo" &&
    PHOTO_TYPES.includes(ref.mime) &&
    file.size <= MAX_STORED_PHOTO_BYTES
  ) {
    return {
      key: newMediaKey(),
      type: "photo",
      blob: new Blob([file], { type: ref.mime }),
    };
  }

  if (
    ref.type === "video" &&
    VIDEO_TYPE.test(ref.mime) &&
    file.size <= MAX_VIDEO_BYTES
  ) {
    const poster = files.get(ref.poster);
    return {
      key: newMediaKey(),
      type: "video",
      blob: new Blob([file], { type: ref.mime }),
      poster:
        poster && poster.size <= MAX_STORED_PHOTO_BYTES
          ? new Blob([poster], { type: "image/jpeg" })
          : null,
    };
  }
  return null;
};

// The photos and videos an imported entry brings with it
const importedMedia = async (entry, files) => {
  if (Array.isArray(entry.media)) {
    return entry.media
      .slice(0, MAX_MEDIA)
      .map((ref) => readBackupMedia(ref, files))
      .filter(Boolean);
  }
  // Older JSON backups held at most one photo, as a data URL
  const photo = await dataUrlToPhoto(entry.photo);
  return photo ? [{ key: newMediaKey(), type: "photo", blob: photo }] : [];
};

const importBrews = async (file) => {
  const zipped = await isZip(file).catch(() => false);
  if (!zipped && file.size > MAX_JSON_IMPORT_BYTES) {
    setStatus(libraryStatus, "error", "That file is too large to be an Espresso++ backup.");
    return;
  }

  let entries;
  let incomingGear = gear.empty();
  let incomingBeans = beans.empty();
  let files = new Map();
  try {
    let data;
    if (zipped) {
      files = await readZip(file);
      const manifest = files.get(BACKUP_MANIFEST);
      if (!manifest || manifest.size > MAX_JSON_IMPORT_BYTES) {
        throw new Error("No brews.json");
      }
      data = JSON.parse(await manifest.text());
    } else {
      data = JSON.parse(await file.text());
    }
    entries = Array.isArray(data) ? data : data?.brews;
    if (!Array.isArray(entries)) throw new Error("No brews array");
    // Backups from before the saved lists simply don't have them
    if (!Array.isArray(data)) {
      incomingGear = gear.normalize(data.gear);
      incomingBeans = beans.normalize(data.beans);
    }
  } catch {
    setStatus(libraryStatus, "error", "That file isn't an Espresso++ backup.");
    return;
  }

  const existingIds = new Set(brewLog.map((brew) => brew.id));
  const added = [];
  const sourceFor = new Map();
  let invalid = 0;

  entries.forEach((entry) => {
    const brew = normalizeImportedBrew(entry);
    if (!brew) {
      invalid++;
    } else if (!existingIds.has(brew.id)) {
      existingIds.add(brew.id);
      added.push(brew);
      sourceFor.set(brew.id, entry);
    }
  });

  // Saved items you don't have yet; the ones you do have are never changed
  const gearMerge = gear.merge(gearStore, incomingGear);
  const beansMerge = beans.merge(beansStore, incomingBeans);
  const savedAdded = gearMerge.added + beansMerge.added;
  const savedText = `${savedAdded} saved item${savedAdded === 1 ? "" : "s"}`;
  const savedUpdate = (nextGear, nextBeans) => ({
    ...(nextGear !== gearStore && { gear: nextGear }),
    ...(nextBeans !== beansStore && { beans: nextBeans }),
  });

  if (added.length === 0 && savedAdded > 0) {
    if (commitSaved(savedUpdate(gearMerge.store, beansMerge.store))) {
      let message = `Restored ${savedText}. No new brews.`;
      if (invalid > 0) message += ` Skipped ${invalid} that ${invalid === 1 ? "wasn't" : "weren't"} valid.`;
      setStatus(libraryStatus, "success", message);
    } else {
      setStatus(libraryStatus, "error", "Couldn't save to this browser's storage. It may be full or disabled.");
    }
    return;
  }

  if (added.length === 0) {
    const reason = invalid > 0
      ? "That file has no valid brews to restore."
      : "Nothing new to restore. Those brews are already saved.";
    setStatus(libraryStatus, "error", reason);
    return;
  }

  // Store photos and videos first; any that can't be stored are left off their brew
  importButton.disabled = true;
  setStatus(libraryStatus, "info", "Restoring…");
  const stored = [];
  for (const brew of added) {
    for (const item of await importedMedia(sourceFor.get(brew.id), files)) {
      try {
        await storeMedia(item);
        stored.push(item);
        brew.media.push(toMediaRef(item));
      } catch {
        // Storage full: import the brew without it
      }
    }
  }
  importButton.disabled = false;

  // Restoring a backup shouldn't trigger "not backed up" for brews that came
  // from one. If everything was backed up before, it still is afterwards.
  const everythingBackedUp = countUnbackedBrews() === 0;

  const previous = brewLog;
  brewLog = [...brewLog, ...added].sort((a, b) => b.id - a.id);
  if (!persistBrewLog(libraryStatus)) {
    brewLog = previous;
    deleteMedia(stored);
    return;
  }

  if (everythingBackedUp) markBackedUp(Date.now());
  // The brews are in. Their names go on your saved lists along with whatever
  // lists came in the backup; that part is a bonus if storage runs short.
  let nextGear = gearMerge.store;
  let nextBeans = beansMerge.store;
  added.forEach((brew) => {
    nextBeans = beans.ensure(nextBeans, brew.roastery, brew.bean);
    nextGear = gear.ensure(gear.ensure(nextGear, "machines", brew.machine), "grinders", brew.grinder);
  });
  const update = savedUpdate(nextGear, nextBeans);
  const listsSaved = Object.keys(update).length === 0 || commitSaved(update);
  renderCoffeeCard();
  let message = `Restored ${added.length} brew${added.length === 1 ? "" : "s"}`;
  if (stored.length > 0) message += ` with ${formatMediaCount(stored)}`;
  if (savedAdded > 0 && listsSaved) message += ` and ${savedText}`;
  message += ".";
  if (!listsSaved) message += " Your saved lists couldn't be updated.";
  if (invalid > 0) {
    message += ` Skipped ${invalid} that ${invalid === 1 ? "wasn't" : "weren't"} valid.`;
  }
  setStatus(libraryStatus, "success", message);
};

exportButton.addEventListener("click", exportBrews);
csvButton.addEventListener("click", () => exportCsv(brewLog));
bulkCsvButton.addEventListener("click", () =>
  exportCsv(
    brewLog.filter((brew) => selectedIds.has(brew.id)),
    { selectedOnly: true }
  )
);
bulkCompareButton.addEventListener("click", openComparison);
compareClose.addEventListener("click", () => compareDialog.close());
// A tap on the dimmed area behind the card closes it too
compareDialog.addEventListener("click", (event) => {
  if (event.target === compareDialog) compareDialog.close();
});
backupNowButton.addEventListener("click", exportBrews);
backupLaterButton.addEventListener("click", () => {
  const { lastExportAt } = readBackupState();
  writeStorage("backup", {
    lastExportAt,
    remindAt: countUnbackedBrews() + BACKUP_SNOOZE_BREWS,
  });
  updateBackupBanner();
});
importButton.addEventListener("click", () => importFile.click());

// -------------------- DATA MENU --------------------

// Back up, Restore and Download CSV sit behind one Data button. It's a
// disclosure: the button shows and hides them, and Tab moves through them.
const dataMenu = document.getElementById("dataMenu");
const dataMenuButton = document.getElementById("dataMenuButton");
const dataMenuWrap = dataMenuButton.parentElement;

const setDataMenuOpen = (open) => {
  dataMenu.hidden = !open;
  dataMenuButton.setAttribute("aria-expanded", String(open));
};

dataMenuButton.addEventListener("click", () => setDataMenuOpen(dataMenu.hidden));

// Picking an item closes the menu after the item has started; focus goes
// back to Data so it isn't lost with the hidden item
dataMenu.addEventListener("click", (event) => {
  if (!event.target.closest("button")) return;
  setDataMenuOpen(false);
  dataMenuButton.focus();
});

dataMenuWrap.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || dataMenu.hidden) return;
  event.preventDefault();
  setDataMenuOpen(false);
  dataMenuButton.focus();
});

// A tap anywhere else, or tabbing past the last item, closes it. pointerdown
// rather than click: iOS Safari sends no click for taps on plain text.
document.addEventListener("pointerdown", (event) => {
  if (!dataMenu.hidden && !dataMenuWrap.contains(event.target)) setDataMenuOpen(false);
});
dataMenuWrap.addEventListener("focusout", (event) => {
  if (event.relatedTarget && !dataMenuWrap.contains(event.relatedTarget)) setDataMenuOpen(false);
});
// Cards say "Today" and "Yesterday", which go stale if the app stays open
// past midnight. Redraw once the day changes, but not over an open edit form
// or under someone's focus: then wait for the next check.
const refreshDatesIfNewDay = () => {
  if (document.hidden || renderedDay === new Date().toDateString()) return;
  if (editingCard || brewLogContainer.contains(document.activeElement)) return;
  renderCoffeeCard();
};
document.addEventListener("visibilitychange", refreshDatesIfNewDay);
setInterval(refreshDatesIfNewDay, 60 * 1000);

importFile.addEventListener("change", async () => {
  const [file] = importFile.files;
  if (file) await importBrews(file);
  // Clear so picking the same file again still fires "change"
  importFile.value = "";
});

// -------------------- LOAD --------------------

// load from local storage, skipping anything that isn't a usable brew
const loadSavedBrewsFromLocalStorage = () => {
  const stored = readStorage("brewLog", []);
  gearStore = gear.normalize(readStorage("gear", null));
  beansStore = beans.normalize(readStorage("beans", null));

  brewLog = (Array.isArray(stored) ? stored : [])
    .filter(
      (brew) => brew && typeof brew === "object" && Number.isFinite(brew.id)
    )
    .map(({ hasPhoto, brand, ...brew }) => ({
      ...brew,
      // Older versions had a single "brand", which was the roastery
      roastery:
        typeof brew.roastery === "string" ? brew.roastery : String(brand ?? ""),
      bean: typeof brew.bean === "string" ? brew.bean : "",
      tasteNotes: Array.isArray(brew.tasteNotes)
        ? brew.tasteNotes.filter((note) => typeof note === "string")
        : [],
      rating: isRating(brew.rating) ? brew.rating : null,
      // Older versions kept a single photo under the brew's id
      media: Array.isArray(brew.media)
        ? readMediaRefs(brew.media)
        : hasPhoto === true
          ? [{ key: brew.id, type: "photo" }]
          : [],
    }));

  // The first time the saved lists exist, fill them from the brews you already
  // have so nothing vanishes from your dropdowns. After that they are yours to
  // edit, and a name you delete stays deleted.
  if (!beansStore.seeded) {
    beansStore = beans.fromBrews(brewLog);
    gearStore = gear.fromBrews(gearStore, brewLog);
    writeStorage("beans", beansStore);
    writeStorage("gear", gearStore);
  }

  // The old collapsible filter panel's open state isn't needed any more
  try {
    localStorage.removeItem("filtersOpen");
  } catch {}

  // Put back the filters from last visit, keeping only tags that still validate
  const savedFilters = readSavedFilters();
  if (savedFilters) {
    showFilters(savedFilters);
    activeFilters = { ...savedFilters, tags: filterTastingNotes.getTags() };
  }

  renderCoffeeCard();
  applyPreferences(readStorage("lastUsed", null));
  if (restoreDraft()) {
    setStatus(statusArea, "success", "Picked up where you left off.");
  }
  foldSetupIfFilled();
};

// Load brews from local storage
loadSavedBrewsFromLocalStorage();

// Attach event listeners
startStopTimer.addEventListener("click", () => {
  if (timerState.isRunning) {
    stopTimer();
    saveDraft();
  } else {
    startTimer();
  }
});
clearTimer.addEventListener("click", () => {
  resetTimer();
  saveDraft();
});
form.addEventListener("submit", saveCoffeeLog);
