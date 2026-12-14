/**
 * Wandomize app — entry point.
 *
 * Responsibilities:
 *   - Wire DOM events (delegated) to store actions.
 *   - Toggle contenteditable on list name spans via edit-name button.
 *   - Enter in name span → focus the add field. In the add field, Enter or
 *     a comma turns the text into chips; Cmd/Ctrl+Enter also randomizes.
 *   - Light/dark theme switch (follows the system until the user chooses).
 *   - Click a chip to edit that item in place.
 *   - Share: copy a link that holds the lists after "#l="; preview and
 *     import lists that arrive through such a link.
 *   - Update cards in place; rebuild the lists DOM only when a list is
 *     added, removed or restored.
 *   - Reveal animation for a new pick (display only — the store is the truth).
 *   - Soft-delete undo banner (5 s).
 */

import { createStore, parseItems } from "./store.js";
import { encodeLists, decodeLists, HASH_PREFIX } from "./share.js";
import { initAccordion } from "./faq.js";
import {
  renderLists,
  renderItems,
  renderShared,
  startItemEdit,
  findCard,
  findResult,
  showResult,
} from "./view.js";

const store = createStore();

const listsEl = document.getElementById("lists");
const announcerEl = document.getElementById("announcer");
const addListBtn = document.getElementById("add-list");
const randomizeBtn = document.getElementById("randomize");
const shareBtn = document.getElementById("share");
const sharedEl = document.getElementById("shared");
const undoBannerEl = document.getElementById("undo-banner");

// --- reveal animation -------------------------------------------------------

// The chip cycles through the list's items, slows down, then lands on the
// pick held in the store. Steps start at REVEAL_FIRST_STEP_MS and grow by
// REVEAL_SLOWDOWN until REVEAL_MS has passed (about 750 ms in all).
const REVEAL_MS = 700;
const REVEAL_FIRST_STEP_MS = 45;
const REVEAL_SLOWDOWN = 1.2;

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

const revealTimers = new Map(); // listId → timeout id

const cancelReveal = (id) => {
  if (!revealTimers.has(id)) return;
  clearTimeout(revealTimers.get(id));
  revealTimers.delete(id);
  findResult(listsEl, id)?.classList.remove("is-cycling");
};

const cancelAllReveals = () => {
  for (const id of [...revealTimers.keys()]) cancelReveal(id);
};

// Show the store's pick and play the small "landed" emphasis.
const land = (id) => {
  showResult(listsEl, id, store.getState().results[id]);
  const el = findResult(listsEl, id);
  if (!el || el.hidden) return;
  el.classList.remove("is-cycling", "is-landed");
  void el.offsetWidth; // restart the CSS animation
  el.classList.add("is-landed");
};

const reveal = (list) => {
  const { id } = list;
  cancelReveal(id);

  const items = parseItems(list.itemsCsv);
  const hasPick = store.getState().results[id] !== undefined;
  if (!hasPick || items.length < 2 || reduceMotion.matches) {
    land(id);
    return;
  }

  const el = findResult(listsEl, id);
  if (!el) return;
  el.classList.remove("is-landed");
  el.classList.add("is-cycling");

  let delay = REVEAL_FIRST_STEP_MS;
  let elapsed = 0;
  let index = -1;

  const step = () => {
    if (elapsed >= REVEAL_MS) {
      revealTimers.delete(id);
      land(id);
      return;
    }
    // Never show the same position twice in a row.
    const offset = 1 + Math.floor(Math.random() * (items.length - 1));
    index = index === -1 ? offset - 1 : (index + offset) % items.length;
    showResult(listsEl, id, items[index]);

    elapsed += delay;
    revealTimers.set(id, setTimeout(step, delay));
    delay *= REVEAL_SLOWDOWN;
  };
  step();
};

// --- screen reader announcement ---------------------------------------------

let announceTimer = null;

