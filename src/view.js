/**
 * Wandomize view — render functions.
 *
 * Name field is a contenteditable <span> toggled by an edit button.
 * Items are chips, each with its own remove button, followed by a text
 * field for adding more. Chips are re-rendered in place for one card, so the
 * add field keeps its focus and its text.
 * The result chip is always in the card and is shown or hidden in place,
 * so a new pick never rebuilds the lists DOM.
 * Values are set imperatively after innerHTML to avoid attribute quirks.
 */

const escapeAttr = (s) =>
  String(s)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

const escapeText = (s) =>
  String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

// Inline SVG icons (24 px grid, filled with currentColor).
const icon = (paths) =>
  `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${paths}</svg>`;

const ICON_EDIT = icon(
  '<path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/>'
);
const ICON_DELETE = icon(
  '<path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM8 9h8v10H8V9zm7.5-5-1-1h-5l-1 1H5v2h14V4h-3.5z"/>'
);
// Refresh arrow with a minus inside: remove the pick and pick again.
const ICON_REPICK = icon(
  '<path d="M17.65 6.35A7.96 7.96 0 0 0 12 4a8 8 0 1 0 7.73 10h-2.08A6 6 0 1 1 12 6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z"/><path d="M8.5 12.25h5.5v1.75H8.5z"/>'
);

const ICON_CLOSE = icon(
  '<path d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12 19 6.41z"/>'
);

const chipHtml = (item, index) => `
  <span class="chip" data-role="chip">
    <button
      type="button"
      class="chip__text"
      aria-label="Edit ${escapeAttr(item)}"
      title="Click to edit"
      data-action="edit-item"
      data-index="${index}"
    >${escapeText(item)}</button>
    <button
      type="button"
      class="chip__remove"
      aria-label="Remove ${escapeAttr(item)}"
      title="Remove"
      data-action="remove-item"
      data-index="${index}"
    >${ICON_CLOSE}</button>
  </span>
`;

const listCardHtml = (list, { isOnlyList } = {}) => `
  <div class="list-card" data-id="${escapeAttr(list.id)}">
    <div class="list-card__header">
      <span
        class="list-card__name"
        contenteditable="false"
        spellcheck="false"
        data-field="name"
        data-id="${escapeAttr(list.id)}"
        role="textbox"
        aria-label="List name"
      >${escapeText(list.name)}</span>
      <button
        type="button"
        class="icon-btn list-card__name-edit"
        aria-label="Edit list name"
        title="Edit list name"
        data-action="edit-name"
        data-id="${escapeAttr(list.id)}"
      >${ICON_EDIT}</button>
      ${
        isOnlyList
          ? ""
          : `<button
               type="button"
               class="icon-btn"
               aria-label="Delete list"
               title="Delete list"
               data-action="delete"
               data-id="${escapeAttr(list.id)}"
             >${ICON_DELETE}</button>`
      }
    </div>
    <div class="items" data-role="items">
      <input
        type="text"
        class="items__input"
        placeholder="Add or paste items"
        aria-label="Add items"
        autocomplete="off"
        autocapitalize="off"
        spellcheck="false"
        enterkeyhint="done"
        data-field="items"
        data-id="${escapeAttr(list.id)}"
      />
    </div>
    <div class="list-card__result" data-role="result" hidden>
      <span class="list-card__result-text" data-role="result-text"></span>
      <button
        type="button"
        class="icon-btn list-card__repick"
        aria-label="Remove and pick again"
        title="Remove and pick again"
        data-action="remove-picked"
        data-id="${escapeAttr(list.id)}"
      >${ICON_REPICK}</button>
    </div>
  </div>
`;

export const findCard = (root, id) =>
  root.querySelector(`.list-card[data-id="${CSS.escape(id)}"]`);

/** The result chip of one card (or null). */
export const findResult = (root, id) =>
  findCard(root, id)?.querySelector('[data-role="result"]') ?? null;

/** Show `value` in one card's result chip; `undefined` hides the chip. */
export const showResult = (root, id, value) => {
  const el = findResult(root, id);
  if (!el) return;
  el.querySelector('[data-role="result-text"]').textContent = value ?? "";
  el.hidden = value === undefined;
};

/** Redraw one card's chips. The add field is left alone. */
export const renderItems = (root, id, items) => {
  const box = findCard(root, id)?.querySelector('[data-role="items"]');
  if (!box) return;
  for (const chip of box.querySelectorAll('[data-role="chip"]')) chip.remove();
  box
    .querySelector('[data-field="items"]')
    .insertAdjacentHTML("beforebegin", items.map(chipHtml).join(""));
};

/**
 * Swap one chip's text for a text field holding the item, and return the
 * field (or null). The chip goes back to normal on the next renderItems.
 */
export const startItemEdit = (root, id, index, value) => {
  const btn = findCard(root, id)?.querySelector(
    `[data-action="edit-item"][data-index="${index}"]`
  );
  if (!btn) return null;
  const input = document.createElement("input");
  input.type = "text";
  input.className = "chip__edit";
  input.value = value;
  input.setAttribute("aria-label", `Edit ${value}`);
  input.autocomplete = "off";
  input.spellcheck = false;
  input.enterKeyHint = "done";
  input.dataset.field = "item-edit";
  input.dataset.id = id;
  input.dataset.index = String(index);
  btn.closest('[data-role="chip"]').classList.add("is-editing");
  btn.replaceWith(input);
  return input;
};

/** The preview of lists that arrived through a share link. */
export const renderShared = (root, lists) => {
  if (!lists) {
    root.hidden = true;
    root.innerHTML = "";
    return;
  }
  const count = lists.length === 1 ? "1 list" : `${lists.length} lists`;
  root.innerHTML = `
    <h2 class="shared__title">This link holds ${count}</h2>
    <ul class="shared__lists">
      ${lists
        .map(
          (l) => `
        <li>
          <span class="shared__name">${escapeText(l.name)}</span>
          <span class="shared__items">${escapeText(
            l.items.slice(0, 6).join(", ") +
              (l.items.length > 6 ? ` and ${l.items.length - 6} more` : "")
          )}</span>
        </li>`
        )
        .join("")}
    </ul>
    <div class="shared__actions">
      <button type="button" class="btn btn--filled" data-action="import-shared">
        Add to my lists
      </button>
      <button type="button" class="btn btn--text" data-action="dismiss-shared">
        Dismiss
      </button>
    </div>
  `;
  root.hidden = false;
};

/** Full rebuild. Use only when the set of lists changes. */
export const renderLists = (state, root, parseItems) => {
  const isOnlyList = state.lists.length === 1;
  root.innerHTML = state.lists
    .map((list) => listCardHtml(list, { isOnlyList }))
    .join("");

  for (const list of state.lists) {
    renderItems(root, list.id, parseItems(list.itemsCsv));
    showResult(root, list.id, state.results[list.id]);
  }
};
