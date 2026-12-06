// The Saved tab (your beans, grinders and machines) and the "maintenance due"
// banner on the Log tab.
//
// Loaded after app.js, whose `brewLog`, `gearStore`, `commitSaved` and form
// helpers it uses, after saved-beans.js, which draws the Beans section, and
// before insights.js, which tells it when its tab is shown. The sums behind it
// (what is due, what a scale allows, renaming) live in gear.js and beans.js.
// Everything is built with textContent, never innerHTML, so names can't inject
// markup.

const savedPage = (() => {
  const GROUPS = [
    { kind: "grinders", title: "Grinders", singular: "grinder", field: "grinder" },
    { kind: "machines", title: "Machines", singular: "machine", field: "machine" },
  ];

  const view = document.getElementById("savedView");
  const content = document.getElementById("savedContent");
  const status = document.getElementById("savedStatus");

  const banner = document.getElementById("gearBanner");
  const bannerMessage = document.getElementById("gearBannerMessage");
  const bannerDone = document.getElementById("gearBannerDone");
  const bannerView = document.getElementById("gearBannerView");
  const bannerLater = document.getElementById("gearBannerLater");

  const STORAGE_ERROR = "Couldn't save to this browser's storage. It may be full or disabled.";

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  };

  // The machine or grinder being edited, or null
  let editing = null; // { kind, key }

  const isOpen = () => !view.hidden;
  const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;
  const formatDay = (ms) =>
    new Date(ms).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

  // -------------------- THE LIST --------------------

  // Everything you have saved, most recently used first, with its brew count
  const entriesFor = ({ kind }) =>
    gearOptions(kind).map((name) => ({
      key: gear.keyOf(name),
      name,
      profile: gear.find(gearStore, kind, name),
      brewCount: gear.countBrews(brewLog, kind, name),
    }));

  const focusEdit = (kind, key) => {
    [...content.querySelectorAll("[data-edit]")]
      .find((button) => button.dataset.edit === `${kind}:${key}`)
      ?.focus();
  };

  const markDone = (kind, name, task) => {
    const next = gear.markDone(gearStore, kind, name, task.id, Date.now());
    if (persistGear(next)) setStatus(status, "success", `${task.label} for ${name} marked done.`);
    else setStatus(status, "error", STORAGE_ERROR);
  };

  const taskItem = (kind, name, task) => {
    const state = gear.taskState(task, brewLog, kind, name, Date.now());
    const item = el("li", `gear-task${state.due ? " is-due" : ""}`);

    const top = el("div", "gear-task-top");
    top.append(el("span", "gear-task-label", task.label), el("span", "gear-task-rule", gear.describeTask(task)));

    const row = el("div", "gear-task-row");
    const text = el("span", "gear-task-text");
    // "4 of 3 shots" needs the badge to say it is due; "Overdue by 3 days" already does
    if (state.due && task.unit === "shots") text.append(el("span", "gear-due-badge", "Due"), " ");
    text.append(`${state.text} · since ${formatDay(task.doneAt)}`);

    const done = el("button", "library-btn gear-done", "Done");
    done.type = "button";
    done.setAttribute("aria-label", `Mark ${task.label} for ${name} as done`);
    done.addEventListener("click", () => markDone(kind, name, task));
    row.append(text, done);

    const bar = el("div", "gear-progress");
    bar.setAttribute("aria-hidden", "true");
    const fill = el("span");
    fill.style.width = `${Math.round(state.progress * 100)}%`;
    bar.append(fill);

    item.append(top, row, bar);
    return item;
  };

  const deleteEntry = (group, entry) => {
    const extras =
      entry.profile.scale || entry.profile.tasks.length > 0 ? " Its scale and reminders go too." : "";
    const keeps =
      entry.brewCount > 0
        ? ` Your ${plural(entry.brewCount, "brew")} ${entry.brewCount === 1 ? "keeps" : "keep"} the name.`
        : "";
    showConfirm(`Delete ${entry.name} from your saved ${group.kind}?${extras}${keeps}`, (confirmed) => {
      if (!confirmed) return;
      if (persistGear(gear.removeProfile(gearStore, group.kind, entry.name))) {
        setStatus(status, "success", `Deleted ${entry.name}.`);
      } else {
        setStatus(status, "error", STORAGE_ERROR);
      }
    });
  };

  const card = (group, entry) => {
    const { kind } = group;
    const tasks = entry.profile?.tasks ?? [];
    const due = tasks.some((task) => gear.taskState(task, brewLog, kind, entry.name, Date.now()).due);
    const item = el("li", `gear-card${due ? " has-due" : ""}`);

    const head = el("div", "gear-card-head");
    head.append(
      el("h4", "gear-name", entry.name),
      el("span", "gear-meta", entry.brewCount === 0 ? "No brews yet" : plural(entry.brewCount, "brew"))
    );
    item.append(head);

    if (kind === "grinders") {
      const scale = entry.profile?.scale;
      item.append(
        scale
          ? el("p", "gear-scale", `Grind scale: ${gear.describeScale(scale)}`)
          : el("p", "gear-scale none", "No grind scale set")
      );
    }

    if (tasks.length > 0) {
      const list = el("ul", "gear-tasks");
      tasks.forEach((task) => list.append(taskItem(kind, entry.name, task)));
      item.append(list);
    } else {
      item.append(el("p", "gear-none", "No reminders yet."));
    }

    const actions = el("div", "card-actions");
    const edit = createCardButton("Edit", "edit-btn");
    edit.dataset.edit = `${kind}:${entry.key}`;
    edit.setAttribute("aria-label", `Edit ${entry.name}`);
    edit.addEventListener("click", () => {
      editing = { kind, key: entry.key };
      render();
      content.querySelector(".gear-form input")?.focus();
    });
    const remove = createCardButton("Delete", "delete-btn");
    remove.setAttribute("aria-label", `Delete ${entry.name}`);
    remove.addEventListener("click", () => deleteEntry(group, entry));
    actions.append(edit, remove);
    item.append(actions);
    return item;
  };

  // A box to save a grinder or machine before you have logged a brew with it
  const addForm = (group) => {
    const form = el("form", "gear-add");
    form.noValidate = true;
    const label = el("label", "visually-hidden", `Add a ${group.singular}`);
    const input = el("input");
    input.type = "text";
    input.id = `gear-add-${group.kind}`;
    input.maxLength = gear.MAX_NAME;
    input.placeholder = `Add a ${group.singular}`;
    label.htmlFor = input.id;
    const add = el("button", "library-btn", "Add");
    add.type = "submit";
    form.append(label, input, add);

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const name = gear.cleanName(input.value);
      if (!name) {
        setStatus(status, "error", `Type the name of the ${group.singular} to add.`);
        input.focus();
        return;
      }
      // Already saved: just open it
      let existing = gear.find(gearStore, group.kind, name);
      if (!existing) {
        const next = gear.ensure(gearStore, group.kind, name);
        existing = gear.find(next, group.kind, name);
        if (!existing) {
          setStatus(status, "error", `You can keep up to 200 ${group.kind}.`);
          return;
        }
        if (!persistGear(next)) {
          setStatus(status, "error", STORAGE_ERROR);
          return;
        }
      }
      clearStatus(status);
      editing = { kind: group.kind, key: gear.keyOf(existing.name) };
      render();
      content.querySelector(".gear-form input")?.focus();
    });
    return form;
  };

  // -------------------- THE EDITOR --------------------

  let fieldCount = 0;
  const field = (labelText, input) => {
    const group = el("div", "input-group");
    const label = el("label", null, labelText);
    input.id ||= `gear-field-${++fieldCount}`;
    label.htmlFor = input.id;
    group.append(label, input);
    return group;
  };

  const numberInput = (value, { min, step = "any", inputMode = "decimal" } = {}) => {
    const input = el("input");
    input.type = "number";
    input.inputMode = inputMode;
    input.step = step;
    if (min != null) input.min = min;
    input.value = value ?? "";
    return input;
  };

  const selectInput = (options, value) => {
    const select = el("select");
    options.forEach((option) => select.add(new Option(option, option)));
    select.value = value;
    return select;
  };

  const taskRow = (task) => {
    const row = el("div", "gear-task-edit");
    row.dataset.id = task.id;
    if (Number.isFinite(task.doneAt)) row.dataset.doneAt = task.doneAt;
    if (task.snoozedAt != null) row.dataset.snoozedAt = task.snoozedAt;

    const label = el("input");
    label.type = "text";
    label.maxLength = gear.MAX_LABEL;
    label.value = task.label;
    label.dataset.part = "label";
    const every = numberInput(task.every, { min: 1, step: 1, inputMode: "numeric" });
    every.dataset.part = "every";
    const unit = selectInput(gear.TASK_UNITS, task.unit);
    unit.dataset.part = "unit";

    const remove = createCardButton("Remove", "delete-btn");
    remove.classList.add("gear-remove-task");
    remove.setAttribute("aria-label", `Remove the ${task.label || "new"} reminder`);
    remove.addEventListener("click", () => {
      const list = row.parentElement;
      row.remove();
      list.dispatchEvent(new Event("rowschange"));
      (list.querySelector("input") ?? list.closest("fieldset").querySelector(".gear-add-task"))?.focus();
    });

    row.append(field("Reminder", label), field("Every", every), field("Unit", unit), remove);
    return row;
  };

  const editor = (group, entry) => {
    const { kind } = group;
    const profile = entry.profile ?? { name: entry.name, scale: null, tasks: [] };

    const form = el("form", "gear-form");
    form.noValidate = true;
    const formStatus = el("div", "status-area");
    formStatus.setAttribute("role", "status");
    formStatus.setAttribute("aria-live", "polite");
    form.append(formStatus);

    // Name: changing it renames the brews that use it too
    const nameInput = el("input");
    nameInput.type = "text";
    nameInput.maxLength = gear.MAX_NAME;
    nameInput.value = profile.name;
    form.append(field("Name", nameInput));

    // Scale (grinders only)
    const scaleInputs = {};
    if (kind === "grinders") {
      const scale = profile.scale;
      scaleInputs.min = numberInput(scale?.min, { min: 0 });
      scaleInputs.max = numberInput(scale?.max, { min: 0 });
      scaleInputs.step = numberInput(scale?.step, { min: 0 });
      scaleInputs.unit = selectInput(gear.SCALE_UNITS, scale?.unit ?? "clicks");

      const set = el("fieldset", "gear-fieldset");
      set.append(
        el("legend", null, "Grind scale"),
        el("p", "field-hint", "The numbers on your grinder's dial, so the grind size field can check them. Leave the first three blank if it has no scale.")
      );
      const grid = el("div", "gear-scale-grid");
      grid.append(
        field("Lowest", scaleInputs.min),
        field("Highest", scaleInputs.max),
        field("Step", scaleInputs.step),
        field("Counts in", scaleInputs.unit)
      );
      set.append(grid);
      form.append(set);
    }

    // Reminders
    const tasksSet = el("fieldset", "gear-fieldset");
    tasksSet.append(el("legend", null, "Reminders"));
    const rows = el("div", "gear-task-rows");
    profile.tasks.forEach((task) => rows.append(taskRow(task)));
    const addTask = el("button", "library-btn gear-add-task", "Add reminder");
    addTask.type = "button";
    const syncAddTask = () => {
      addTask.disabled = rows.children.length >= gear.MAX_TASKS;
    };
    rows.addEventListener("rowschange", syncAddTask);
    addTask.addEventListener("click", () => {
      const tasks = [...rows.children].map((row) => ({ label: row.querySelector('[data-part="label"]').value }));
      const next = gear.nextTask(kind, tasks, Date.now());
      rows.append(taskRow(next));
      syncAddTask();
      rows.lastElementChild.querySelector("input").focus();
    });
    syncAddTask();
    tasksSet.append(
      el("p", "field-hint", `Counted in shots logged on this ${group.singular}, or in days, weeks or months.`),
      rows,
      addTask
    );
    form.append(tasksSet);

    const actions = el("div", "card-actions");
    const save = createCardButton("Save", "save-btn", "submit");
    const cancel = createCardButton("Cancel", "cancel-btn");
    actions.append(save, cancel);
    form.append(actions);

    cancel.addEventListener("click", () => {
      editing = null;
      render();
      focusEdit(kind, entry.key);
    });

    // Write the changes: the name (and its brews, if it changed), scale and reminders
    const apply = ({ newName, scale, tasks }) => {
      const source = gear.find(gearStore, kind, entry.name);
      const target =
        gear.keyOf(newName) !== gear.keyOf(entry.name) ? gear.find(gearStore, kind, newName) : null;
      const finalName = target ? target.name : newName;

      let nextGear = gearStore;
      let nextBrews;
      if (source && finalName !== source.name) {
        nextGear = gear.rename(nextGear, kind, entry.name, newName).store;
        const rewritten = gear.renameInBrews(brewLog, kind, entry.name, finalName);
        if (rewritten.count > 0) nextBrews = rewritten.brews;
      }
      // Merging into one you already have keeps that one's own scale and reminders
      if (!target) {
        const saved = gear.saveProfile(nextGear, kind, { name: finalName, scale, tasks });
        if (saved.error) {
          setStatus(formStatus, "error", saved.error);
          return;
        }
        nextGear = saved.store;
      }

      if (!commitSaved({ gear: nextGear, ...(nextBrews && { brews: nextBrews }) })) {
        setStatus(formStatus, "error", STORAGE_ERROR);
        return;
      }
      if (finalName !== entry.name) renameInLastUsed(group.field, entry.name, finalName);
      editing = null;
      render();
      if (nextBrews) renderCoffeeCard();
      setStatus(
        status,
        "success",
        target ? `Merged ${entry.name} into ${finalName}.` : `Saved ${finalName}.`
      );
      focusEdit(kind, gear.keyOf(finalName));
    };

    watchFieldErrors(form, formStatus);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      clearAllFieldErrors(form);

      const errors = [];
      const inputs = new Map();

      const newName = gear.cleanName(nameInput.value);
      if (!newName) {
        errors.push({ field: "name", message: `Give this ${group.singular} a name.` });
        inputs.set("name", nameInput);
      }

      let scale = null;
      if (kind === "grinders") {
        const parsed = gear.parseScale({
          min: scaleInputs.min.value,
          max: scaleInputs.max.value,
          step: scaleInputs.step.value,
          unit: scaleInputs.unit.value,
        });
        scale = parsed.scale;
        parsed.errors.forEach((error) => {
          errors.push(error);
          inputs.set(error.field, scaleInputs[error.field]);
        });
      }

      const rowEls = [...rows.children];
      const parsedTasks = gear.parseTasks(
        rowEls.map((row) => ({
          id: row.dataset.id,
          label: row.querySelector('[data-part="label"]').value,
          every: row.querySelector('[data-part="every"]').value,
          unit: row.querySelector('[data-part="unit"]').value,
          doneAt: row.dataset.doneAt ? Number(row.dataset.doneAt) : undefined,
          snoozedAt: row.dataset.snoozedAt ? Number(row.dataset.snoozedAt) : undefined,
        })),
        Date.now()
      );
      parsedTasks.errors.forEach((error) => {
        errors.push(error);
        const [index, part] = error.field.split("-");
        inputs.set(error.field, rowEls[Number(index)].querySelector(`[data-part="${part}"]`));
      });

      if (errors.length > 0) {
        reportErrors(errors, (name) => inputs.get(name), formStatus);
        return;
      }

      const change = { newName, scale, tasks: parsedTasks.tasks };
      if (newName === entry.name) {
        apply(change);
        return;
      }

      // A new name: say what it will do to the brews first
      const target = gear.keyOf(newName) !== gear.keyOf(entry.name) ? gear.find(gearStore, kind, newName) : null;
      const count = gear.countBrews(brewLog, kind, entry.name);
      if (target) {
        showConfirm(
          `${target.name} is already saved, so ${entry.name} will be merged into it.${count > 0 ? ` ${plural(count, "brew")} will move to ${target.name}.` : ""} ${target.name} keeps its own settings.`,
          (confirmed) => confirmed && apply(change)
        );
      } else if (count > 0) {
        showConfirm(
          `Rename ${entry.name} to ${newName}? This updates ${plural(count, "brew")}.`,
          (confirmed) => confirmed && apply(change)
        );
      } else {
        apply(change);
      }
    });

    return form;
  };

  // -------------------- DRAWING THE TAB --------------------

  const gearSection = (group) => {
    const section = el("section", "gear-group");
    const titleId = `gear-group-${group.kind}`;
    section.setAttribute("aria-labelledby", titleId);
    const title = el("h3", null, group.title);
    title.id = titleId;
    section.append(title);

    const entries = entriesFor(group);
    if (entries.length === 0) {
      section.append(
        el("p", "gear-none", `No ${group.kind} saved yet. Log a shot with a ${group.singular}, or add one below.`)
      );
    } else {
      const list = el("ul", "gear-list");
      entries.forEach((entry) => {
        const isEditing = editing?.kind === group.kind && editing.key === entry.key;
        const item = isEditing ? el("li", "gear-card is-editing") : card(group, entry);
        if (isEditing) {
          const head = el("div", "gear-card-head");
          head.append(el("h4", "gear-name", entry.name));
          item.append(head, editor(group, entry));
        }
        list.append(item);
      });
      section.append(list);
    }
    section.append(addForm(group));
    return section;
  };

  const render = () => {
    content.replaceChildren(savedBeans.render(render), ...GROUPS.map(gearSection));
  };

  // -------------------- THE BANNER ON THE LOG TAB --------------------

  let bannerTask = null; // the one due reminder, when exactly one is showing

  const updateBanner = () => {
    const due = gear
      .dueTasks(gearStore, brewLog, Date.now())
      .filter((row) => !gear.isSnoozed(row.task, brewLog));
    banner.hidden = due.length === 0;
    if (due.length === 0) {
      bannerTask = null;
      return;
    }
    const one = due.length === 1;
    bannerTask = one ? due[0] : null;
    bannerMessage.textContent = one
      ? `${due[0].task.label} for ${due[0].name} is due.`
      : `${due.length} maintenance reminders are due.`;
    bannerDone.hidden = !one;
    bannerView.hidden = one;
  };

  bannerDone.addEventListener("click", () => {
    if (!bannerTask) return;
    const { kind, name, task } = bannerTask;
    if (persistGear(gear.markDone(gearStore, kind, name, task.id, Date.now()))) {
      setStatus(statusArea, "success", `${task.label} for ${name} marked done.`);
    } else {
      setStatus(statusArea, "error", STORAGE_ERROR);
    }
  });

  bannerLater.addEventListener("click", () => {
    // Hidden until the next brew is logged
    if (!persistGear(gear.snoozeDue(gearStore, brewLog, Date.now()))) {
      setStatus(statusArea, "error", STORAGE_ERROR);
    }
  });

  // -------------------- KEEPING IT CURRENT --------------------

  const refresh = () => {
    updateBanner();
    if (isOpen() && !editing && !savedBeans.isEditing()) render();
  };

  document.addEventListener("gearchange", refresh);
  document.addEventListener("beanschange", refresh);
  document.addEventListener("brewlogchange", refresh);
  document.addEventListener("viewchange", (event) => {
    if (event.detail.name === "saved") {
      editing = null;
      savedBeans.stopEditing();
      clearStatus(status);
      render();
    }
    updateBanner();
  });
  // A tab left open for days should notice a reminder has come due
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") refresh();
  });

  updateBanner();

  return { updateBanner };
})();
