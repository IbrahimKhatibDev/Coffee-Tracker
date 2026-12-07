// The Beans list of the Saved tab: one box to add a roastery and bean, then a
// row per roastery. Tap a roastery to open it and see its beans listed under it;
// tap a bean to rename or delete it. Rename and Delete for the roastery itself
// sit at the bottom of its open row.
//
// Loaded after app.js, whose `brewLog`, `beansStore`, `commitSaved` and helpers
// it uses, and before saved-page.js, which puts the list on the page. The list
// logic (renaming, merging, counting brews) lives in beans.js. Everything is
// built with textContent, never innerHTML, so names can't inject markup.

const savedBeans = (() => {
  const STORAGE_ERROR = "Couldn't save to this browser's storage. It may be full or disabled.";

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  };

  const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;
  const brewsText = (count) => (count === 0 ? "No brews yet" : plural(count, "brew"));
  // "avg 4.3★ · best 5★", or a note when none of the brews has a rating yet
  const trim = (value) => String(Number(value.toFixed(1)));
  const ratingText = ({ rated, average, best }) =>
    rated === 0 ? "Not rated yet" : `avg ${trim(average)}★ · best ${best}★`;
  const ratingTitle = ({ rated }) =>
    rated === 0 ? "None of these brews has a rating" : `Based on ${plural(rated, "rated brew")}`;
  const statusEl = () => document.getElementById("savedStatus");

  let root = null;
  let redraw = () => {};
  // Roasteries that are opened out, by key
  const expanded = new Set();
  // The bean with its panel open, or the roastery being renamed:
  // { type: "bean", roastery, bean, renaming } or { type: "roastery", roastery, renaming: true }
  let open = null;
  // What is typed in the add box, kept so a redraw doesn't wipe it
  let draft = { roastery: "", bean: "" };

  const isEditing = () => open?.renaming === true;
  const reset = () => {
    open = null;
    expanded.clear();
  };

  const sameKey = (a, b) => beans.keyOf(a) === beans.keyOf(b);
  const isBeanOpen = (roastery, bean) =>
    open?.type === "bean" && sameKey(open.roastery, roastery) && sameKey(open.bean, bean);

  // The roastery's own spelling of a bean, when it has it
  const savedBeanName = (roastery, name) =>
    beans.findRoastery(beansStore, roastery)?.beans.find((bean) => sameKey(bean, name)) ?? null;

  // -------------------- FOCUS --------------------

  const roasteryFocus = (name) => `roastery:${beans.keyOf(name)}`;
  const beanFocus = (roastery, bean) => `bean:${beans.keyOf(roastery)}:${beans.keyOf(bean)}`;
  const focusTarget = (value) =>
    [...(root?.querySelectorAll("[data-focus]") ?? [])].find((node) => node.dataset.focus === value)?.focus();
  const focusRole = (role) => root?.querySelector(`[data-role="${role}"]`)?.focus();

  // A confirmation; saying no puts focus back where it was
  const ask = (message, onYes) => {
    const opener = document.activeElement;
    showConfirm(message, (confirmed) => {
      if (confirmed) onYes();
      else if (opener?.isConnected) opener.focus();
    });
  };

  // -------------------- ADDING --------------------

  // Saves a roastery, and a bean under it when one is typed.
  // Returns { ok, roastery, focus } where focus says which box to go to next.
  const addEntry = (rawRoastery, rawBean) => {
    const roastery = beans.cleanName(rawRoastery);
    const bean = beans.cleanName(rawBean);
    if (!roastery) {
      setStatus(statusEl(), "error", "Choose or type a roastery.");
      return { ok: false, focus: "roastery" };
    }

    const existing = beans.findRoastery(beansStore, roastery);
    const name = existing ? existing.name : roastery;

    if (!bean) {
      if (existing) {
        setStatus(statusEl(), "info", `${name} is already saved. Type a bean to add under it.`);
        return { ok: false, focus: "bean" };
      }
    } else {
      const known = existing && savedBeanName(name, bean);
      if (known) {
        setStatus(statusEl(), "info", `${known} is already saved under ${name}.`);
        return { ok: false, focus: "bean" };
      }
    }

    const next = beans.ensure(beansStore, roastery, bean);
    if (next === beansStore) {
      setStatus(
        statusEl(),
        "error",
        existing ? "You can keep up to 200 beans for a roastery." : "You can keep up to 200 roasteries."
      );
      return { ok: false, focus: bean ? "bean" : "roastery" };
    }
    if (!commitSaved({ beans: next })) {
      setStatus(statusEl(), "error", STORAGE_ERROR);
      return { ok: false, focus: bean ? "bean" : "roastery" };
    }
    setStatus(
      statusEl(),
      "success",
      bean ? `Saved ${bean} under ${name}.` : `Saved ${name}. Add its beans next.`
    );
    return { ok: true, roastery: name, focus: "bean" };
  };

  // -------------------- RENAMING --------------------

  const renameRoastery = (from, rawName) => {
    const name = beans.cleanName(rawName);
    if (!name) {
      setStatus(statusEl(), "error", "Give the roastery a name.");
      return;
    }
    if (name === from) {
      open = null;
      redraw();
      focusRole("rename-roastery");
      return;
    }

    const target = !sameKey(name, from) ? beans.findRoastery(beansStore, name) : null;
    const finalName = target ? target.name : name;
    const count = beans.countRoastery(brewLog, from);

    const apply = () => {
      const renamed = beans.renameRoastery(beansStore, from, name);
      const rewritten = beans.renameRoasteryInBrews(brewLog, from, finalName);
      const ok = commitSaved({
        beans: renamed.store,
        ...(rewritten.count > 0 && { brews: rewritten.brews }),
      });
      if (!ok) {
        setStatus(statusEl(), "error", STORAGE_ERROR);
        return;
      }
      renameInLastUsed("roastery", from, finalName);
      open = null;
      expanded.delete(beans.keyOf(from));
      expanded.add(beans.keyOf(finalName));
      redraw();
      if (rewritten.count > 0) renderCoffeeCard();
      setStatus(statusEl(), "success", target ? `Merged ${from} into ${finalName}.` : `Renamed to ${finalName}.`);
      focusTarget(roasteryFocus(finalName));
    };

    if (target) {
      ask(
        `${target.name} is already saved, so ${from} will be merged into it. Its beans${count > 0 ? ` and ${plural(count, "brew")}` : ""} will move to ${target.name}.`,
        apply
      );
    } else if (count > 0) {
      ask(`Rename ${from} to ${name}? This updates ${plural(count, "brew")}.`, apply);
    } else {
      apply();
    }
  };

  const renameBean = (roastery, from, rawName) => {
    const name = beans.cleanName(rawName);
    if (!name) {
      setStatus(statusEl(), "error", "Give the bean a name.");
      return;
    }
    if (name === from) {
      open = null;
      redraw();
      focusTarget(beanFocus(roastery, from));
      return;
    }

    const target = !sameKey(name, from) ? savedBeanName(roastery, name) : null;
    const finalName = target ?? name;
    const count = beans.countBean(brewLog, roastery, from);

    const apply = () => {
      const renamed = beans.renameBean(beansStore, roastery, from, name);
      const rewritten = beans.renameBeanInBrews(brewLog, roastery, from, finalName);
      const ok = commitSaved({
        beans: renamed.store,
        ...(rewritten.count > 0 && { brews: rewritten.brews }),
      });
      if (!ok) {
        setStatus(statusEl(), "error", STORAGE_ERROR);
        return;
      }
      renameInLastUsed("bean", from, finalName, { roastery });
      open = null;
      redraw();
      if (rewritten.count > 0) renderCoffeeCard();
      setStatus(statusEl(), "success", target ? `Merged ${from} into ${finalName}.` : `Renamed to ${finalName}.`);
      focusTarget(beanFocus(roastery, finalName));
    };

    if (target) {
      ask(
        `${target} is already saved under ${roastery}, so ${from} will be merged into it.${count > 0 ? ` ${plural(count, "brew")} will move to ${target}.` : ""}`,
        apply
      );
    } else if (count > 0) {
      ask(`Rename ${from} to ${name}? This updates ${plural(count, "brew")}.`, apply);
    } else {
      apply();
    }
  };

  // -------------------- DELETING --------------------

  const keepsNote = (count) =>
    count > 0 ? ` Your ${plural(count, "brew")} ${count === 1 ? "keeps" : "keep"} the name.` : "";

  const deleteBean = (roastery, bean) => {
    const count = beans.countBean(brewLog, roastery, bean);
    ask(`Delete ${bean} from ${roastery}?${keepsNote(count)}`, () => {
      open = null; // the list redraws when something is deleted
      if (commitSaved({ beans: beans.removeBean(beansStore, roastery, bean) })) {
        setStatus(statusEl(), "success", `Deleted ${bean}.`);
        focusTarget(roasteryFocus(roastery));
      } else {
        setStatus(statusEl(), "error", STORAGE_ERROR);
      }
    });
  };

  const deleteRoastery = (entry) => {
    const count = beans.countRoastery(brewLog, entry.name);
    const beansNote = entry.beans.length > 0 ? ` and its ${plural(entry.beans.length, "saved bean")}` : "";
    ask(`Delete ${entry.name}${beansNote}?${keepsNote(count)}`, () => {
      open = null; // the list redraws when something is deleted
      expanded.delete(beans.keyOf(entry.name));
      if (commitSaved({ beans: beans.removeRoastery(beansStore, entry.name) })) {
        setStatus(statusEl(), "success", `Deleted ${entry.name}.`);
        root?.querySelector("#saved-add-roastery")?.focus();
      } else {
        setStatus(statusEl(), "error", STORAGE_ERROR);
      }
    });
  };

  // -------------------- DRAWING --------------------

  const field = (labelText, input) => {
    const group = el("div", "input-group");
    const label = el("label", null, labelText);
    label.htmlFor = input.id;
    group.append(label, input);
    return group;
  };

  // The one box that adds a roastery and, optionally, a bean under it
  const addForm = () => {
    const form = el("form", "saved-add");
    form.noValidate = true;

    const roasteryInput = el("input");
    roasteryInput.type = "text";
    roasteryInput.id = "saved-add-roastery";
    roasteryInput.maxLength = beans.MAX_NAME;
    roasteryInput.placeholder = "e.g. Square Mile";
    roasteryInput.value = draft.roastery;

    const beanInput = el("input");
    beanInput.type = "text";
    beanInput.id = "saved-add-bean";
    beanInput.maxLength = beans.MAX_NAME;
    beanInput.placeholder = "e.g. Red Brick";
    beanInput.value = draft.bean;

    const roasteryField = field("Roastery", roasteryInput);
    form.append(roasteryField, field("Bean (optional)", beanInput));
    // Pick a roastery you have, or type a new one
    createCombobox({ input: roasteryInput, getOptions: roasteryOptions, label: "roasteries" });

    roasteryInput.addEventListener("input", () => {
      draft.roastery = roasteryInput.value;
    });
    beanInput.addEventListener("input", () => {
      draft.bean = beanInput.value;
    });

    const add = el("button", "library-btn saved-add-btn", "Add");
    add.type = "submit";
    form.append(add);

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const result = addEntry(roasteryInput.value, beanInput.value);
      if (result.ok) {
        // Keep the roastery filled in, ready for the next bean, and open it so the new bean shows
        draft = { roastery: result.roastery, bean: "" };
        expanded.add(beans.keyOf(result.roastery));
        redraw();
      }
      root.querySelector(result.focus === "bean" ? "#saved-add-bean" : "#saved-add-roastery")?.focus();
    });
    return form;
  };

  // One small form: a name box with Save and Cancel
  let formCount = 0;
  const nameForm = ({ labelText, value, onSubmit, onCancel }) => {
    const form = el("form", "saved-rename");
    form.noValidate = true;
    const input = el("input");
    input.type = "text";
    input.id = `saved-name-${++formCount}`;
    input.maxLength = beans.MAX_NAME;
    input.value = value;
    const label = el("label", "visually-hidden", labelText);
    label.htmlFor = input.id;
    const save = el("button", "library-btn", "Save");
    save.type = "submit";
    const cancel = el("button", "library-btn", "Cancel");
    cancel.type = "button";
    cancel.addEventListener("click", onCancel);
    form.append(label, input, save, cancel);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      onSubmit(input.value);
    });
    return form;
  };

  const panelButton = (text, className, role, onClick, ariaLabel) => {
    const button = createCardButton(text, className);
    button.dataset.role = role;
    if (ariaLabel) button.setAttribute("aria-label", ariaLabel);
    button.addEventListener("click", onClick);
    return button;
  };

  // Under an open bean: rename it or delete it (tap the bean again to close)
  const beanPanel = (roastery, bean) => {
    const panel = el("div", "saved-panel");
    panel.setAttribute("role", "group");
    panel.setAttribute("aria-label", `Options for ${bean}`);

    const stopRenaming = () => {
      open = { ...open, renaming: false };
      redraw();
      focusRole("rename");
    };

    if (open.renaming) {
      panel.append(
        nameForm({
          labelText: `New name for ${bean}`,
          value: bean,
          onSubmit: (value) => renameBean(roastery, bean, value),
          onCancel: stopRenaming,
        })
      );
    } else {
      const actions = el("div", "saved-panel-actions");
      actions.append(
        panelButton(
          "Rename",
          "edit-btn",
          "rename",
          () => {
            open = { ...open, renaming: true };
            redraw();
            root.querySelector(".saved-rename input")?.focus();
          },
          `Rename ${bean}`
        ),
        panelButton("Delete", "delete-btn", "delete", () => deleteBean(roastery, bean), `Delete ${bean}`)
      );
      panel.append(actions);
    }

    panel.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      if (open.renaming) {
        stopRenaming();
      } else {
        open = null;
        redraw();
        focusTarget(beanFocus(roastery, bean));
      }
    });
    return panel;
  };

  // One bean in a roastery's list: its name and brews, tap to open its panel
  const beanItem = (roastery, bean) => {
    const isOpen = isBeanOpen(roastery, bean);
    const item = el("li", `bean-item${isOpen ? " is-open" : ""}`);

    const toggle = el("button", "bean-toggle");
    toggle.type = "button";
    toggle.dataset.focus = beanFocus(roastery, bean);
    toggle.setAttribute("aria-expanded", String(isOpen));
    // While its name is being edited the row stays put, so a stray tap can't lose the edit
    toggle.disabled = isOpen && open.renaming;
    const main = el("span", "bean-toggle-main");
    const count = beans.countBean(brewLog, roastery, bean);
    const meta = el("span", "saved-meta", brewsText(count));
    if (count > 0) {
      const stats = beans.beanRatings(brewLog, roastery, bean);
      const rating = el("span", stats.rated > 0 ? "saved-rating" : null, ratingText(stats));
      rating.title = ratingTitle(stats);
      meta.append(" · ", rating);
    }
    main.append(el("span", "bean-toggle-name", bean), meta);
    const chevron = el("span", "saved-row-chevron");
    chevron.setAttribute("aria-hidden", "true");
    toggle.append(main, chevron);
    toggle.addEventListener("click", () => {
      open = isOpen ? null : { type: "bean", roastery, bean, renaming: false };
      redraw();
      if (open) focusRole("rename");
      else focusTarget(beanFocus(roastery, bean));
    });

    item.append(toggle);
    if (isOpen) item.append(beanPanel(roastery, bean));
    return item;
  };

  // Rename and Delete for the roastery itself, at the bottom of its open row
  const roasteryActions = (entry) => {
    const renaming = open?.type === "roastery" && sameKey(open.roastery, entry.name);
    if (renaming) {
      const stopRenaming = () => {
        open = null;
        redraw();
        focusRole("rename-roastery");
      };
      const form = nameForm({
        labelText: `New name for ${entry.name}`,
        value: entry.name,
        onSubmit: (value) => renameRoastery(entry.name, value),
        onCancel: stopRenaming,
      });
      form.classList.add("roastery-rename");
      form.addEventListener("keydown", (event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        stopRenaming();
      });
      return form;
    }

    const actions = el("div", "card-actions");
    actions.append(
      panelButton(
        "Rename roastery",
        "edit-btn",
        "rename-roastery",
        () => {
          open = { type: "roastery", roastery: entry.name, renaming: true };
          redraw();
          root.querySelector(".saved-rename input")?.focus();
        },
        `Rename ${entry.name}`
      ),
      panelButton("Delete roastery", "delete-btn", "delete-roastery", () => deleteRoastery(entry), `Delete ${entry.name}`)
    );
    return actions;
  };

  // One roastery: a row that opens out to list its beans
  const roasteryRow = (entry) => {
    const key = beans.keyOf(entry.name);
    const isOpen = expanded.has(key);
    const editingHere = open?.renaming === true && sameKey(open.roastery, entry.name);
    const item = el("li", `saved-row${isOpen ? " is-open" : ""}`);

    const toggle = el("button", "saved-row-toggle");
    toggle.type = "button";
    toggle.dataset.focus = roasteryFocus(entry.name);
    toggle.setAttribute("aria-expanded", String(isOpen));
    toggle.disabled = editingHere;
    const main = el("span", "saved-row-main");
    const beanCount = entry.beans.length === 0 ? "No beans yet" : plural(entry.beans.length, "bean");
    const brewCount = beans.countRoastery(brewLog, entry.name);
    main.append(
      el("span", "saved-row-name", entry.name),
      el("span", "saved-meta", `${beanCount} · ${brewsText(brewCount)}`)
    );
    if (brewCount > 0) {
      const stats = beans.roasteryRatings(brewLog, entry.name);
      const rating = el("span", `saved-meta${stats.rated > 0 ? " saved-rating" : ""}`, ratingText(stats));
      rating.title = ratingTitle(stats);
      main.append(rating);
    }
    const chevron = el("span", "saved-row-chevron");
    chevron.setAttribute("aria-hidden", "true");
    toggle.append(main, chevron);
    toggle.addEventListener("click", () => {
      if (isOpen) {
        expanded.delete(key);
        if (open && sameKey(open.roastery, entry.name)) open = null;
      } else {
        expanded.add(key);
      }
      redraw();
      focusTarget(roasteryFocus(entry.name));
    });
    item.append(toggle);

    if (isOpen) {
      const body = el("div", "saved-row-detail");
      if (entry.beans.length > 0) {
        const list = el("ul", "bean-list");
        entry.beans.forEach((bean) => list.append(beanItem(entry.name, bean)));
        body.append(list);
      } else {
        body.append(el("p", "saved-empty", "No beans yet. Add one above."));
      }
      body.append(roasteryActions(entry));
      item.append(body);
    }
    return item;
  };

  // Saved roasteries, and each one's beans, with the ones you used most recently first
  const entries = () =>
    recentFirst(beans.roasteryNames(beansStore), brewLog, (brew) => brew.roastery).map((name) => {
      const roastery = beans.findRoastery(beansStore, name);
      const used = brewLog.filter((brew) => sameKey(brew.roastery, name));
      return { name: roastery.name, beans: recentFirst(roastery.beans, used, (brew) => brew.bean) };
    });

  // Returns the Beans list to put on the page. `redrawPage` redraws the whole tab.
  const render = (redrawPage) => {
    redraw = redrawPage;
    root = el("div", "saved-beans");
    root.append(addForm());

    const list = entries();
    if (list.length === 0) {
      root.append(
        el("p", "saved-empty", "No beans saved yet. Add a roastery above, or log a shot and it will show up here.")
      );
    } else {
      const items = el("ul", "saved-rows");
      list.forEach((entry) => items.append(roasteryRow(entry)));
      root.append(items);
    }
    return root;
  };

  return { render, isEditing, reset };
})();
