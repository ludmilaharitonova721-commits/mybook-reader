import test from "node:test";
import assert from "node:assert/strict";
import { buildOcrPageLayout, extractNativePdfPageLayout } from "../src/lib/translation/pdf-layout.mjs";

test("OCR words are grouped into ordered lines with normalized page coordinates", () => {
  const page = buildOcrPageLayout([
    { text: "world", confidence: 92, bbox: { x0: 60, y0: 10, x1: 110, y1: 30 }, block_num: 1, par_num: 1, line_num: 1, word_num: 2 },
    { text: "Hello", confidence: 96, bbox: { x0: 10, y0: 10, x1: 55, y1: 30 }, block_num: 1, par_num: 1, line_num: 1, word_num: 1 },
    { text: "Next", confidence: 88, bbox: { x0: 10, y0: 45, x1: 50, y1: 65 }, block_num: 1, par_num: 1, line_num: 2, word_num: 1 },
    { text: "outside", confidence: 80, bbox: { x0: -10, y0: 80, x1: 20, y1: 100 }, block_num: 2, par_num: 1, line_num: 1, word_num: 1 },
    { text: "", confidence: 0, bbox: { x0: 0, y0: 0, x1: 0, y1: 0 }, block_num: 3, par_num: 1, line_num: 1, word_num: 1 },
  ], { pageNumber: 2, width: 200, height: 100 });
  assert.equal(page.source, "ocr");
  assert.equal(page.blocks.length, 3);
  assert.equal(page.blocks[0].text, "Hello world");
  assert.equal(page.blocks[0].x, 0.05);
  assert.equal(page.blocks[0].y, 0.1);
  assert.equal(page.blocks[0].width, 0.5);
  assert.equal(page.blocks[0].height, 0.2);
  assert.equal(page.blocks[0].confidence, 94);
  assert.equal(page.blocks[2].x, 0);
  assert.equal(page.blocks[2].width, 0.1);
});

test("native PDF text items retain positioned lines and deterministic reading order", async () => {
  const page = await extractNativePdfPageLayout({
    getViewport: () => ({ width: 200, height: 300 }),
    getTextContent: async () => ({
      items: [
        { str: "world", transform: [10, 0, 0, 10, 55, 260], width: 35, height: 10 },
        { str: "Hello", transform: [10, 0, 0, 10, 10, 260], width: 35, height: 10 },
        { str: "Second line", transform: [10, 0, 0, 10, 10, 230], width: 70, height: 10 },
        { str: "", transform: [10, 0, 0, 10, 0, 0], width: 0, height: 0 },
      ],
    }),
  }, 1);
  assert.equal(page.blocks.length, 2);
  assert.equal(page.blocks[0].text, "Hello world");
  assert.equal(page.blocks[0].x, 0.05);
  assert.equal(page.blocks[0].y, 0.1);
  assert.equal(page.blocks[1].text, "Second line");
  assert.equal(page.blocks[1].y, 0.2);
});

test("OCR layout rejects invalid page dimensions", () => {
  assert.throws(() => buildOcrPageLayout([], { pageNumber: 1, width: 0, height: 100 }), /размеры/i);
});
