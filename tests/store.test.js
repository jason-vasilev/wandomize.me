import { test, describe } from "node:test";
import assert from "node:assert/strict";

import { createStore, parseItems, reducers } from "../src/store.js";

const list = (id, itemsCsv = "", name = id) => ({ id, name, itemsCsv });
const state = (lists, results = {}) => ({ lists, results });

describe("module", () => {
  test("imports in Node and exports the pure pieces", () => {
    assert.equal(typeof createStore, "function");
    assert.equal(typeof parseItems, "function");
    assert.deepEqual(Object.keys(reducers).sort(), [
      "addItems",
      "addList",
      "importLists",
      "randomize",
      "removeItem",
      "removeList",
      "removePicked",
      "renameList",
      "replaceItem",
      "restoreList",
      "setItems",
    ]);
  });
});

describe("parseItems", () => {
  test("splits on commas", () => {
    assert.deepEqual(parseItems("a, b,c"), ["a", "b", "c"]);
  });

  test("splits on newlines", () => {
    assert.deepEqual(parseItems("a\nb\nc"), ["a", "b", "c"]);
  });

  test("splits on commas and newlines together", () => {
    assert.deepEqual(parseItems("a, b\nc,d\n e "), ["a", "b", "c", "d", "e"]);
  });

  test("splits on CRLF", () => {
    assert.deepEqual(parseItems("a\r\nb\r\nc"), ["a", "b", "c"]);
  });

  test("trims and drops empties", () => {
    assert.deepEqual(parseItems(" a ,, \n\n , b \r\n"), ["a", "b"]);
    assert.deepEqual(parseItems(""), []);
    assert.deepEqual(parseItems("  \n , \r\n"), []);
  });

  test("keeps inner spaces and duplicates", () => {
    assert.deepEqual(parseItems("ice cream, ice cream"), [
      "ice cream",
      "ice cream",
    ]);
  });

  test("strips bullets", () => {
    assert.deepEqual(parseItems("- a\n* b\n• c\n  - d"), ["a", "b", "c", "d"]);
  });

  test("strips numbering", () => {
    assert.deepEqual(parseItems("1. a\n2) b\n10. c\n 11)  d"), [
      "a",
      "b",
      "c",
      "d",
    ]);
  });

  test("drops a marker that has no item after it", () => {
    assert.deepEqual(parseItems("- a\n- \n1. \n- b"), ["a", "b"]);
  });

  test("strips one marker only", () => {
    assert.deepEqual(parseItems("- - a"), ["- a"]);
  });

  test("leaves real items alone", () => {
    assert.deepEqual(parseItems("7 Up\n3.5mm cable\n-5 degrees"), [
      "7 Up",
      "3.5mm cable",
      "-5 degrees",
    ]);
    assert.deepEqual(parseItems("*bold*, 1.5, 2)x, a - b, 42"), [
      "*bold*",
      "1.5",
      "2)x",
      "a - b",
      "42",
    ]);
  });

  test("copes with a missing value", () => {
    assert.deepEqual(parseItems(undefined), []);
    assert.deepEqual(parseItems(null), []);
  });
});

describe("addList", () => {
  test("appends an empty list with a new id", () => {
    const before = state([list("a", "x")], { a: "x" });
    const after = reducers.addList(before, { type: "addList" });
    assert.equal(after.lists.length, 2);
    assert.equal(after.lists[0], before.lists[0]);
    assert.equal(after.lists[1].name, "New list");
    assert.equal(after.lists[1].itemsCsv, "");
    assert.equal(typeof after.lists[1].id, "string");
    assert.notEqual(after.lists[1].id, "a");
    assert.deepEqual(after.results, { a: "x" });
    assert.equal(before.lists.length, 1);
  });
});

describe("removeList", () => {
  test("removes the list and its result", () => {
    const before = state([list("a", "x"), list("b", "y")], { a: "x", b: "y" });
    const after = reducers.removeList(before, { type: "removeList", id: "a" });
    assert.deepEqual(after.lists, [list("b", "y")]);
    assert.deepEqual(after.results, { b: "y" });
  });

  test("keeps the last list", () => {
    const before = state([list("a", "x")], { a: "x" });
    const after = reducers.removeList(before, { type: "removeList", id: "a" });
    assert.equal(after, before);
  });
});

describe("restoreList", () => {
  const before = state([list("a"), list("b")]);
  const ids = (s) => s.lists.map((l) => l.id);

  test("inserts at the index", () => {
    const after = reducers.restoreList(before, { list: list("c"), index: 1 });
    assert.deepEqual(ids(after), ["a", "c", "b"]);
    assert.deepEqual(ids(before), ["a", "b"]);
  });

  test("clamps an index that is too high", () => {
    const after = reducers.restoreList(before, { list: list("c"), index: 99 });
    assert.deepEqual(ids(after), ["a", "b", "c"]);
  });

  test("clamps a negative index", () => {
    const after = reducers.restoreList(before, { list: list("c"), index: -3 });
    assert.deepEqual(ids(after), ["c", "a", "b"]);
  });
});