// Say the picks once the reveal is over. Clear first so the same text is
// read again on a repeat pick.
const announce = (state) => {
  const text = state.lists
    .filter((l) => state.results[l.id] !== undefined)
    .map((l) => `${l.name}: ${state.results[l.id]}`)
    .join(". ");

  clearTimeout(announceTimer);
  announcerEl.textContent = "";
  announceTimer = setTimeout(
    () => {
      announcerEl.textContent = text;
    },
    reduceMotion.matches ? 50 : REVEAL_MS + 150
  );
};

// --- rendering --------------------------------------------------------------

// Keep one card's chip in step with the store without animation.
const syncResult = (id) => {
  const value = store.getState().results[id];
  if (value === undefined) {
    cancelReveal(id);
    showResult(listsEl, id, undefined);
    findResult(listsEl, id)?.classList.remove("is-landed");
  } else if (!revealTimers.has(id)) {
    showResult(listsEl, id, value);
  }
};

// Redraw one card's chips from the store.
const syncItems = (id) => {
  const list = store.getState().lists.find((l) => l.id === id);
  if (list) renderItems(listsEl, id, parseItems(list.itemsCsv));
};

const renderFull = () => {
  cancelAllReveals();
  renderLists(store.getState(), listsEl, parseItems);
};

// Only a change to the set of lists rebuilds the DOM. Everything else
// updates one card in place, so focus, caret and textarea size survive.
store.subscribe((state, action) => {
  switch (action?.type) {
    case "renameList":
      return; // the span already shows the name
    case "addItems":
    case "removeItem":
    case "replaceItem":
    case "setItems":
      syncItems(action.id);
      syncResult(action.id); // the store drops a pick that is no longer listed
      return;
    case "removePicked":
      syncItems(action.id); // a randomize follows and updates the result
      return;
    case "randomize":
      state.lists.forEach(reveal);
      announce(state);
      return;
    case "addList":
      // The new list is last, often below the screen: go to it and let the
      // visitor name it straight away.
      renderFull();
      startNameEdit(listsEl.querySelector(".list-card:last-child [data-field=\"name\"]"));
      return;
    default:
      renderFull();
  }
});

renderFull();

// --- top-level actions ------------------------------------------------------

// Make a list name editable, focus it and select its text.
function startNameEdit(span) {
  if (!span) return;
  span.contentEditable = "true";
  span.classList.add("is-editing");
  span.focus();
  const range = document.createRange();
  range.selectNodeContents(span);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
}

addListBtn.addEventListener("click", () => {
  store.dispatch({ type: "addList" });
});

randomizeBtn.addEventListener("click", () => {
  commitAllPending();
  store.dispatch({ type: "randomize" });
});

// --- field commit helpers ---------------------------------------------------

const commitName = (span) => {
  const id = span?.dataset?.id;
  if (!id) return;
  const name = span.textContent.trim() || "Untitled";
  span.textContent = name;
  span.contentEditable = "false";
  span.classList.remove("is-editing");
  store.dispatch({ type: "renameList", id, name });
};

// Turn the text in an add field into chips and clear the field.
const commitPending = (input) => {
  const id = input?.dataset?.id;
  if (!id || input.value.trim() === "") return;
  const text = input.value;
  input.value = "";
  store.dispatch({ type: "addItems", id, text });
};

// Text still sitting in an add field counts: commit it before a pick or a
// share. (A click on a button does not always blur the field first.)
const commitAllPending = () => {
  for (const input of listsEl.querySelectorAll('[data-field="items"]')) {
    commitPending(input);
  }
};

// --- add field ---------------------------------------------------------------

// A typed comma ends an item. Handled on `input` so it also works with
// phone keyboards, which do not report reliable key codes.
listsEl.addEventListener("input", (e) => {
  if (e.target.dataset?.field === "items" && e.target.value.includes(",")) {
    commitPending(e.target);
  }
});

// A text field drops line breaks, so take a pasted list apart ourselves.
listsEl.addEventListener("paste", (e) => {
  if (e.target.dataset?.field !== "items") return;
  const text = e.clipboardData?.getData("text") ?? "";
  if (!/[\r\n,]/.test(text)) return; // one plain item: paste as usual
  e.preventDefault();
  const input = e.target;
  const start = input.selectionStart ?? input.value.length;
  const end = input.selectionEnd ?? input.value.length;
  // Not through input.value: assigning to it would drop the line breaks.
  const combined = input.value.slice(0, start) + text + input.value.slice(end);
  input.value = "";
  store.dispatch({ type: "addItems", id: input.dataset.id, text: combined });
});

