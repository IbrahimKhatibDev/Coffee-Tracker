// The Beans section of the Saved tab: your roasteries, each with its beans, and
// the add, rename and delete buttons for both.
//
// Loaded after app.js, whose `brewLog`, `beansStore`, `commitSaved` and helpers
// it uses, and before saved-page.js, which puts the section on the page. The
// list logic (renaming, merging, counting brews) lives in beans.js. Everything
// is built with textContent, never innerHTML, so names can't inject markup.

const savedBeans = (() => {
  const STORAGE_ERROR = "Couldn't save to this browser's storage. It may be full or disabled.";

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  };

  const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;
  const statusEl = () => document.getElementById("savedStatus");

  let section = null;
  let redraw = () => {};
  // What is being renamed: { type: "roastery", roastery } or { type: "bean", roastery, bean }
  let editing = null;

  const isEditing = () => editing !== null;
  const stopEditing = () => {
    editing = null;
  };

  const sameKey = (a, b) => beans.keyOf(a) === beans.keyOf(b);

  // The roastery's own spelling of a bean, when it has it
  const savedBeanName = (roastery, name) =>
    beans.findRoastery(beansStore, roastery)?.beans.find((bean) => sameKey(bean, name)) ?? null;

  const focusIn = (selector) => section.querySelector(selector)?.focus();
  const focusAddBean = (roastery) => {
    [...section.querySelectorAll("[data-add-bean]")]
      .find((form) => form.dataset.addBean === beans.keyOf(roastery))
      ?.querySelector("input")
      ?.focus();
  };
  const focusButton = (kind, roastery, bean = "") => {
    [...section.querySelectorAll("[data-action]")]
      .find((button) => button.dataset.action === `${kind}:${beans.keyOf(roastery)}:${beans.keyOf(bean)}`)
      ?.focus();
  };

  // -------------------- ADDING --------------------

  const addRoastery = (rawName) => {
    const name = beans.cleanName(rawName);
    if (!name) {
      setStatus(statusEl(), "error", "Type the name of the roastery to add.");
      return false;
    }
    const existing = beans.findRoastery(beansStore, name);
    if (existing) {
      setStatus(statusEl(), "info", `${existing.name} is already saved.`);
      return false;
    }
    const next = beans.ensure(beansStore, name);
    if (next === beansStore) {
      setStatus(statusEl(), "error", "You can keep up to 200 roasteries.");
      return false;
    }
    if (!commitSaved({ beans: next })) {
      setStatus(statusEl(), "error", STORAGE_ERROR);
      return false;
    }
    setStatus(statusEl(), "success", `Saved ${name}. Add its beans below it.`);
    return name;
  };

  const addBean = (roastery, rawName) => {
    const name = beans.cleanName(rawName);
    if (!name) {
      setStatus(statusEl(), "error", "Type the name of the bean to add.");
      return false;
    }
    const existing = savedBeanName(roastery, name);
    if (existing) {
      setStatus(statusEl(), "info", `${existing} is already saved under ${roastery}.`);
      return false;
    }
    const next = beans.ensure(beansStore, roastery, name);
    if (next === beansStore) {
      setStatus(statusEl(), "error", "You can keep up to 200 beans for a roastery.");
      return false;
    }
    if (!commitSaved({ beans: next })) {
      setStatus(statusEl(), "error", STORAGE_ERROR);
      return false;
    }
    setStatus(statusEl(), "success", `Saved ${name} under ${roastery}.`);
    return true;
  };

  // -------------------- RENAMING --------------------

  const renameRoastery = (from, rawName) => {
    const name = beans.cleanName(rawName);
    if (!name) {
      setStatus(statusEl(), "error", "Give the roastery a name.");
      return;
    }
    if (name === from) {
      editing = null;
      redraw();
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
      editing = null;
      redraw();
      if (rewritten.count > 0) renderCoffeeCard();
      setStatus(statusEl(), "success", target ? `Merged ${from} into ${finalName}.` : `Renamed to ${finalName}.`);
      focusButton("rename-roastery", finalName);
    };

    if (target) {
      showConfirm(
        `${target.name} is already saved, so ${from} will be merged into it. Its beans${count > 0 ? ` and ${plural(count, "brew")}` : ""} will move to ${target.name}.`,
        (confirmed) => confirmed && apply()
      );
    } else if (count > 0) {
      showConfirm(
        `Rename ${from} to ${name}? This updates ${plural(count, "brew")}.`,
        (confirmed) => confirmed && apply()
      );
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
      editing = null;
      redraw();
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
      editing = null;
      redraw();
      if (rewritten.count > 0) renderCoffeeCard();
      setStatus(statusEl(), "success", target ? `Merged ${from} into ${finalName}.` : `Renamed to ${finalName}.`);
      focusButton("rename-bean", roastery, finalName);
    };

    if (target) {
      showConfirm(
        `${target} is already saved under ${roastery}, so ${from} will be merged into it.${count > 0 ? ` ${plural(count, "brew")} will move to ${target}.` : ""}`,
        (confirmed) => confirmed && apply()
      );
    } else if (count > 0) {
      showConfirm(
        `Rename ${from} to ${name}? This updates ${plural(count, "brew")}.`,
        (confirmed) => confirmed && apply()
      );
    } else {
      apply();
    }
  };

  // -------------------- DELETING --------------------

  const keepsNote = (count) =>
    count > 0 ? ` Your ${plural(count, "brew")} ${count === 1 ? "keeps" : "keep"} the name.` : "";

  const deleteBean = (roastery, bean) => {
    const count = beans.countBean(brewLog, roastery, bean);
    showConfirm(`Delete ${bean} from ${roastery}?${keepsNote(count)}`, (confirmed) => {
      if (!confirmed) return;
      editing = null; // the list redraws when something is deleted
      if (commitSaved({ beans: beans.removeBean(beansStore, roastery, bean) })) {
        setStatus(statusEl(), "success", `Deleted ${bean}.`);
      } else {
        setStatus(statusEl(), "error", STORAGE_ERROR);
      }
    });
  };

  const deleteRoastery = (entry) => {
    const count = beans.countRoastery(brewLog, entry.name);
    const beansNote = entry.beans.length > 0 ? ` and its ${plural(entry.beans.length, "saved bean")}` : "";
    showConfirm(`Delete ${entry.name}${beansNote}?${keepsNote(count)}`, (confirmed) => {
      if (!confirmed) return;
      editing = null; // the list redraws when something is deleted
      if (commitSaved({ beans: beans.removeRoastery(beansStore, entry.name) })) {
        setStatus(statusEl(), "success", `Deleted ${entry.name}.`);
      } else {
        setStatus(statusEl(), "error", STORAGE_ERROR);
      }
    });
  };

  // -------------------- DRAWING --------------------

  // A little form: one box and its buttons
  let fieldCount = 0;
  const nameForm = ({ className, labelText, value = "", placeholder, submitText, onSubmit, onCancel, data = {} }) => {
    const form = el("form", className);
    form.noValidate = true;
    Object.assign(form.dataset, data);
    const label = el("label", "visually-hidden", labelText);
    const input = el("input");
    input.type = "text";
    input.id = `saved-name-${++fieldCount}`;
    input.maxLength = beans.MAX_NAME;
    input.value = value;
    if (placeholder) input.placeholder = placeholder;
    label.htmlFor = input.id;
    const submit = el("button", "library-btn", submitText);
    submit.type = "submit";
    form.append(label, input, submit);
    if (onCancel) {
      const cancel = el("button", "library-btn", "Cancel");
      cancel.type = "button";
      cancel.addEventListener("click", onCancel);
      form.append(cancel);
    }
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      onSubmit(input);
    });
    return form;
  };

  const actionButton = (text, className, ariaLabel, action, onClick) => {
    const button = createCardButton(text, className);
    button.setAttribute("aria-label", ariaLabel);
    button.dataset.action = action;
    button.addEventListener("click", onClick);
    return button;
  };

  const beanRow = (roastery, bean) => {
    const key = beans.keyOf(bean);
    const row = el("li", "bean-row");

    if (editing?.type === "bean" && sameKey(editing.roastery, roastery) && sameKey(editing.bean, bean)) {
      row.classList.add("is-editing");
      row.append(
        nameForm({
          className: "bean-rename",
          labelText: `New name for ${bean}`,
          value: bean,
          submitText: "Save",
          onSubmit: (input) => renameBean(roastery, bean, input.value),
          onCancel: () => {
            editing = null;
            redraw();
            focusButton("rename-bean", roastery, bean);
          },
        })
      );
      return row;
    }

    const count = beans.countBean(brewLog, roastery, bean);
    row.append(
      el("span", "bean-name", bean),
      el("span", "gear-meta", count === 0 ? "No brews yet" : plural(count, "brew"))
    );
    const actions = el("div", "bean-actions");
    actions.append(
      actionButton("Rename", "edit-btn", `Rename ${bean}`, `rename-bean:${beans.keyOf(roastery)}:${key}`, () => {
        editing = { type: "bean", roastery, bean };
        redraw();
        focusIn(".bean-rename input");
      }),
      actionButton("Delete", "delete-btn", `Delete ${bean} from ${roastery}`, `delete-bean:${beans.keyOf(roastery)}:${key}`, () =>
        deleteBean(roastery, bean)
      )
    );
    row.append(actions);
    return row;
  };

  const roasteryCard = (entry) => {
    const key = beans.keyOf(entry.name);
    const card = el("li", "gear-card saved-roastery");
    const renaming = editing?.type === "roastery" && sameKey(editing.roastery, entry.name);

    const brewCount = beans.countRoastery(brewLog, entry.name);
    const head = el("div", "gear-card-head");
    if (renaming) {
      card.classList.add("is-editing");
      head.append(
        nameForm({
          className: "bean-rename roastery-rename",
          labelText: `New name for ${entry.name}`,
          value: entry.name,
          submitText: "Save",
          onSubmit: (input) => renameRoastery(entry.name, input.value),
          onCancel: () => {
            editing = null;
            redraw();
            focusButton("rename-roastery", entry.name);
          },
        })
      );
    } else {
      head.append(
        el("h4", "gear-name", entry.name),
        el("span", "gear-meta", brewCount === 0 ? "No brews yet" : plural(brewCount, "brew"))
      );
    }
    card.append(head);

    if (entry.beans.length > 0) {
      const list = el("ul", "bean-list");
      entry.beans.forEach((bean) => list.append(beanRow(entry.name, bean)));
      card.append(list);
    } else {
      card.append(el("p", "gear-none", "No beans saved for this roastery yet."));
    }

    card.append(
      nameForm({
        className: "gear-add bean-add",
        labelText: `Add a bean to ${entry.name}`,
        placeholder: "Add a bean",
        submitText: "Add",
        data: { addBean: key },
        onSubmit: (input) => {
          if (addBean(entry.name, input.value)) {
            redraw();
            focusAddBean(entry.name);
          } else {
            input.focus();
          }
        },
      })
    );

    if (!renaming) {
      const actions = el("div", "card-actions");
      actions.append(
        actionButton("Rename", "edit-btn", `Rename ${entry.name}`, `rename-roastery:${key}:`, () => {
          editing = { type: "roastery", roastery: entry.name };
          redraw();
          focusIn(".roastery-rename input");
        }),
        actionButton("Delete", "delete-btn", `Delete ${entry.name}`, `delete-roastery:${key}:`, () =>
          deleteRoastery(entry)
        )
      );
      card.append(actions);
    }
    return card;
  };

  // Saved roasteries, and each one's beans, with the ones you used most recently first
  const entries = () =>
    recentFirst(beans.roasteryNames(beansStore), brewLog, (brew) => brew.roastery).map((name) => {
      const roastery = beans.findRoastery(beansStore, name);
      const used = brewLog.filter((brew) => sameKey(brew.roastery, name));
      return { name: roastery.name, beans: recentFirst(roastery.beans, used, (brew) => brew.bean) };
    });

  // Returns the section to put on the page. `redrawPage` redraws the whole tab.
  const render = (redrawPage) => {
    redraw = redrawPage;
    section = el("section", "gear-group");
    section.setAttribute("aria-labelledby", "saved-group-beans");
    const title = el("h3", null, "Beans");
    title.id = "saved-group-beans";
    section.append(title);

    const list = entries();
    if (list.length === 0) {
      section.append(el("p", "gear-none", "No beans saved yet. Log a shot, or add a roastery below."));
    } else {
      const items = el("ul", "gear-list");
      list.forEach((entry) => items.append(roasteryCard(entry)));
      section.append(items);
    }

    section.append(
      nameForm({
        className: "gear-add",
        labelText: "Add a roastery",
        placeholder: "Add a roastery",
        submitText: "Add",
        onSubmit: (input) => {
          const name = addRoastery(input.value);
          if (name) {
            redraw();
            focusAddBean(name);
          } else {
            input.focus();
          }
        },
      })
    );
    return section;
  };

  return { render, isEditing, stopEditing };
})();
