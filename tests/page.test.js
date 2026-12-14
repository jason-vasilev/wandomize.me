// Checks on index.html itself: the FAQ markup, its ARIA wiring, and that the
// FAQPage structured data says the same as the visible answers.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { decodeLists } from "../src/share.js";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

const decode = (s) =>
  s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"');
const text = (fragment) =>
  decode(fragment.replace(/<svg[\s\S]*?<\/svg>/g, "").replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
// Structured data numbers the steps ("1. …"); the page uses an <ol>.
const loose = (s) => s.replace(/\b\d+\. /g, "").replace(/\s+/g, " ").trim();

// Each item is a question button and its answer panel. Panels hold no <div>,
// so an answer runs from the panel's opening tag to the next </div>.
const items = html
  .split('<div class="faq__item">')
  .slice(1)
  .map((body) => {
    const trigger = body.match(/<button([^>]*)>([\s\S]*?)<\/button>/);
    const panel = body.match(/<div\s+class="faq__panel"([^>]*)>([\s\S]*?)<\/div>/);
    const attr = (src, name) => src.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];
    return {
      question: text(trigger[2]),
      answer: text(panel[2]),
      answerHtml: panel[2],
      id: attr(trigger[1], "id"),
      expanded: attr(trigger[1], "aria-expanded"),
      controls: attr(trigger[1], "aria-controls"),
      panelId: attr(panel[1], "id"),
      role: attr(panel[1], "role"),
      labelledby: attr(panel[1], "aria-labelledby"),
      hidden: /\shidden\b/.test(panel[1]),
    };
  });

const ld = JSON.parse(
  html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]
);
const faqPage = ld["@graph"].find((n) => n["@type"] === "FAQPage");

describe("page", () => {
  it("has one H1, named by the logo's alt text", () => {
    assert.equal(html.match(/<h1[\s>]/g).length, 1);
    const h1 = html.match(/<h1[\s\S]*?<\/h1>/)[0];
    assert.match(h1, /<img[\s\S]*?alt="Wandomize"/);
  });

  it("keeps the title and description to a length search results show", () => {
    const title = decode(html.match(/<title>(.*?)<\/title>/)[1]);
    const desc = decode(html.match(/name="description"\s+content="([^"]*)"/)[1]);
    assert.ok(title.length <= 60, `title is ${title.length}`);
    assert.ok(desc.length >= 120 && desc.length <= 160, `description is ${desc.length}`);
  });
});

describe("FAQ", () => {
  it("has between 7 and 12 questions", () => {
    assert.ok(items.length >= 7 && items.length <= 12, String(items.length));
  });

  it("starts with only the first answer open", () => {
    assert.deepEqual(
      items.map((i) => i.expanded),
      ["true", ...items.slice(1).map(() => "false")]
    );
    assert.deepEqual(
      items.map((i) => i.hidden),
      [false, ...items.slice(1).map(() => true)]
    );
  });

  it("wires every question to its answer", () => {
    const ids = new Set();
    for (const i of items) {
      assert.equal(i.controls, i.panelId);
      assert.equal(i.labelledby, i.id);
      assert.equal(i.role, "region");
      ids.add(i.id).add(i.panelId);
    }
    assert.equal(ids.size, items.length * 2);
  });

  it("matches the FAQPage structured data", () => {
    assert.deepEqual(
      faqPage.mainEntity.map((q) => q.name),
      items.map((i) => i.question)
    );
    faqPage.mainEntity.forEach((q, n) => {
      const visible = loose(items[n].answer);
      // The data leaves out link labels; every sentence it has must be on the page.
      for (const sentence of loose(q.acceptedAnswer.text).split(/(?<=[.!?])\s+/)) {
        assert.ok(visible.includes(sentence), `Q${n + 1}: "${sentence}"`);
      }
    });
  });

  it("links to examples that decode to the lists they name", async () => {
    const hashes = [...html.matchAll(/class="faq__link" href="#l=([^"]+)"/g)].map((m) => m[1]);
    const cities = await decodeLists(hashes[0]);
    assert.deepEqual(
      cities.map((l) => l.name),
      ["Best cities to visit in Europe", "When to go", "How long"]
    );
    const counts = { two: 2, three: 3 };
    for (const hash of hashes) {
      const lists = await decodeLists(hash);
      const answer = items.find((i) => i.answerHtml.includes(hash)).answer;
      const said = answer.match(/It adds (\w+) lists/)[1];
      assert.equal(counts[said], lists.length, `"${said}" lists`);
      for (const list of lists) {
        assert.ok(list.items.length > 0, `${list.name} is empty`);
        assert.ok(answer.includes(list.name), list.name);
      }
      for (const item of lists[0].items) assert.ok(answer.includes(item), item);
    }
  });
});