describe("renameList", () => {
  test("renames only the matching list", () => {
    const before = state([list("a"), list("b")]);
    const after = reducers.renameList(before, { id: "b", name: "Lunch" });
    assert.equal(after.lists[0], before.lists[0]);
    assert.equal(after.lists[1].name, "Lunch");
    assert.equal(before.lists[1].name, "b");
  });
});

describe("setItems", () => {
  test("updates only the matching list", () => {
    const before = state([list("a", "x"), list("b", "y")]);
    const after = reducers.setItems(before, { id: "a", itemsCsv: "p\nq" });
    assert.equal(after.lists[0].itemsCsv, "p\nq");
    assert.equal(after.lists[1], before.lists[1]);
    assert.equal(before.lists[0].itemsCsv, "x");
  });

  test("keeps the result while the picked item is still there", () => {
    const before = state([list("a", "x, y")], { a: "y" });
    const after = reducers.setItems(before, { id: "a", itemsCsv: "- y\n- z" });
    assert.deepEqual(after.results, { a: "y" });
  });

  test("drops the result when the picked item is gone", () => {
    const before = state([list("a", "x, y"), list("b", "k")], {
      a: "y",
      b: "k",
    });
    const after = reducers.setItems(before, { id: "a", itemsCsv: "x, z" });
    assert.deepEqual(after.results, { b: "k" });
    assert.deepEqual(before.results, { a: "y", b: "k" });
  });

  test("drops the result when the text is cleared", () => {
    const before = state([list("a", "x")], { a: "x" });
    const after = reducers.setItems(before, { id: "a", itemsCsv: "" });
    assert.deepEqual(after.results, {});
  });

  test("leaves results alone when the list has none", () => {
    const before = state([list("a", "x"), list("b", "k")], { b: "k" });
    const after = reducers.setItems(before, { id: "a", itemsCsv: "z" });
    assert.equal(after.results, before.results);
  });
});

describe("removePicked", () => {
  test("does nothing when the list has no result", () => {
    const before = state([list("a", "x, y")], {});
    const after = reducers.removePicked(before, { id: "a" });
    assert.equal(after, before);
  });

  test("removes the picked item and the result, joined with commas", () => {
    const before = state([list("a", "x, y,z"), list("b", "k")], {
      a: "y",
      b: "k",
    });
    const after = reducers.removePicked(before, { id: "a" });
    assert.equal(after.lists[0].itemsCsv, "x, z");
    assert.equal(after.lists[1], before.lists[1]);
    assert.deepEqual(after.results, { b: "k" });
    assert.equal(before.lists[0].itemsCsv, "x, y,z");
  });

  test("joins with newlines when the text had a newline", () => {
    const before = state([list("a", "- x\n- y\n- z")], { a: "y" });
    const after = reducers.removePicked(before, { id: "a" });
    assert.equal(after.lists[0].itemsCsv, "x\nz");
  });

  test("joins with newlines for CRLF text", () => {
    const before = state([list("a", "x\r\ny\r\nz")], { a: "x" });
    const after = reducers.removePicked(before, { id: "a" });
    assert.equal(after.lists[0].itemsCsv, "y\nz");
  });

  test("removes only the first of two equal items", () => {
    const before = state([list("a", "x, y, x, y")], { a: "y" });
    const after = reducers.removePicked(before, { id: "a" });
    assert.equal(after.lists[0].itemsCsv, "x, x, y");
  });

  test("empties the list when the last item is picked", () => {
    const before = state([list("a", "x")], { a: "x" });
    const after = reducers.removePicked(before, { id: "a" });
    assert.equal(after.lists[0].itemsCsv, "");
    assert.deepEqual(after.results, {});
  });

  test("keeps the text but drops the result when the item is not found", () => {
    const before = state([list("a", "- x\n- y")], { a: "gone" });
    const after = reducers.removePicked(before, { id: "a" });
    assert.equal(after.lists[0], before.lists[0]);
    assert.deepEqual(after.results, {});
  });
});

describe("randomize", () => {
  test("picks a member of each list", () => {
    const before = state([list("a", "x, y, z"), list("b", "1. p\n2. q")]);
    for (let i = 0; i < 50; i++) {
      const after = reducers.randomize(before, { type: "randomize" });
      assert.ok(["x", "y", "z"].includes(after.results.a));
      assert.ok(["p", "q"].includes(after.results.b));
      assert.equal(after.lists, before.lists);
    }
  });

  test("gives no result for a list with no items", () => {
    const before = state([list("a", "x"), list("b", ""), list("c", " ,\n")], {
      b: "old",
      c: "old",
    });
    const after = reducers.randomize(before, { type: "randomize" });
    assert.deepEqual(after.results, { a: "x" });
  });
});
