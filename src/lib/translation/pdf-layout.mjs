/**
 * Tesseract.js v6 exposes hierarchy under blocks/paragraphs/lines/words.
 * Some builds additionally expose a flat words array. Normalize both shapes.
 */
export function flattenTesseractWords(data) {
  if (!data || typeof data !== "object") return [];
  const output = [];
  if (Array.isArray(data.blocks)) {
    data.blocks.forEach((block, blockIndex) => {
      (block.paragraphs ?? []).forEach((paragraph, paragraphIndex) => {
        (paragraph.lines ?? []).forEach((line, lineIndex) => {
          (line.words ?? []).forEach((word, wordIndex) => {
            output.push({
              ...word,
              block_num: blockIndex + 1,
              par_num: paragraphIndex + 1,
              line_num: lineIndex + 1,
              word_num: wordIndex + 1,
            });
          });
        });
      });
    });
  }
  if (output.length === 0 && Array.isArray(data.words)) {
    data.words.forEach((word, index) => {
      output.push({
        ...word,
        block_num: word.block_num ?? 1,
        par_num: word.par_num ?? 1,
        line_num: word.line_num ?? Math.round(((Number(word.bbox?.y0) || 0) + (Number(word.bbox?.y1) || 0)) / (2 * Math.max(4, ((Number(word.bbox?.y1) || 0) - (Number(word.bbox?.y0) || 0)) * 0.7))),
        word_num: word.word_num ?? index + 1,
      });
    });
  }
  return output;
}

/**
 * Normalizes OCR word boxes into stable, page-relative text lines.
 * Coordinates use a top-left origin and values from 0 to 1 so they can be
 * mapped back to the original PDF page regardless of render scale.
 */
function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function validBox(box, width, height) {
  if (!box || ![box.x0, box.y0, box.x1, box.y1].every(Number.isFinite)) return null;
  const x0 = clamp(Math.min(box.x0, box.x1), 0, width);
  const y0 = clamp(Math.min(box.y0, box.y1), 0, height);
  const x1 = clamp(Math.max(box.x0, box.x1), 0, width);
  const y1 = clamp(Math.max(box.y0, box.y1), 0, height);
  if (x1 <= x0 || y1 <= y0) return null;
  return { x0, y0, x1, y1 };
}

/**
 * @param {Array<{text?:string,confidence?:number,bbox?:{x0:number,y0:number,x1:number,y1:number},block_num?:number,par_num?:number,line_num?:number,word_num?:number}>} words
 * @param {{pageNumber:number,width:number,height:number}} page
 */
export function buildOcrPageLayout(words, page) {
  if (!Array.isArray(words)) throw new TypeError("Ожидался список OCR-слов.");
  const { pageNumber, width, height } = page ?? {};
  if (!Number.isInteger(pageNumber) || pageNumber < 1 || !Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0) {
    throw new TypeError("Некорректные размеры OCR-страницы.");
  }
  const lines = new Map();
  for (const word of words) {
    const text = typeof word?.text === "string" ? word.text.trim() : "";
    const bbox = validBox(word?.bbox, width, height);
    if (!text || !bbox) continue;
    const key = [word.block_num ?? 0, word.par_num ?? 0, word.line_num ?? 0].join(":");
    const line = lines.get(key) ?? { words: [], x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, confidence: 0, count: 0 };
    line.words.push({ text, x0: bbox.x0, word_num: Number(word.word_num) || 0 });
    line.x0 = Math.min(line.x0, bbox.x0);
    line.y0 = Math.min(line.y0, bbox.y0);
    line.x1 = Math.max(line.x1, bbox.x1);
    line.y1 = Math.max(line.y1, bbox.y1);
    const confidence = Number(word.confidence);
    if (Number.isFinite(confidence)) { line.confidence += confidence; line.count += 1; }
    lines.set(key, line);
  }
  return {
    pageNumber,
    width,
    height,
    source: "ocr",
    blocks: [...lines.values()]
      .map((line, index) => {
        line.words.sort((a, b) => a.x0 - b.x0 || a.word_num - b.word_num);
        return {
          id: `pdf-${pageNumber}-ocr-${index + 1}`,
          pageNumber,
          text: line.words.map((word) => word.text).join(" "),
          x: line.x0 / width,
          y: line.y0 / height,
          width: (line.x1 - line.x0) / width,
          height: (line.y1 - line.y0) / height,
          confidence: line.count ? line.confidence / line.count : null,
          source: "ocr",
        };
      })
      .sort((a, b) => a.y - b.y || a.x - b.x),
  };
}

