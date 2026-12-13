/**
 * Wandomize store — vanilla, framework-free, unit-testable.
 *
 * Contract:
 *   getState(): State
 *   dispatch(action): void
 *   subscribe(listener): unsubscribe
 *
 * Persistence is debounced (PERSIST_DEBOUNCE_MS) and flushed synchronously on
 * `pagehide` / `visibilitychange -> hidden` so a tab close never loses edits.
 */

const STORAGE_KEY = "wandomize.v1";
const SCHEMA_VERSION = 1;
const PERSIST_DEBOUNCE_MS = 250;

const seedItems =
  "Banana, Orange, Pear, Apricot, Apple, Avocado, Blackberries, Blackcurrant, Blueberries, Boysenberries, Cherry, Chokeberry, Cranberry, Durian, Elderberry";

const DEFAULT_NAME = "Randomize";

/** True while the visitor still has only the untouched example list. */
export const isDefaultState = (state) =>
  state.lists.length === 1 &&
  state.lists[0].name === DEFAULT_NAME &&
  state.lists[0].itemsCsv === seedItems;

const defaultState = () => ({
  lists: [{ id: crypto.randomUUID(), name: DEFAULT_NAME, itemsCsv: seedItems }],
  results: {},
});

const loadState = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw);
    const loaded = parsed?.version === SCHEMA_VERSION ? parsed.state : null;
    if (!loaded || !Array.isArray(loaded.lists) || loaded.lists.length === 0) {
      return defaultState();
    }
    return loaded;
  } catch {
    return defaultState();
  }
};

const saveState = (state) => {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ version: SCHEMA_VERSION, state })
    );
  } catch {
    /* quota exceeded or storage unavailable — silent; next attempt may succeed */
  }
};

const pickRandom = (arr) => arr[Math.floor(Math.random() * arr.length)];

// A list marker pasted in from a chat or a doc: "- ", "* ", "• ", "1. ", "1) ".
// The marker must be followed by whitespace, so "-5 degrees", "7 Up" and
// "3.5mm cable" are left alone.
const LIST_PREFIX = /^(?:[-*\u2022]|\d+[.)])\s+/;

/**
 * Turn the raw textarea text into a clean array of items.
 * Splits on commas and newlines, strips one leading list marker per item,
 * trims, and drops empties.
 */
export const parseItems = (text) =>
  String(text ?? "")
    .split(/\r\n|\r|\n|,/)
    .map((s) => s.trimStart().replace(LIST_PREFIX, "").trim())
    .filter(Boolean);

const dropKey = (obj, key) => {
  const { [key]: _dropped, ...rest } = obj;
  return rest;
};

