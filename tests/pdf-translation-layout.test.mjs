import test from "node:test";
import assert from "node:assert/strict";
import { planPdfTranslationLayout } from "../src/lib/translation/pdf-translation-layout.mjs";

const page = (blocks) => ({ pageNumber: 1, width: 600, height: 800, source: "text", blocks });

test("keeps short translated text inside the original page box", () => {
  const result = planPdfTranslationLayout(
    [page([{ id: "a", text: "Hello", x: 0.1, y: 0.1, width: 0.3, height: 0.03, fontSize: 12, background: { status: "approved", reason: "human-approved" } }])],
    { a: "Привет" },
  );
  assert.equal(result.summary.fitCount, 1);
  assert.equal(result.summary.reviewCount, 0);
  assert.equal(result.summary.readyForPdfWriter, true);
  assert.deepEqual(result.pages[0].blocks[0].lines, ["Привет"]);
  assert.equal(result.pages[0].blocks[0].x, 0.1);
  assert.equal(result.pages[0].blocks[0].y, 0.1);
});

test("wraps translated text only when the original box has enough height", () => {
  const result = planPdfTranslationLayout(
    [page([{ id: "a", text: "Short", x: 0.1, y: 0.1, width: 0.18, height: 0.12, fontSize: 12 }])],
    { a: "A translated sentence with several words" },
  );
  const block = result.pages[0].blocks[0];
  assert.ok(block.lines.length > 1);
  assert.equal(block.status, "fit");
  assert.ok(block.requiredHeight <= block.height * 800);
});

test("flags text that cannot fit instead of enlarging or moving the source box", () => {
  const result = planPdfTranslationLayout(
    [page([{ id: "a", text: "Hi", x: 0.1, y: 0.1, width: 0.08, height: 0.02, fontSize: 12 }])],
    { a: "An extraordinarilylongunbreakableword" },
  );
  const block = result.pages[0].blocks[0];
  assert.equal(block.status, "needs-review");
  assert.equal(block.reason, "translated-text-overflows-source-box");
  assert.equal(block.x, 0.1);
  assert.equal(block.width, 0.08);
  assert.equal(result.summary.readyForPdfWriter, false);
});

test("marks missing translations and overlapping source geometry for review", () => {
  const result = planPdfTranslationLayout(
    [page([
      { id: "a", text: "One", x: 0.1, y: 0.1, width: 0.3, height: 0.04, fontSize: 10 },
      { id: "b", text: "Two", x: 0.2, y: 0.11, width: 0.3, height: 0.04, fontSize: 10 },
      { id: "c", text: "Three", x: 0.1, y: 0.3, width: 0.3, height: 0.04, fontSize: 10 },
    ])],
    { a: "Один", b: "Два" },
  );
  assert.equal(result.pages[0].blocks[0].reason, "source-text-boxes-overlap");
  assert.equal(result.pages[0].blocks[1].reason, "source-text-boxes-overlap");
  assert.equal(result.pages[0].blocks[2].status, "missing");
  assert.equal(result.summary.reviewCount, 2);
  assert.equal(result.summary.missingCount, 1);
  assert.equal(result.summary.readyForPdfWriter, false);
});

test("rejects malformed page geometry", () => {
  assert.throws(
    () => planPdfTranslationLayout([{ pageNumber: 0, width: 0, height: 100, blocks: [] }], {}),
    /геометрией/,
  );
});

test("wraps unspaced CJK translations by character instead of treating the sentence as one word", () => {
  const result = planPdfTranslationLayout(
    [page([{ id: "cjk", text: "短文", x: 0.1, y: 0.1, width: 0.06, height: 0.12, fontSize: 12 }])],
    { cjk: "这是一个没有空格的长句子" },
  );
  const block = result.pages[0].blocks[0];
  assert.ok(block.lines.length > 1);
  assert.equal(block.status, "fit");
});

test("requires explicit human approval of every page background before writer readiness", () => {
  const result = planPdfTranslationLayout(
    [page([{ id: "a", text: "Hello", x: 0.1, y: 0.1, width: 0.3, height: 0.03, fontSize: 12, background: { status: "candidate-review-required", reason: "uniform-local-background-requires-visual-approval" } }])],
    { a: "Привет" },
  );
  assert.equal(result.summary.fitCount, 1);
  assert.equal(result.summary.backgroundApprovedCount, 0);
  assert.equal(result.summary.backgroundReviewCount, 1);
  assert.equal(result.summary.readyForPdfWriter, false);
});
