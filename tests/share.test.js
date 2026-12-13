import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { encodeLists, decodeLists } from "../src/share.js";
import { reducers, parseItems, isDefaultState } from "../src/store.js";

const sample = [
  { name: "Places", items: ["Lisbon", "Köln", "東京"] },
  { name: "Months", items: ["May", "June"] },
];

// Build a link body from any payload, to test what a stranger could send.
const pack = async (payload) => {
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  const stream = new Blob([bytes])
    .stream()
    .pipeThrough(new CompressionStream("deflate-raw"));
  const buf = Buffer.from(await new Response(stream).arrayBuffer());
  return buf.toString("base64url");
};

describe("share links", () => {
  it("round-trips lists, including non-ASCII text", async () => {
    assert.deepEqual(await decodeLists(await encodeLists(sample)), sample);
  });

  it("produces URL-safe text", async () => {
    assert.match(await encodeLists(sample), /^[A-Za-z0-9_-]+$/);
  });

  it("rejects garbage, empty input and unknown versions", async () => {
    await assert.rejects(decodeLists(""));
    await assert.rejects(decodeLists("not-a-real-link"));
    await assert.rejects(decodeLists("!!!"));
    await assert.rejects(decodeLists(await pack({ v: 99, l: [["a", ["b"]]] })));
    await assert.rejects(decodeLists(await pack({ v: 1, l: [] })));
    await assert.rejects(decodeLists(await pack("hello")));
  });

  it("drops non-string values and malformed entries", async () => {
    const lists = await decodeLists(
      await pack({ v: 1, l: [[42, ["ok", 7, null, { x: 1 }, "  "]], "junk"] })
    );
    assert.deepEqual(lists, [{ name: "Shared list", items: ["ok"] }]);
  });

  it("caps sizes and flattens separators inside items", async () => {
    const lists = await decodeLists(
      await pack({
        v: 1,
        l: [["n".repeat(500), ["a,b", "c\nd", "x".repeat(1000)]]],
      })
    );
    assert.equal(lists[0].name.length, 100);
    assert.deepEqual(lists[0].items.slice(0, 2), ["a b", "c d"]);
    assert.equal(lists[0].items[2].length, 300);
  });

  it("refuses a payload that inflates past the limit", async () => {
    const bomb = await pack({ v: 1, l: [["a", ["x".repeat(2_000_000)]]] });
    assert.ok(bomb.length < 100_000);
    await assert.rejects(decodeLists(bomb), /too large/);
  });
});

describe("item and import reducers", () => {
  const base = {
    lists: [{ id: "a", name: "A", itemsCsv: "x, y, x" }],
    results: { a: "y" },
  };

  it("addItems appends parsed items, one per line", () => {
    const next = reducers.addItems(base, { id: "a", text: "- p\n- q, r" });
    assert.deepEqual(parseItems(next.lists[0].itemsCsv), [
      "x", "y", "x", "p", "q", "r",
    ]);
    assert.equal(next.results.a, "y");
  });

  it("addItems with nothing to add is a no-op", () => {
    assert.equal(reducers.addItems(base, { id: "a", text: " , " }), base);
  });

  it("removeItem removes by position and keeps duplicates", () => {
    const next = reducers.removeItem(base, { id: "a", index: 2 });
    assert.deepEqual(parseItems(next.lists[0].itemsCsv), ["x", "y"]);
    assert.equal(next.results.a, "y");
  });

  it("removeItem drops a result that pointed at the removed item", () => {
    const next = reducers.removeItem(base, { id: "a", index: 1 });
    assert.deepEqual(parseItems(next.lists[0].itemsCsv), ["x", "x"]);
    assert.equal(Object.hasOwn(next.results, "a"), false);
  });

  it("removeItem ignores a bad index or list", () => {
    assert.equal(reducers.removeItem(base, { id: "a", index: 9 }), base);
    assert.equal(reducers.removeItem(base, { id: "zz", index: 0 }), base);
  });

  it("importLists appends to a visitor's own lists, under new ids", () => {
    const next = reducers.importLists(base, {
      lists: [{ name: "Places", items: ["Lisbon", "Rome"] }],
    });
    assert.equal(next.lists.length, 2);
    assert.equal(next.lists[0], base.lists[0]);
    assert.equal(next.lists[1].name, "Places");
    assert.notEqual(next.lists[1].id, "a");
    assert.deepEqual(parseItems(next.lists[1].itemsCsv), ["Lisbon", "Rome"]);
    assert.equal(next.results.a, "y");
  });

  it("importLists replaces the untouched example list", () => {
    const fresh = reducers.addList({ lists: [], results: {} });
    assert.equal(isDefaultState(fresh), false); // an empty "New list" is not it
    const seed = {
      lists: [
        {
          id: "s",
          name: "Randomize",
          itemsCsv:
            "Banana, Orange, Pear, Apricot, Apple, Avocado, Blackberries, Blackcurrant, Blueberries, Boysenberries, Cherry, Chokeberry, Cranberry, Durian, Elderberry",
        },
      ],
      results: { s: "Pear" },
    };
    assert.equal(isDefaultState(seed), true);
    const next = reducers.importLists(seed, {
      lists: [{ name: "Places", items: ["Lisbon"] }],
    });
    assert.deepEqual(next.lists.map((l) => l.name), ["Places"]);
    assert.deepEqual(next.results, {});
  });

  it("an edited example list is the visitor's own and is kept", () => {
    const edited = { lists: [{ id: "s", name: "Randomize", itemsCsv: "Banana" }], results: {} };
    assert.equal(isDefaultState(edited), false);
    assert.equal(reducers.importLists(edited, { lists: [{ name: "P", items: ["x"] }] }).lists.length, 2);
  });

  it("replaceItem changes one item in place", () => {
    const next = reducers.replaceItem(base, { id: "a", index: 0, text: "z" });
    assert.deepEqual(parseItems(next.lists[0].itemsCsv), ["z", "y", "x"]);
    assert.equal(next.results.a, "y");
  });

  it("replaceItem can split into several items or remove the item", () => {
    const split = reducers.replaceItem(base, { id: "a", index: 1, text: "p, q" });
    assert.deepEqual(parseItems(split.lists[0].itemsCsv), ["x", "p", "q", "x"]);
    assert.equal(Object.hasOwn(split.results, "a"), false); // "y" is gone
    const gone = reducers.replaceItem(base, { id: "a", index: 2, text: "  " });
    assert.deepEqual(parseItems(gone.lists[0].itemsCsv), ["x", "y"]);
  });

  it("replaceItem with the same text or a bad index is a no-op", () => {
    assert.equal(reducers.replaceItem(base, { id: "a", index: 1, text: " y " }), base);
    assert.equal(reducers.replaceItem(base, { id: "a", index: 7, text: "q" }), base);
  });
});
