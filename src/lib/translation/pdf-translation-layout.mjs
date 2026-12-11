const MIN_FONT_SCALE = 0.68;
const DEFAULT_FONT_SCALE = 1;
const DEFAULT_LINE_HEIGHT = 1.05;

function estimateGlyphWidth(character) {
  if (/\s/.test(character)) return 0.28;
  if (/[ilI.,'’:;!|]/.test(character)) return 0.28;
  if (/[MW@#%&]/.test(character)) return 0.88;
  if (/[\u2e80-\u9fff\uac00-\ud7af]/u.test(character)) return 1;
  return 0.54;
}

function measureApproximate(text, fontSize) {
  return Array.from(text).reduce((width, character) => width + estimateGlyphWidth(character) * fontSize, 0);
}

function wrapText(text, maxWidth, fontSize) {
  const words = String(text).trim().split(/\s+/u).filter(Boolean);
  if (!words.length) return [];
  const lines = [];
  let current = "";
  for (const word of words) {
    if (measureApproximate(word, fontSize) > maxWidth) {
      if (current) {
        lines.push(current);
        current = "";
      }
      let chunk = "";
      for (const character of Array.from(word)) {
        const candidate = chunk + character;
        if (chunk && measureApproximate(candidate, fontSize) > maxWidth) {
          lines.push(chunk);
          chunk = character;
        } else {
          chunk = candidate;
        }
      }
      current = chunk;
      continue;
    }
    const candidate = current ? current + " " + word : word;
    if (measureApproximate(candidate, fontSize) <= maxWidth || !current) {
      current = candidate;
      continue;
    }
    lines.push(current);
    current = word;
  }
  if (current) lines.push(current);
  return lines;
}

function overlaps(a, b) {
  const horizontal = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const vertical = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return horizontal > 0.001 && vertical > 0.001;
}

/**
 * Builds a conservative, non-destructive placement plan for translated PDF
 * text. It never expands a source box or paints over page artwork. If a
 * translation cannot fit in the original box, the block is marked for review.
 *
 * This is a layout QA stage, not a PDF writer: it does not erase source text,
 * modify scanned backgrounds, embed fonts, or serialize a translated PDF.
 */
export function planPdfTranslationLayout(pages, translatedById, options = {}) {
  if (!Array.isArray(pages) || !translatedById || typeof translatedById !== "object") {
    throw new TypeError("Некорректные данные для компоновки перевода PDF.");
  }
  const minFontScale = Number.isFinite(options.minFontScale)
    ? Math.max(0.4, Math.min(1, options.minFontScale))
    : MIN_FONT_SCALE;
  const lineHeightRatio = Number.isFinite(options.lineHeightRatio) && options.lineHeightRatio > 0
    ? options.lineHeightRatio
    : DEFAULT_LINE_HEIGHT;
  const measure = typeof options.measureText === "function" ? options.measureText : measureApproximate;
  const plannedPages = [];
  const allStatuses = [];

  for (const page of pages) {
    if (!Number.isInteger(page?.pageNumber) || page.pageNumber < 1 ||
        !Number.isFinite(page.width) || page.width <= 0 ||
        !Number.isFinite(page.height) || page.height <= 0 ||
        !Array.isArray(page.blocks)) {
      throw new TypeError("PDF содержит страницу с некорректной геометрией.");
    }
    const plannedBlocks = page.blocks.map((block) => {
      const translatedText = translatedById[block.id];
      const geometryValid = [block.x, block.y, block.width, block.height].every(Number.isFinite) &&
        block.x >= 0 && block.y >= 0 && block.width > 0 && block.height > 0 &&
        block.x + block.width <= 1.001 && block.y + block.height <= 1.001;
      if (!geometryValid) {
        return { id: block.id, pageNumber: page.pageNumber, sourceText: block.text, translatedText: translatedText ?? "", status: "needs-review", reason: "invalid-source-geometry" };
      }
      if (typeof translatedText !== "string" || !translatedText.trim()) {
        return { id: block.id, pageNumber: page.pageNumber, sourceText: block.text, translatedText: "", x: block.x, y: block.y, width: block.width, height: block.height, status: "missing", reason: "translation-missing" };
      }
      const boxWidth = block.width * page.width;
      const boxHeight = block.height * page.height;
      const measuredSourceFontSize = Number.isFinite(block.fontSize) && block.fontSize > 0
        ? block.fontSize
        : Math.max(1, boxHeight * 0.82);
      const baseFontSize = Math.min(measuredSourceFontSize, boxHeight / lineHeightRatio);
      let selected = null;
      for (let scale = DEFAULT_FONT_SCALE; scale >= minFontScale - 0.0001; scale -= 0.04) {
        const fontSize = baseFontSize * Math.max(minFontScale, scale);
        const lines = wrapText(translatedText, boxWidth, fontSize);
        const maxLineWidth = lines.reduce((max, line) => Math.max(max, measure(line, fontSize)), 0);
        const requiredHeight = lines.length * fontSize * lineHeightRatio;
        if (maxLineWidth <= boxWidth && requiredHeight <= boxHeight) {
          selected = { lines, fontSize, fontScale: fontSize / baseFontSize, requiredHeight };
          break;
        }
      }
      if (!selected) {
        const lines = wrapText(translatedText, boxWidth, baseFontSize * minFontScale);
        selected = {
          lines,
          fontSize: baseFontSize * minFontScale,
          fontScale: minFontScale,
          requiredHeight: lines.length * baseFontSize * minFontScale * lineHeightRatio,
        };
      }
      const fitsWidth = selected.lines.every((line) => measure(line, selected.fontSize) <= boxWidth);
      const fitsHeight = selected.requiredHeight <= boxHeight;
      return {
        id: block.id,
        pageNumber: page.pageNumber,
        sourceText: block.text,
        translatedText: translatedText.trim(),
        lines: selected.lines,
        x: block.x,
        y: block.y,
        width: block.width,
        height: block.height,
        fontSize: selected.fontSize,
        fontScale: selected.fontScale,
        lineHeight: selected.fontSize * lineHeightRatio,
        requiredHeight: selected.requiredHeight,
        background: block.background,
        status: fitsWidth && fitsHeight ? "fit" : "needs-review",
        reason: !fitsWidth ? "unbreakable-word-overflows-source-box" : !fitsHeight ? "translated-text-overflows-source-box" : undefined,
      };
    });

    const valid = plannedBlocks.filter((block) => block.status === "fit");
    for (let i = 0; i < valid.length; i += 1) {
      for (let j = i + 1; j < valid.length; j += 1) {
        if (overlaps(valid[i], valid[j])) {
          valid[i].status = "needs-review";
          valid[j].status = "needs-review";
          valid[i].reason = "source-text-boxes-overlap";
          valid[j].reason = "source-text-boxes-overlap";
        }
      }
    }
    plannedBlocks.forEach((block) => allStatuses.push(block.status));
    plannedPages.push({ pageNumber: page.pageNumber, width: page.width, height: page.height, source: page.source, blocks: plannedBlocks });
  }

  const fitCount = allStatuses.filter((status) => status === "fit").length;
  const reviewCount = allStatuses.filter((status) => status === "needs-review").length;
  const missingCount = allStatuses.filter((status) => status === "missing").length;
  const allPlannedBlocks = plannedPages.flatMap((page) => page.blocks);
  const backgroundApprovedCount = allPlannedBlocks.filter((block) => block.background?.status === "approved").length;
  const backgroundReviewCount = allPlannedBlocks.length - backgroundApprovedCount;
  return {
    pages: plannedPages,
    summary: {
      totalBlocks: allStatuses.length,
      fitCount,
      reviewCount,
      missingCount,
      backgroundApprovedCount,
      backgroundReviewCount,
      readyForPdfWriter: allStatuses.length > 0 && reviewCount === 0 && missingCount === 0 && backgroundReviewCount === 0,
    },
    limitations: [
      "План компоновки не удаляет исходный текст и не изменяет PDF.",
      "Фон каждого блока требует отдельного визуального подтверждения; автоматическая оценка не разрешает стирать исходный текст.",
      "Не выполняется восстановление фона сканированных страниц.",
      "Для экспорта требуется отдельный проверенный PDF writer с встраиванием шрифтов и сохранением ресурсов.",
    ],
  };
}
