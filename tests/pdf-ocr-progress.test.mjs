import test from "node:test";
import assert from "node:assert/strict";
import { mergeOcrPageLayouts, parseOcrPageText, serializeOcrPageText } from "../src/lib/translation/pdf-ocr-progress.mjs";

test("serializes and restores OCR page checkpoints in numeric order, including blank pages", () => {
  const pages = new Map([[3, "Третья страница"], [1, "Первая страница"], [2, ""]]);
  const serialized = serializeOcrPageText(pages);
  assert.equal(serialized, "[Страница 1]\nПервая страница\n\n[Страница 2]\n\n[Страница 3]\nТретья страница");
  assert.deepEqual([...parseOcrPageText(serialized)], [[1, "Первая страница"], [2, ""], [3, "Третья страница"]]);
});

test("merges a page checkpoint without duplicating its page number", () => {
  const existing = [
    { pageNumber: 1, width: 10, height: 10, source: "ocr", blocks: [] },
    { pageNumber: 3, width: 10, height: 10, source: "ocr", blocks: [] },
  ];
  const updated = mergeOcrPageLayouts(existing, { pageNumber: 3, width: 20, height: 20, source: "text", blocks: [] });
  assert.deepEqual(updated.map((page) => page.pageNumber), [1, 3]);
  assert.equal(updated[1].width, 20);
});

test("rejects malformed OCR checkpoint inputs", () => {
  assert.throws(() => serializeOcrPageText([]), /карта/);
  assert.throws(() => mergeOcrPageLayouts([], { pageNumber: 0 }), /контрольная точка/);
});
