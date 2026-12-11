import test from "node:test";
import assert from "node:assert/strict";
import { translatePdfPageLayouts } from "../src/lib/translation/pdf-translation.mjs";

test("translates PDF text in stable order and returns page-positioned fit results", async () => {
  const pages = [{
    pageNumber: 1,
    width: 600,
    height: 800,
    source: "text",
    blocks: [
      { id: "p1-a", text: "Hello", x: 0.1, y: 0.1, width: 0.3, height: 0.03, fontSize: 12, source: "text", background: { status: "approved", reason: "human-approved" } },
      { id: "p1-b", text: "World", x: 0.1, y: 0.2, width: 0.3, height: 0.03, fontSize: 12, source: "text", background: { status: "approved", reason: "human-approved" } },
    ],
  }];
  const calls = [];
  const result = await translatePdfPageLayouts(pages, async (texts) => {
    calls.push([...texts]);
    return texts.map((text) => text === "Hello" ? "Привет" : "Мир");
  });
  assert.deepEqual(calls, [["Hello", "World"]]);
  assert.deepEqual(result.translatedBlocks.map((block) => block.text), ["Привет", "Мир"]);
  assert.equal(result.sourceBlockCount, 2);
  assert.equal(result.translationComplete, true);
  assert.equal(result.layoutApprovedForWriter, true);
  assert.equal(result.exportAvailable, false);
  assert.equal(result.canExportWithoutReview, false);
  assert.equal(result.pages[0].blocks[0].x, 0.1);
});

test("refuses export readiness when translated text does not fit its source box", async () => {
  const pages = [{
    pageNumber: 1,
    width: 600,
    height: 800,
    source: "ocr",
    blocks: [{ id: "p1-a", text: "Hi", x: 0.1, y: 0.1, width: 0.08, height: 0.02, source: "ocr" }],
  }];
  const result = await translatePdfPageLayouts(pages, async () => ["An extraordinarilylongunbreakableword"]);
  assert.equal(result.translationComplete, true);
  assert.equal(result.canExportWithoutReview, false);
  assert.equal(result.pages[0].blocks[0].status, "needs-review");
});

test("does not send an empty scanned PDF to the translation provider", async () => {
  let called = false;
  await assert.rejects(
    translatePdfPageLayouts([{ pageNumber: 1, width: 100, height: 100, blocks: [] }], async () => {
      called = true;
      return [];
    }),
    /Сначала выполните OCR/,
  );
  assert.equal(called, false);
});

test("rejects repeated PDF text-block identities before translation", async () => {
  await assert.rejects(
    translatePdfPageLayouts([{
      pageNumber: 1,
      width: 100,
      height: 100,
      blocks: [
        { id: "same", text: "First", x: 0, y: 0, width: 0.2, height: 0.1 },
        { id: "same", text: "Second", x: 0, y: 0.2, width: 0.2, height: 0.1 },
      ],
    }], async (texts) => texts),
    /повторяющиеся идентификаторы/,
  );
});