/**
 * Extracts native PDF.js text items into positioned lines without changing
 * their page geometry. Each output box is normalized to page dimensions.
 */
export async function extractNativePdfPageLayout(page, pageNumber) {
  if (!page || !Number.isInteger(pageNumber) || pageNumber < 1) throw new TypeError("Некорректная PDF-страница.");
  const viewport = page.getViewport({ scale: 1 });
  if (!Number.isFinite(viewport.width) || viewport.width <= 0 || !Number.isFinite(viewport.height) || viewport.height <= 0) {
    throw new Error("PDF-страница имеет некорректный размер.");
  }
  const content = await page.getTextContent();
  const items = (content.items ?? []).filter((item) =>
    typeof item.str === "string" && item.str.trim() &&
    Array.isArray(item.transform) && item.transform.length >= 6 &&
    Number.isFinite(item.transform[4]) && Number.isFinite(item.transform[5]) &&
    Number.isFinite(item.width) && item.width > 0,
  ).map((item) => {
    const fontSize = Math.max(1, Math.hypot(item.transform[2], item.transform[3]) || item.height || 10);
    const height = Math.max(1, Number(item.height) || fontSize);
    const origin = typeof viewport.convertToViewportPoint === "function"
      ? viewport.convertToViewportPoint(item.transform[4], item.transform[5])
      : [item.transform[4], viewport.height - item.transform[5]];
    const right = typeof viewport.convertToViewportPoint === "function"
      ? viewport.convertToViewportPoint(item.transform[4] + item.width, item.transform[5])
      : [item.transform[4] + item.width, viewport.height - item.transform[5]];
    const top = typeof viewport.convertToViewportPoint === "function"
      ? viewport.convertToViewportPoint(item.transform[4], item.transform[5] + height)
      : [item.transform[4], viewport.height - item.transform[5] - height];
    const bottom = typeof viewport.convertToViewportPoint === "function"
      ? viewport.convertToViewportPoint(item.transform[4] + item.width, item.transform[5] + height)
      : [item.transform[4] + item.width, viewport.height - item.transform[5] - height];
    const xs = [origin[0], right[0], top[0], bottom[0]];
    const ys = [origin[1], right[1], top[1], bottom[1]];
    return {
      text: item.str,
      x0: clamp(Math.min(...xs), 0, viewport.width),
      x1: clamp(Math.max(...xs), 0, viewport.width),
      baseline: origin[1],
      y0: clamp(Math.min(...ys), 0, viewport.height),
      y1: clamp(Math.max(...ys), 0, viewport.height),
      fontSize,
    };
  });
  items.sort((a, b) => a.baseline - b.baseline || a.x0 - b.x0);
  const lines = [];
  for (const item of items) {
    let line = lines.find((candidate) =>
      Math.abs(candidate.baseline - item.baseline) <= Math.max(1.5, Math.min(candidate.fontSize, item.fontSize) * 0.35) &&
      item.x0 - candidate.x1 <= Math.max(2, Math.min(candidate.fontSize, item.fontSize) * 2.5),
    );
    if (!line) {
      line = { items: [], baseline: item.baseline, fontSize: item.fontSize, x0: item.x0, x1: item.x1, y0: item.y0, y1: item.y1 };
      lines.push(line);
    }
    line.items.push(item);
    line.x0 = Math.min(line.x0, item.x0);
    line.x1 = Math.max(line.x1, item.x1);
    line.y0 = Math.min(line.y0, item.y0);
    line.y1 = Math.max(line.y1, item.y1);
    line.fontSize = Math.max(line.fontSize, item.fontSize);
  }
  const blocks = lines.map((line, index) => {
    line.items.sort((a, b) => a.x0 - b.x0);
    let text = "";
    let previous = null;
    for (const item of line.items) {
      if (previous && item.x0 - previous.x1 > Math.max(1, line.fontSize * 0.2) && !/\s$/.test(text)) text += " ";
      text += item.text;
      previous = item;
    }
    return {
      id: `pdf-${pageNumber}-text-${index + 1}`,
      pageNumber,
      text: text.trim(),
      x: clamp(line.x0 / viewport.width, 0, 1),
      y: clamp(line.y0 / viewport.height, 0, 1),
      width: clamp((line.x1 - line.x0) / viewport.width, 0, 1),
      height: clamp((line.y1 - line.y0) / viewport.height, 0, 1),
      fontSize: line.fontSize,
      source: "text",
    };
  }).filter((block) => block.text);
  blocks.sort((a, b) => a.y - b.y || a.x - b.x);
  return { pageNumber, width: viewport.width, height: viewport.height, source: "text", blocks };
}
