// A text box with a dropdown of suggestions. Pick one, or just type something
// new: typed text is never rejected. It knows nothing about brews; the page
// supplies the options.
//
//   createCombobox({ input, getOptions, label }) -> { root, refresh, close }
//
// - getOptions() returns the suggestions as an array of strings, in the order
//   they should appear. It is called each time the list opens.
// - label names what the options are ("roasteries"), for screen readers.
// - Picking an option fires "input" and "change" on the input, exactly as if
//   it had been typed, so drafts save and field errors clear.
// - Call refresh() after the options may have changed so the arrow button only
//   shows when there is something to open.

const createCombobox = (() => {
  const MAX_SHOWN = 60;
  const openBoxes = new Set();
  const coarsePointer = window.matchMedia("(pointer: coarse)");
  let boxCount = 0;

  // Tapping or clicking anywhere else closes whichever lists are open
  document.addEventListener("pointerdown", (event) => {
    openBoxes.forEach((box) => {
      if (!box.root.isConnected) openBoxes.delete(box);
      else if (!box.root.contains(event.target)) box.close();
    });
  });

  return ({ input, getOptions, label }) => {
    const id = ++boxCount;
    const api = { root: document.createElement("div") };
    const { root } = api;
    root.className = "combobox";

    const toggle = document.createElement("button");
    toggle.type = "button"; // a default submit button would submit the form
    toggle.className = "combobox-toggle";
    toggle.tabIndex = -1; // keyboard users open the list with the down arrow
    toggle.setAttribute("aria-label", `Show saved ${label}`);
    const chevron = document.createElement("span");
    chevron.className = "combobox-chevron";
    chevron.setAttribute("aria-hidden", "true");
    toggle.append(chevron);

    const list = document.createElement("ul");
    list.id = `combobox-list-${id}`;
    list.className = "combobox-list";
    list.setAttribute("role", "listbox");
    list.hidden = true;

    // Put the box where the input was, keeping the same input element
    input.replaceWith(root);
    root.append(input, toggle, list);

    input.setAttribute("role", "combobox");
    input.setAttribute("aria-autocomplete", "list");
    input.setAttribute("aria-expanded", "false");
    input.setAttribute("aria-controls", list.id);
    input.autocomplete = "off";

    let shown = [];
    let active = -1;
    let selecting = false;

    const refresh = () => {
      const any = getOptions().length > 0;
      toggle.hidden = !any;
      root.classList.toggle("has-options", any);
    };

    const close = () => {
      list.hidden = true;
      list.replaceChildren();
      shown = [];
      active = -1;
      input.setAttribute("aria-expanded", "false");
      input.removeAttribute("aria-activedescendant");
      root.classList.remove("is-open");
      openBoxes.delete(api);
    };

    const setActive = (index) => {
      const items = list.children;
      items[active]?.setAttribute("aria-selected", "false");
      active = index;
      const item = items[active];
      if (item) {
        item.setAttribute("aria-selected", "true");
        input.setAttribute("aria-activedescendant", item.id);
        item.scrollIntoView({ block: "nearest" });
      } else {
        input.removeAttribute("aria-activedescendant");
      }
    };

    const select = (value) => {
      selecting = true; // our own events must not reopen the list
      input.value = value;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      selecting = false;
      close();
    };

    // all: show every option; otherwise only those containing what is typed
    const open = ({ all }) => {
      const options = getOptions();
      const query = input.value.trim().toLowerCase();
      shown = (all || !query
        ? options
        : options.filter((option) => option.toLowerCase().includes(query))
      ).slice(0, MAX_SHOWN);

      // Nothing to suggest, or the only match is exactly what is already typed
      if (
        shown.length === 0 ||
        (!all && shown.length === 1 && shown[0] === input.value.trim())
      ) {
        close();
        return;
      }

      list.replaceChildren(
        ...shown.map((value, index) => {
          const item = document.createElement("li");
          item.id = `${list.id}-${index}`;
          item.className = "combobox-option";
          item.setAttribute("role", "option");
          item.setAttribute("aria-selected", "false");
          item.textContent = value;
          return item;
        })
      );
      active = -1;
      list.hidden = false;
      input.setAttribute("aria-expanded", "true");
      root.classList.add("is-open");
      openBoxes.add(api);
    };

    input.addEventListener("input", () => {
      if (!selecting) open({ all: false });
    });

    input.addEventListener("keydown", (event) => {
      const isOpen = !list.hidden;
      if (event.key === "ArrowDown") {
        event.preventDefault();
        if (!isOpen) {
          open({ all: true });
          if (!list.hidden) setActive(0);
        } else {
          setActive((active + 1) % shown.length);
        }
      } else if (event.key === "ArrowUp" && isOpen) {
        event.preventDefault();
        setActive(active <= 0 ? shown.length - 1 : active - 1);
      } else if (event.key === "Enter" && isOpen) {
        if (active >= 0) {
          event.preventDefault(); // pick the option instead of submitting the form
          select(shown[active]);
        } else {
          close();
        }
      } else if (event.key === "Escape" && isOpen) {
        event.preventDefault();
        event.stopPropagation();
        close();
      } else if (event.key === "Tab") {
        close();
      }
    });

    // Keep focus where it is while an option or the arrow is pressed
    list.addEventListener("mousedown", (event) => event.preventDefault());
    toggle.addEventListener("mousedown", (event) => event.preventDefault());

    list.addEventListener("click", (event) => {
      const item = event.target.closest(".combobox-option");
      if (item) select(item.textContent);
    });

    toggle.addEventListener("click", () => {
      if (!list.hidden) {
        close();
        return;
      }
      // On a phone, don't raise the keyboard just to browse the list
      if (!coarsePointer.matches) input.focus();
      open({ all: true });
    });

    // Focus moving to something outside the box (e.g. with Tab) closes it
    root.addEventListener("focusout", (event) => {
      if (!root.contains(event.relatedTarget)) close();
    });

    api.close = close;
    api.refresh = refresh;
    refresh();
    return api;
  };
})();