// Leaving the field keeps what was typed. A new chip can move the page, so
// when the field loses focus to a press, wait until the press is over —
// otherwise the button under the pointer slides away and the click is lost.
let pointerIsDown = false;
document.addEventListener("pointerdown", () => (pointerIsDown = true), true);
for (const type of ["pointerup", "pointercancel"]) {
  document.addEventListener(type, () => (pointerIsDown = false), true);
}

const whenPressIsOver = (fn) => {
  if (!pointerIsDown) {
    fn();
    return;
  }
  const later = () => setTimeout(fn, 0);
  window.addEventListener("pointerup", later, { once: true });
};

listsEl.addEventListener("focusout", (e) => {
  const field = e.target?.dataset?.field;
  if (field === "items") {
    const input = e.target;
    whenPressIsOver(() => commitPending(input));
  } else if (field === "item-edit") {
    const input = e.target;
    whenPressIsOver(() => finishItemEdit(input, { save: true }));
  }
});

// --- editing one item --------------------------------------------------------

// Click a chip to edit it in place. Enter or leaving the field saves, Escape
// cancels, and saving an empty field removes the item.

const fitEditField = (input) => {
  input.style.width = `${Math.max(input.value.length, 1) + 2}ch`;
};

const beginItemEdit = (id, index) => {
  const list = store.getState().lists.find((l) => l.id === id);
  const value = list ? parseItems(list.itemsCsv)[index] : undefined;
  if (value === undefined) return;
  const input = startItemEdit(listsEl, id, index, value);
  if (!input) return;
  fitEditField(input);
  input.focus();
  input.select();
};

// `refocus` puts focus back on the chip (keyboard use). Leaving the field by
// click or Tab must not pull focus back.
const finishItemEdit = (input, { save, refocus = false }) => {
  if (input.dataset.done || !input.isConnected) return;
  input.dataset.done = "1"; // removing the field fires focusout again
  const { id } = input.dataset;
  const index = Number(input.dataset.index);
  if (save) {
    store.dispatch({ type: "replaceItem", id, index, text: input.value });
  }
  syncItems(id); // also covers "cancelled" and "saved with no change"
  if (refocus) {
    const card = findCard(listsEl, id);
    const chips = card?.querySelectorAll('[data-action="edit-item"]') ?? [];
    (chips[index] ?? card?.querySelector('[data-field="items"]'))?.focus();
  }
};

listsEl.addEventListener("input", (e) => {
  if (e.target.dataset?.field === "item-edit") fitEditField(e.target);
});

// --- keyboard shortcuts -----------------------------------------------------

listsEl.addEventListener("keydown", (e) => {
  const field = e.target?.dataset?.field;
  if (!field) return;

  if (field === "name" && e.key === "Enter") {
    e.preventDefault();
    commitName(e.target);
    const card = e.target.closest(".list-card");
    card?.querySelector('[data-field="items"]')?.focus();
    return;
  }

  if (field === "item-edit" && !e.isComposing) {
    if (e.key === "Enter" || e.key === "Escape") {
      e.preventDefault();
      finishItemEdit(e.target, { save: e.key === "Enter", refocus: true });
    }
    return;
  }

  if (field !== "items" || e.isComposing) return;

  if (e.key === "Enter") {
    e.preventDefault();
    commitPending(e.target);
    if (e.metaKey || e.ctrlKey) {
      commitAllPending();
      store.dispatch({ type: "randomize" });
    }
    return;
  }

  // Backspace in an empty field removes the last chip.
  if (e.key === "Backspace" && e.target.value === "" && !e.repeat) {
    const id = e.target.dataset.id;
    const list = store.getState().lists.find((l) => l.id === id);
    const count = list ? parseItems(list.itemsCsv).length : 0;
    if (count > 0) {
      e.preventDefault();
      store.dispatch({ type: "removeItem", id, index: count - 1 });
    }
  }
});

