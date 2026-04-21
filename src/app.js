/**
 * Wandomize app — entry point.
 *
 * Responsibilities:
 *   - Wire DOM events (delegated) to store actions.
 *   - Toggle contenteditable on list name spans via edit-name button.
 *   - Enter in name span → focus textarea; Enter in textarea → randomize.
 *   - Re-render selectively to preserve focus across edits.
 *   - Soft-delete undo banner (5 s).
 */

import { createStore } from "./store.js";
import { renderLists, renderResults } from "./view.js";

const store = createStore();

const listsEl = document.getElementById("lists");
const resultsEl = document.getElementById("results");
const addListBtn = document.getElementById("add-list");
const randomizeBtn = document.getElementById("randomize");
const undoBannerEl = document.getElementById("undo-banner");

// --- rendering --------------------------------------------------------------

// Name/items commits must not rebuild the lists DOM — that destroys focus.
const LIST_DOM_SAFE_ACTIONS = new Set(["renameList", "setItems"]);

const renderFull = () => {
  const state = store.getState();
  renderLists(state, listsEl);
  renderResults(state, resultsEl);
};

const renderResultsOnly = () => {
  renderResults(store.getState(), resultsEl);
};

store.subscribe((_state, action) => {
  if (action && LIST_DOM_SAFE_ACTIONS.has(action.type)) {
    renderResultsOnly();
    return;
  }
  renderFull();
});

renderFull();

// --- top-level actions ------------------------------------------------------

addListBtn.addEventListener("click", () => {
  store.dispatch({ type: "addList" });
});

randomizeBtn.addEventListener("click", () => {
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

const commitItems = (textarea) => {
  const id = textarea?.dataset?.id;
  if (!id) return;
  store.dispatch({ type: "setItems", id, itemsCsv: textarea.value });
};

// --- textarea commit (blur) -------------------------------------------------

listsEl.addEventListener("change", (e) => {
  if (e.target.dataset?.field === "items") {
    commitItems(e.target);
  }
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

  if (field === "items" && e.key === "Enter") {
    e.preventDefault();
    commitItems(e.target);
    if (typeof e.target.blur === "function") e.target.blur();
    store.dispatch({ type: "randomize" });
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
  // Edit list name
  const editBtn = e.target.closest('[data-action="edit-name"]');
  if (editBtn) {
    const id = editBtn.dataset.id;
    const card = editBtn.closest(".list-card");
    const span = card?.querySelector(`[data-field="name"][data-id="${id}"]`);
    if (span) {
      span.contentEditable = "true";
      span.classList.add("is-editing");
      span.focus();
      const range = document.createRange();
      range.selectNodeContents(span);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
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

// --- undo banner ------------------------------------------------------------

let undoTimer = null;

const hideUndoBanner = () => {
  if (undoTimer !== null) {
    clearTimeout(undoTimer);
    undoTimer = null;
  }
  undoBannerEl.hidden = true;
  undoBannerEl.replaceChildren();
};

const showUndoBanner = (message, onUndo) => {
  hideUndoBanner();

  const text = document.createElement("span");
  text.className = "undo-banner__text";
  text.textContent = message;

  const btn = document.createElement("md-text-button");
  btn.textContent = "Undo";
  btn.addEventListener(
    "click",
    () => {
      onUndo();
      hideUndoBanner();
    },
    { once: true }
  );

  undoBannerEl.replaceChildren(text, btn);
  undoBannerEl.hidden = false;

  undoTimer = setTimeout(hideUndoBanner, 5000);
};
