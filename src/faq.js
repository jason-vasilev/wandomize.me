/**
 * Wandomize FAQ — a one-open-at-a-time accordion.
 *
 * The markup in index.html is complete by itself: each question is a
 * <button aria-expanded aria-controls> inside a heading, and each answer is
 * a role="region" panel that is `hidden` when closed. This script only
 * changes those two attributes.
 *
 * Keyboard: Tab moves between questions, Enter or Space opens and closes,
 * and Up, Down, Home and End move between questions.
 */

export const initAccordion = (root) => {
  if (!root) return;
  const triggers = [...root.querySelectorAll(".faq__trigger")];
  const panelOf = (trigger) =>
    document.getElementById(trigger.getAttribute("aria-controls"));

  const setOpen = (trigger, open) => {
    trigger.setAttribute("aria-expanded", String(open));
    panelOf(trigger).hidden = !open;
  };

  root.addEventListener("click", (e) => {
    const trigger = e.target.closest(".faq__trigger");
    if (!trigger) return;
    const wasOpen = trigger.getAttribute("aria-expanded") === "true";
    for (const other of triggers) setOpen(other, false);
    setOpen(trigger, !wasOpen); // the open one may be closed again
  });

  root.addEventListener("keydown", (e) => {
    const index = triggers.indexOf(e.target);
    if (index === -1) return;
    const last = triggers.length - 1;
    const next = {
      ArrowDown: index === last ? 0 : index + 1,
      ArrowUp: index === 0 ? last : index - 1,
      Home: 0,
      End: last,
    }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    triggers[next].focus();
  });
};