// --- name span: commit on blur ----------------------------------------------

listsEl.addEventListener("focusout", (e) => {
  if (
    e.target?.dataset?.field === "name" &&
    e.target.contentEditable === "true"
  ) {
    commitName(e.target);
  }
});

// --- delegated click handler ------------------------------------------------

listsEl.addEventListener("click", (e) => {
  // Remove one item
  const removeBtn = e.target.closest('[data-action="remove-item"]');
  if (removeBtn) {
    const card = removeBtn.closest(".list-card");
    const id = card.dataset.id;
    const index = Number(removeBtn.dataset.index);
    store.dispatch({ type: "removeItem", id, index });
    // The button is gone: keep focus in the card, on the chip that took its
    // place, or on the add field after the last chip.
    const buttons = card.querySelectorAll('[data-action="remove-item"]');
    (buttons[index] ?? card.querySelector('[data-field="items"]'))?.focus();
    return;
  }

  // Edit one item
  const editBtn2 = e.target.closest('[data-action="edit-item"]');
  if (editBtn2) {
    const id = editBtn2.closest(".list-card").dataset.id;
    beginItemEdit(id, Number(editBtn2.dataset.index));
    return;
  }

  // A click on the empty part of the items box goes to the add field
  const box = e.target.closest('[data-role="items"]');
  if (box && (e.target === box || e.target.closest('[data-role="chip"]'))) {
    if (e.target === box) box.querySelector('[data-field="items"]')?.focus();
    return;
  }

  // Edit list name
  const editBtn = e.target.closest('[data-action="edit-name"]');
  if (editBtn) {
    startNameEdit(
      editBtn.closest(".list-card")?.querySelector('[data-field="name"]')
    );
    return;
  }

  // Remove the pick from the list and pick again
  const repickBtn = e.target.closest('[data-action="remove-picked"]');
  if (repickBtn) {
    const id = repickBtn.dataset.id;
    store.dispatch({ type: "removePicked", id });
    store.dispatch({ type: "randomize" });
    // List is now empty: the result (and this button) is hidden, so move
    // focus to the add field instead of losing it.
    if (store.getState().results[id] === undefined) {
      findCard(listsEl, id)?.querySelector('[data-field="items"]')?.focus();
    }
    return;
  }

  // Delete list
  const deleteBtn = e.target.closest('[data-action="delete"]');
  if (!deleteBtn) return;
  const id = deleteBtn.dataset.id;
  const state = store.getState();
  const index = state.lists.findIndex((l) => l.id === id);
  if (index === -1) return;
  const list = state.lists[index];
  store.dispatch({ type: "removeList", id });
  showUndoBanner(`Deleted "${list.name || "list"}"`, () => {
    store.dispatch({ type: "restoreList", list, index });
  });
});

// --- banner (undo, and short notices) ---------------------------------------

let bannerTimer = null;

const hideBanner = () => {
  if (bannerTimer !== null) {
    clearTimeout(bannerTimer);
    bannerTimer = null;
  }
  undoBannerEl.hidden = true;
  undoBannerEl.replaceChildren();
};

// `action` is optional: { label, run }.
const showBanner = (message, action, ms = 5000) => {
  hideBanner();

  const text = document.createElement("span");
  text.className = "undo-banner__text";
  text.textContent = message;
  undoBannerEl.replaceChildren(text);
  undoBannerEl.classList.toggle("undo-banner--plain", !action);

  if (action) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn btn--text";
    btn.textContent = action.label;
    btn.addEventListener(
      "click",
      () => {
        action.run();
        hideBanner();
      },
      { once: true }
    );
    undoBannerEl.append(btn);
  }

  undoBannerEl.hidden = false;
  bannerTimer = setTimeout(hideBanner, ms);
};

const showUndoBanner = (message, onUndo) =>
  showBanner(message, { label: "Undo", run: onUndo });

// --- share links -------------------------------------------------------------

// The lists go in the link itself, after "#l=". That part of a link is never
// sent to a server. See share.js.

