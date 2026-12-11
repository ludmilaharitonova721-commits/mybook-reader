/**
 * Lossless document translation pipeline.
 *
 * The caller supplies the document parser/serializer and the provider adapter.
 * This module only translates text payloads and returns the same block structure.
 */

/** @typedef {{ id: string, text: string, [key: string]: unknown }} TranslationBlock */
/** @typedef {{ signal?: AbortSignal, batchSize?: number, charBudget?: number, retries?: number, onProgress?: (done: number, total: number) => void }} PipelineOptions */

function throwIfAborted(signal) {
  if (signal?.aborted) {
    const error = new Error("Перевод остановлен.");
    error.name = "AbortError";
    throw error;
  }
}

function splitLossless(text, budget) {
  if (text.length <= budget) return [text];
  const parts = [];
  let cursor = 0;
  while (cursor < text.length) {
    const remaining = text.slice(cursor);
    if (remaining.length <= budget) {
      parts.push(remaining);
      break;
    }
    let cut = -1;
    const window = remaining.slice(0, budget + 1);
    // Prefer paragraph/line boundaries before sentence and word boundaries.
    // These are actual newline characters, not the two-character sequence \\n.
    for (const separator of ["\n\n", "\n", ". ", "! ", "? ", "; ", ", ", " "]) {
      const candidate = window.lastIndexOf(separator);
      if (candidate > Math.floor(budget * 0.45)) {
        cut = candidate + separator.length;
        break;
      }
    }
    if (cut < 1) cut = budget;
    parts.push(remaining.slice(0, cut));
    cursor += cut;
  }
  if (parts.join("") !== text) throw new Error("Не удалось сохранить границы фрагментов.");
  return parts;
}

function pack(items, batchSize, charBudget) {
  const batches = [];
  let current = [];
  let chars = 0;
  for (const item of items) {
    if (current.length && (current.length >= batchSize || chars + item.text.length > charBudget)) {
      batches.push(current);
      current = [];
      chars = 0;
    }
    current.push(item);
    chars += item.text.length;
  }
  if (current.length) batches.push(current);
  return batches;
}

async function translateWithRecovery(texts, translateBatch, options, attempt = 0) {
  throwIfAborted(options.signal);
  try {
    const translated = await translateBatch(texts, { signal: options.signal });
    throwIfAborted(options.signal);
    if (!Array.isArray(translated) || translated.length !== texts.length ||
        translated.some((value) => typeof value !== "string" || !value.trim())) {
      throw new Error("Переводчик вернул неполный или пустой ответ.");
    }
    return translated;
  } catch (error) {
    if (options.signal?.aborted || error?.name === "AbortError") throw error;
    if (texts.length > 1) {
      const middle = Math.ceil(texts.length / 2);
      const left = await translateWithRecovery(texts.slice(0, middle), translateBatch, options, 0);
      const right = await translateWithRecovery(texts.slice(middle), translateBatch, options, 0);
      return [...left, ...right];
    }
    if (attempt < options.retries) {
      await new Promise((resolve) => setTimeout(resolve, 250 * (attempt + 1)));
      return translateWithRecovery(texts, translateBatch, options, attempt + 1);
    }
    throw error instanceof Error ? error : new Error("Не удалось перевести фрагмент.");
  }
}

/**
 * @param {TranslationBlock[]} blocks
 * @param {(texts: string[], context: { signal?: AbortSignal }) => Promise<string[]>} translateBatch
 * @param {PipelineOptions} [inputOptions]
 */
export async function translateDocumentBlocks(blocks, translateBatch, inputOptions = {}) {
  if (!Array.isArray(blocks)) throw new TypeError("Ожидался список блоков документа.");
  if (typeof translateBatch !== "function") throw new TypeError("Не задан переводчик.");
  const ids = new Set();
  for (const block of blocks) {
    if (!block || typeof block.id !== "string" || !block.id || ids.has(block.id) ||
        typeof block.text !== "string") {
      throw new Error("Структура документа содержит пустой, повторный или некорректный блок.");
    }
    ids.add(block.id);
  }

  const options = {
    signal: inputOptions.signal,
    batchSize: Math.min(20, Math.max(1, inputOptions.batchSize ?? 16)),
    charBudget: Math.min(12000, Math.max(256, inputOptions.charBudget ?? 9000)),
    retries: Math.min(3, Math.max(0, inputOptions.retries ?? 1)),
    onProgress: inputOptions.onProgress,
  };
  throwIfAborted(options.signal);

  const refs = [];
  const unique = [];
  const uniqueIndex = new Map();
  for (let blockIndex = 0; blockIndex < blocks.length; blockIndex += 1) {
    const text = blocks[blockIndex].text;
    if (!text.trim()) continue;
    const parts = splitLossless(text, options.charBudget);
    const partRefs = [];
    for (const part of parts) {
      let index = uniqueIndex.get(part);
      if (index === undefined) {
        index = unique.length;
        uniqueIndex.set(part, index);
        unique.push(part);
      }
      partRefs.push(index);
    }
    refs.push({ blockIndex, partRefs });
  }

  const translated = new Array(unique.length);
  let done = 0;
  const jobs = unique.map((text, index) => ({ text, index }));
  for (const batch of pack(jobs, options.batchSize, options.charBudget)) {
    throwIfAborted(options.signal);
    const output = await translateWithRecovery(batch.map((item) => item.text), translateBatch, options);
    if (output.length !== batch.length) throw new Error("Количество переводов не совпало с количеством исходных фрагментов.");
    batch.forEach((item, index) => { translated[item.index] = output[index]; });
    done += batch.length;
    options.onProgress?.(done, unique.length);
  }

  if (translated.length !== unique.length || translated.some((item) => typeof item !== "string" || !item.trim())) {
    throw new Error("Перевод завершён не полностью. Исходный документ не изменён.");
  }

  const output = blocks.map((block) => ({ ...block }));
  for (const ref of refs) {
    const parts = ref.partRefs.map((index) => translated[index]);
    output[ref.blockIndex].text = parts.join("");
  }
  if (output.length !== blocks.length || output.some((block, index) => block.id !== blocks[index].id)) {
    throw new Error("Контроль структуры документа не пройден. Исходный документ не изменён.");
  }
  return output;
}

/** Verify that all original block identities and non-text metadata survived. */
export function verifyTranslatedBlocks(original, translated) {
  if (!Array.isArray(original) || !Array.isArray(translated) || original.length !== translated.length) return false;
  return original.every((block, index) => {
    const next = translated[index];
    if (!next || next.id !== block.id || typeof next.text !== "string") return false;
    const originalKeys = Object.keys(block).filter((key) => key !== "text").sort();
    const nextKeys = Object.keys(next).filter((key) => key !== "text").sort();
    return originalKeys.length === nextKeys.length &&
      originalKeys.every((key, keyIndex) => key === nextKeys[keyIndex] &&
        JSON.stringify(block[key]) === JSON.stringify(next[key]));
  });
}