export const reducers = {
  addList: (state) => ({
    ...state,
    lists: [
      ...state.lists,
      { id: crypto.randomUUID(), name: "New list", itemsCsv: "" },
    ],
  }),

  removeList: (state, { id }) => {
    // Enforce minimum of 1 list at the store level (belt + suspenders — the
    // view also hides the delete button on the only remaining list).
    if (state.lists.length <= 1) return state;
    // strip orphaned result so state.results never accumulates dead keys
    return {
      ...state,
      lists: state.lists.filter((l) => l.id !== id),
      results: dropKey(state.results, id),
    };
  },

  restoreList: (state, { list, index }) => {
    const lists = [...state.lists];
    const safeIndex = Math.max(0, Math.min(index, lists.length));
    lists.splice(safeIndex, 0, list);
    return { ...state, lists };
  },

  renameList: (state, { id, name }) => ({
    ...state,
    lists: state.lists.map((l) => (l.id === id ? { ...l, name } : l)),
  }),

  setItems: (state, { id, itemsCsv }) => {
    const lists = state.lists.map((l) =>
      l.id === id ? { ...l, itemsCsv } : l
    );
    // A result that points at an item the user has since edited away is stale.
    const stale =
      Object.hasOwn(state.results, id) &&
      !parseItems(itemsCsv).includes(state.results[id]);
    return stale
      ? { ...state, lists, results: dropKey(state.results, id) }
      : { ...state, lists };
  },

  // Append items typed or pasted into the add field. Items are kept one per
  // line from here on; older comma-separated text still parses the same.
  addItems: (state, { id, text }) => {
    const added = parseItems(text);
    if (added.length === 0) return state;
    return {
      ...state,
      lists: state.lists.map((l) =>
        l.id === id
          ? { ...l, itemsCsv: [...parseItems(l.itemsCsv), ...added].join("\n") }
          : l
      ),
    };
  },

  // Remove one item by its position (lists may hold duplicates).
  removeItem: (state, { id, index }) => {
    const list = state.lists.find((l) => l.id === id);
    if (!list) return state;
    const items = parseItems(list.itemsCsv);
    if (!Number.isInteger(index) || index < 0 || index >= items.length) {
      return state;
    }
    items.splice(index, 1);
    return reducers.setItems(state, { id, itemsCsv: items.join("\n") });
  },

  // Change one item in place. The new text is parsed like any other input,
  // so it may turn into several items, or into none (which removes it).
  replaceItem: (state, { id, index, text }) => {
    const list = state.lists.find((l) => l.id === id);
    if (!list) return state;
    const items = parseItems(list.itemsCsv);
    if (!Number.isInteger(index) || index < 0 || index >= items.length) {
      return state;
    }
    const replacement = parseItems(text);
    if (replacement.length === 1 && replacement[0] === items[index]) {
      return state;
    }
    items.splice(index, 1, ...replacement);
    return reducers.setItems(state, { id, itemsCsv: items.join("\n") });
  },

  // Add lists that came in through a share link, under fresh ids. They take
  // the place of the untouched example list; a visitor's own lists are kept.
  importLists: (state, { lists }) => {
    const incoming = lists.map((l) => ({
      id: crypto.randomUUID(),
      name: l.name,
      itemsCsv: l.items.join("\n"),
    }));
    return isDefaultState(state)
      ? { ...state, lists: incoming, results: {} }
      : { ...state, lists: [...state.lists, ...incoming] };
  },

  // Take the picked item out of its list, so the next draw cannot repeat it.
  removePicked: (state, { id }) => {
    if (!Object.hasOwn(state.results, id)) return state;
    const picked = state.results[id];
    const lists = state.lists.map((l) => {
      if (l.id !== id) return l;
      const items = parseItems(l.itemsCsv);
      const at = items.indexOf(picked);
      if (at === -1) return l;
      items.splice(at, 1);
      const separator = /[\r\n]/.test(l.itemsCsv) ? "\n" : ", ";
      return { ...l, itemsCsv: items.join(separator) };
    });
    return { ...state, lists, results: dropKey(state.results, id) };
  },

  randomize: (state) => {
    const results = {};
    for (const list of state.lists) {
      const items = parseItems(list.itemsCsv);
      if (items.length > 0) {
        results[list.id] = pickRandom(items);
      }
    }
    return { ...state, results };
  },
};

export const createStore = () => {
  let state = loadState();
  const listeners = new Set();

  let persistTimer = null;
  const schedulePersist = () => {
    if (persistTimer !== null) clearTimeout(persistTimer);
    persistTimer = setTimeout(() => {
      persistTimer = null;
      saveState(state);
    }, PERSIST_DEBOUNCE_MS);
  };
  const flushPersist = () => {
    if (persistTimer !== null) {
      clearTimeout(persistTimer);
      persistTimer = null;
    }
    saveState(state);
  };

  window.addEventListener("pagehide", flushPersist);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushPersist();
  });

  const dispatch = (action) => {
    const reducer = reducers[action.type];
    if (!reducer) {
      throw new Error(`Unknown action: ${action.type}`);
    }
    state = reducer(state, action);
    schedulePersist();
    // listeners receive (state, action) so they can selectively re-render —
    // e.g. skip full list re-render on setItems to avoid disturbing focus.
    for (const fn of listeners) fn(state, action);
  };

  const subscribe = (fn) => {
    listeners.add(fn);
    return () => listeners.delete(fn);
  };

  const getState = () => state;

  return { dispatch, subscribe, getState };
};