shareBtn.addEventListener("click", async () => {
  commitAllPending();
  const lists = store
    .getState()
    .lists.map((l) => ({ name: l.name, items: parseItems(l.itemsCsv) }))
    .filter((l) => l.items.length > 0);
  if (lists.length === 0) {
    showBanner("Add some items first.");
    return;
  }

  let url;
  try {
    url =
      location.origin + location.pathname + HASH_PREFIX + (await encodeLists(lists));
  } catch {
    showBanner("This browser cannot make share links.");
    return;
  }

  try {
    await navigator.clipboard.writeText(url);
    showBanner("Link copied. Anyone with the link can read these lists.", null, 7000);
  } catch {
    // No clipboard access (old browser, or permission denied): show the link.
    window.prompt("Copy this link. Anyone with it can read these lists.", url);
  }
});

let sharedLists = null;

// Take "#l=…" off the address so a reload does not offer the lists again.
const clearShareHash = () => {
  if (location.hash.startsWith(HASH_PREFIX)) {
    history.replaceState(null, "", location.pathname + location.search);
  }
};

const closeShared = () => {
  sharedLists = null;
  renderShared(sharedEl, null);
  clearShareHash();
};

// Shared lists are shown first and only saved when the visitor says so —
// a link must never change someone's own lists by itself.
const readShareHash = async () => {
  if (!location.hash.startsWith(HASH_PREFIX)) return;
  try {
    sharedLists = await decodeLists(location.hash.slice(HASH_PREFIX.length));
    renderShared(sharedEl, sharedLists);
    // The link may have been followed from far down the page (the FAQ).
    sharedEl.focus({ preventScroll: true });
    sharedEl.scrollIntoView({
      block: "center",
      behavior: reduceMotion.matches ? "auto" : "smooth",
    });
  } catch {
    closeShared();
    showBanner("This share link is broken or too old.");
  }
};

sharedEl.addEventListener("click", (e) => {
  const action = e.target.closest("[data-action]")?.dataset.action;
  if (action === "import-shared" && sharedLists) {
    const lists = sharedLists;
    closeShared();
    store.dispatch({ type: "importLists", lists });
    showBanner(lists.length === 1 ? "List added." : `${lists.length} lists added.`);
  } else if (action === "dismiss-shared") {
    closeShared();
  }
});

window.addEventListener("hashchange", readShareHash);
readShareHash();

// --- theme -------------------------------------------------------------------

// The <head> script has already set data-theme. With no saved choice the page
// follows the system; the switch saves a choice only when it differs from it.
const THEME_KEY = "wandomize.theme";
const themeBtn = document.getElementById("theme-toggle");
const themeColorMeta = document.querySelector('meta[name="theme-color"]');
const systemDark = window.matchMedia("(prefers-color-scheme: dark)");

const savedTheme = () => {
  try {
    const value = localStorage.getItem(THEME_KEY);
    return value === "dark" || value === "light" ? value : null;
  } catch {
    return null;
  }
};

const applyTheme = (theme) => {
  document.documentElement.dataset.theme = theme;
  const next = theme === "dark" ? "light" : "dark";
  themeBtn.setAttribute("aria-label", `Switch to ${next} theme`);
  themeBtn.title = `Switch to ${next} theme`;
  themeColorMeta?.setAttribute(
    "content",
    getComputedStyle(document.documentElement)
      .getPropertyValue("--color-surface")
      .trim()
  );
};

themeBtn.addEventListener("click", () => {
  const theme =
    document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  try {
    if (theme === (systemDark.matches ? "dark" : "light")) {
      localStorage.removeItem(THEME_KEY); // back to following the system
    } else {
      localStorage.setItem(THEME_KEY, theme);
    }
  } catch {
    /* storage unavailable: the choice lasts for this visit only */
  }
  applyTheme(theme);
});

systemDark.addEventListener("change", (e) => {
  if (savedTheme() === null) applyTheme(e.matches ? "dark" : "light");
});

applyTheme(document.documentElement.dataset.theme);

// --- FAQ ---------------------------------------------------------------------

initAccordion(document.querySelector("[data-accordion]"));
