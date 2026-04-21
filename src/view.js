/**
 * Wandomize view — pure render functions.
 *
 * Name field is a contenteditable <span> toggled by an edit button.
 * Items field is a native <textarea> (resize: vertical in CSS).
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

const listCardHtml = (list, pickedValue, { isOnlyList } = {}) => `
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
      <md-icon-button
        class="list-card__name-edit"
        aria-label="Edit list name"
        data-action="edit-name"
        data-id="${escapeAttr(list.id)}"
      ><md-icon>edit</md-icon></md-icon-button>
      ${
        isOnlyList
          ? ""
          : `<md-icon-button
               aria-label="Delete list"
               data-action="delete"
               data-id="${escapeAttr(list.id)}"
             ><md-icon>delete</md-icon></md-icon-button>`
      }
    </div>
    <textarea
      class="list-card__items"
      rows="3"
      placeholder="Items (comma-separated)"
      data-field="items"
      data-id="${escapeAttr(list.id)}"
    ></textarea>
    ${
      pickedValue !== undefined
        ? `<div class="list-card__result" aria-label="Picked value">${escapeText(pickedValue)}</div>`
        : ""
    }
  </div>
`;

export const renderLists = (state, root) => {
  const isOnlyList = state.lists.length === 1;
  root.innerHTML = state.lists
    .map((list) =>
      listCardHtml(list, state.results[list.id], { isOnlyList })
    )
    .join("");

  for (const list of state.lists) {
    const card = root.querySelector(`.list-card[data-id="${list.id}"]`);
    if (!card) continue;
    const itemsEl = card.querySelector('[data-field="items"]');
    if (itemsEl) itemsEl.value = list.itemsCsv;
  }
};

export const renderResults = (state, root) => {
  const named = state.lists
    .filter((l) => state.results[l.id] !== undefined)
    .map((l) => ({ name: l.name, value: state.results[l.id] }));

  if (named.length === 0) {
    root.innerHTML = "";
    return;
  }

  root.innerHTML = `
    <div class="results-list">
      ${named
        .map(
          (r) => `
        <div class="results-list__item">
          <span class="results-list__value">${escapeText(r.value)}</span>
          <span class="results-list__label">${escapeText(r.name)}</span>
        </div>
      `
        )
        .join("")}
    </div>
  `;
};
