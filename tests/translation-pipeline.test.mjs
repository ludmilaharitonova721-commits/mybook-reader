import test from "node:test";
import assert from "node:assert/strict";
import { translateDocumentBlocks, verifyTranslatedBlocks } from "../src/lib/translation/pipeline.mjs";

test("translates blocks in place while retaining order and metadata", async () => {
  const source = [
    { id: "p1", type: "paragraph", style: "Heading1", text: "Hello" },
    { id: "p2", type: "paragraph", style: "Body", text: "World" },
    { id: "t1", type: "table", rows: 2, text: "Cell" },
  ];
  const result = await translateDocumentBlocks(source, async (items) => items.map((value) => `ru:${value}`));
  assert.deepEqual(result.map((item) => item.text), ["ru:Hello", "ru:World", "ru:Cell"]);
  assert.equal(verifyTranslatedBlocks(source, result), true);
  assert.deepEqual(source.map((item) => item.text), ["Hello", "World", "Cell"]);
});

test("deduplicates identical fragments and restores each occurrence", async () => {
  let calls = 0;
  const result = await translateDocumentBlocks([
    { id: "a", text: "Repeat" },
    { id: "b", text: "Repeat" },
  ], async (items) => { calls += 1; return items.map((value) => value.toUpperCase()); });
  assert.equal(calls, 1);
  assert.deepEqual(result.map((item) => item.text), ["REPEAT", "REPEAT"]);
});

test("recovers from a failed multi-item batch by splitting it", async () => {
  const calls = [];
  const result = await translateDocumentBlocks([
    { id: "a", text: "one" },
    { id: "b", text: "two" },
    { id: "c", text: "three" },
  ], async (items) => {
    calls.push(items.length);
    if (items.length > 1) throw new Error("batch rejected");
    return [`ok:${items[0]}`];
  });
  assert.deepEqual(result.map((item) => item.text), ["ok:one", "ok:two", "ok:three"]);
  assert.ok(calls.includes(3));
  assert.ok(calls.includes(1));
});

test("retries a single failed fragment once", async () => {
  let attempts = 0;
  const result = await translateDocumentBlocks([{ id: "a", text: "one" }], async (items) => {
    attempts += 1;
    if (attempts === 1) throw new Error("temporary");
    return [`ok:${items[0]}`];
  });
  assert.equal(attempts, 2);
  assert.equal(result[0].text, "ok:one");
});

test("rejects incomplete provider responses instead of dropping text", async () => {
  await assert.rejects(
    translateDocumentBlocks([{ id: "a", text: "one" }], async () => []),
    /неполный|пустой/i,
  );
});

test("rejects duplicate block ids and preserves empty blocks", async () => {
  await assert.rejects(
    translateDocumentBlocks([{ id: "x", text: "a" }, { id: "x", text: "b" }], async (items) => items),
    /повторный/,
  );
  const result = await translateDocumentBlocks([
    { id: "a", text: "  " },
    { id: "b", text: "Hello" },
  ], async (items) => items.map(() => "Привет"));
  assert.equal(result[0].text, "  ");
  assert.equal(result[1].text, "Привет");
});

test("keeps exact source whitespace across chunk boundaries", async () => {
  const original = "alpha ".repeat(80) + "omega";
  const result = await translateDocumentBlocks([{ id: "long", text: original }], async (items) => items, { charBudget: 256 });
  assert.equal(result[0].text, original);
});

test("honors abort before making provider calls", async () => {
  const controller = new AbortController();
  controller.abort();
  let called = false;
  await assert.rejects(
    translateDocumentBlocks([{ id: "a", text: "Hello" }], async (items) => { called = true; return items; }, { signal: controller.signal }),
    { name: "AbortError" },
  );
  assert.equal(called, false);
});

test("prefers real paragraph boundaries when splitting long blocks", async () => {
  const first = "A".repeat(140);
  const second = "B".repeat(140);
  const original = first + "\n\n" + second;
  const calls = [];
  const result = await translateDocumentBlocks(
    [{ id: "paragraphs", text: original }],
    async (items) => { calls.push(...items); return items; },
    { charBudget: 256 },
  );
  assert.equal(result[0].text, original);
  assert.equal(calls[0], first + "\n\n");
  assert.equal(calls[1], second);
});
