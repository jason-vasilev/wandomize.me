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

const defaultState = () => ({
  lists: [{ id: crypto.randomUUID(), name: "Randomize", itemsCsv: seedItems }],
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

const parseItems = (csv) =>
  csv
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

const reducers = {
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
    const { [id]: _dropped, ...results } = state.results;
    return {
      ...state,
      lists: state.lists.filter((l) => l.id !== id),
      results,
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

  setItems: (state, { id, itemsCsv }) => ({
    ...state,
    lists: state.lists.map((l) =>
      l.id === id ? { ...l, itemsCsv } : l
    ),
  }),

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
