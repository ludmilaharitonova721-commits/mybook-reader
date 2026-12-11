import test from "node:test";
import assert from "node:assert/strict";
import { buildOcrPageLayout, extractNativePdfPageLayout, flattenTesseractWords } from "../src/lib/translation/pdf-layout.mjs";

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

function makeMinimalPdf() {
  const stream = "BT /F1 12 Tf 20 260 Td (Hello world) Tj ET";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
  ];
  let body = "%PDF-1.4\n";
  const offsets = [0];
  for (let index = 0; index < objects.length; index += 1) {
    offsets.push(Buffer.byteLength(body));
    body += `${index + 1} 0 obj\n${objects[index]}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(body);
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) body += `${String(offset).padStart(10, "0")} 00000 n \n`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return new Uint8Array(Buffer.from(body, "binary"));
}

test("native PDF extraction works against a real PDF.js document", async () => {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const loadingTask = pdfjs.getDocument({ data: makeMinimalPdf(), disableFontFace: true, useSystemFonts: true });
  const document = await loadingTask.promise;
  try {
    assert.equal(document.numPages, 1);
    const page = await document.getPage(1);
    const layout = await extractNativePdfPageLayout(page, 1);
    assert.equal(layout.blocks.length, 1);
    assert.match(layout.blocks[0].text, /Hello world/);
    assert.ok(layout.blocks[0].x > 0 && layout.blocks[0].x < 0.2);
    assert.ok(layout.blocks[0].y > 0 && layout.blocks[0].y < 0.2);
  } finally {
    await document.destroy();
  }
});

test("Tesseract nested blocks preserve paragraph and line grouping", () => {
  const words = flattenTesseractWords({
    blocks: [{
      paragraphs: [{
        lines: [
          { words: [
            { text: "First", confidence: 90, bbox: { x0: 0, y0: 0, x1: 30, y1: 10 } },
            { text: "line", confidence: 90, bbox: { x0: 35, y0: 0, x1: 55, y1: 10 } },
          ] },
          { words: [{ text: "Second", confidence: 80, bbox: { x0: 0, y0: 15, x1: 35, y1: 25 } }] },
        ],
      }],
    }],
  });
  const page = buildOcrPageLayout(words, { pageNumber: 1, width: 100, height: 100 });
  assert.deepEqual(page.blocks.map((block) => block.text), ["First line", "Second"]);
  assert.equal(page.blocks[0].confidence, 90);
  assert.equal(page.blocks[1].y, 0.15);
});

test("flat OCR words without hierarchy are grouped by their vertical position", () => {
  const words = flattenTesseractWords({
    words: [
      { text: "Top", confidence: 90, bbox: { x0: 0, y0: 10, x1: 20, y1: 20 } },
      { text: "line", confidence: 90, bbox: { x0: 25, y0: 10, x1: 45, y1: 20 } },
      { text: "Bottom", confidence: 90, bbox: { x0: 0, y0: 50, x1: 35, y1: 60 } },
    ],
  });
  const page = buildOcrPageLayout(words, { pageNumber: 1, width: 100, height: 100 });
  assert.deepEqual(page.blocks.map((block) => block.text), ["Top line", "Bottom"]);
});

test("native text extraction does not merge distant columns into one line", async () => {
  const page = await extractNativePdfPageLayout({
    getViewport: () => ({ width: 400, height: 300 }),
    getTextContent: async () => ({
      items: [
        { str: "Left", transform: [10, 0, 0, 10, 10, 260], width: 20, height: 10 },
        { str: "Right", transform: [10, 0, 0, 10, 300, 260], width: 30, height: 10 },
      ],
    }),
  }, 1);
  assert.equal(page.blocks.length, 2);
  assert.deepEqual(page.blocks.map((block) => block.text), ["Left", "Right"]);
});

test("native PDF text geometry follows rotated page viewport coordinates", async () => {
  const page = await extractNativePdfPageLayout({
    getViewport: () => ({
      width: 300,
      height: 200,
      convertToViewportPoint: (x, y) => [y, 200 - x],
    }),
    getTextContent: async () => ({
      items: [{ str: "Rotated", transform: [10, 0, 0, 10, 20, 50], width: 30, height: 10 }],
    }),
  }, 1);
  assert.equal(page.blocks.length, 1);
  assert.equal(page.blocks[0].x, 50 / 300);
  assert.equal(page.blocks[0].y, 150 / 200);
  assert.equal(page.blocks[0].width, 10 / 300);
  assert.equal(page.blocks[0].height, 30 / 200);
});
