import JSZip from "jszip";

const MAX_SOURCE_BYTES = 20 * 1024 * 1024;
const MAX_EXPANDED_BYTES = 120 * 1024 * 1024;
const WORD_PARAGRAPH = /<w:p\b[^>]*>[\s\S]*?<\/w:p>/gi;
const DRAWING_PARAGRAPH = /<a:p\b[^>]*>[\s\S]*?<\/a:p>/gi;
const SKIP_MARKUP_TAGS = new Set(["script", "style", "code", "pre", "noscript", "binary", "bindata", "meta", "creator", "contributor", "publisher", "language", "identifier", "date", "rights", "type", "format", "relation", "coverage", "source"]);

function toBytes(input) {
  if (input instanceof Uint8Array) return input.slice();
  if (input instanceof ArrayBuffer) return new Uint8Array(input.slice(0));
  if (input && typeof input.arrayBuffer === "function") return input.arrayBuffer().then((buffer) => new Uint8Array(buffer));
  throw new TypeError("Ожидался исходный файл DOCX или EPUB.");
}

function hasLetters(value) {
  return /\p{L}/u.test(value);
}

function decodeXml(value) {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#([0-9]+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'")
    .replaceAll("&amp;", "&");
}

function encodeXml(value) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

function align(source, translated) {
  if (typeof translated !== "string" || !translated.trim()) throw new Error("Переводчик вернул пустой фрагмент.");
  const lead = source.match(/^\s*/)?.[0] ?? "";
  const trail = source.match(/\s*$/)?.[0] ?? "";
  return `${lead}${translated.trim()}${trail}`;
}

function isInsideTag(source, offset, tagName) {
  return source.lastIndexOf(`<${tagName}`, offset) > source.lastIndexOf(`</${tagName}`, offset);
}

function findTextRuns(paragraph, tagName, excludedTags = []) {
  const expression = new RegExp(`<${tagName}\\\\b([^>]*)>([\\\\s\\\\S]*?)<\\\\/${tagName}\\\\s*>`, "gi");
  return [...paragraph.matchAll(expression)].map((match) => ({
    full: match[0],
    open: match[1] ?? "",
    raw: match[2] ?? "",
    close: `</${tagName}>`,
    start: match.index ?? 0,
    excluded: excludedTags.some((tag) => isInsideTag(paragraph, match.index ?? 0, tag)),
    text: decodeXml(match[2] ?? ""),
  }));
}

function throwIfAborted(signal) {
  if (signal?.aborted) {
    const error = new Error("Перевод остановлен.");
    error.name = "AbortError";
    throw error;
  }
}

async function translateArray(items, translate, signal) {
  if (!items.length) return [];
  throwIfAborted(signal);
  const result = await translate(items, { signal });
  throwIfAborted(signal);
  if (!Array.isArray(result) || result.length !== items.length ||
      result.some((item) => typeof item !== "string" || !item.trim())) {
    throw new Error("Переводчик вернул неполный ответ. Исходный файл не изменён.");
  }
  return result;
}

async function rewriteParagraphXml(xml, paragraphRegex, textTag, translate, signal, excludedTags = []) {
  const paragraphs = [...xml.matchAll(paragraphRegex)];
  const slots = paragraphs.map((match) => {
    const runs = findTextRuns(match[0], textTag, excludedTags);
    const activeRuns = runs.filter((run) => !run.excluded && hasLetters(run.text));
    return { match, runs, activeRuns, joined: runs.map((run) => run.text).join("") };
  }).filter((slot) => slot.activeRuns.length && hasLetters(slot.joined));
  if (!slots.length) return { xml, translated: 0 };

  const allActiveRuns = slots.flatMap((slot) => slot.activeRuns);
  const outputs = await translateArray(allActiveRuns.map((run) => run.text), translate, signal);
  let outputIndex = 0;
  const edits = [];
  for (const slot of slots) {
    // Keep each translated value in its original text node/run.
    const rewritten = slot.match[0].replace(
      new RegExp(`<${textTag}\\b([^>]*)>([\\s\\S]*?)<\\/${textTag}\\s*>`, "gi"),
      (whole, attributes, inner, offset) => {
        const decoded = decodeXml(inner);
        if (!hasLetters(decoded) || excludedTags.some((tag) => isInsideTag(slot.match[0], offset, tag))) return whole;
        const next = align(decoded, outputs[outputIndex++] ?? "");
        const preserve = next !== next.trim() && !attributes.includes("xml:space")
          ? ` ${attributes} xml:space="preserve"`
          : attributes;
        return `<${textTag}${preserve ? ` ${preserve.trim()}` : ""}>${encodeXml(next)}</${textTag}>`;
      },
    );
    edits.push({ start: slot.match.index, end: slot.match.index + slot.match[0].length, value: rewritten });
  }
  let output = xml;
  for (const edit of edits.sort((a, b) => b.start - a.start)) {
    output = output.slice(0, edit.start) + edit.value + output.slice(edit.end);
  }
  return { xml: output, translated: slots.length };
}

async function rewriteEpubMarkup(markup, translate, signal) {
  const tokenPattern = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<[^>]+>|[^<]+/g;
  const blockTags = new Set(["p", "h1", "h2", "h3", "h4", "h5", "h6", "li", "blockquote", "title", "figcaption", "td", "th", "caption", "dt", "dd", "summary", "description", "subject"]);
  const tokens = [...markup.matchAll(tokenPattern)];
  const stack = [];
  const groups = new Map();
  let elementId = 0;

  for (const token of tokens) {
    const value = token[0];
    if (value.startsWith("<!--") || value.startsWith("<![CDATA[")) continue;
    if (value.startsWith("</")) {
      const name = value.match(/^<\/\s*([\w:.-]+)/)?.[1]?.split(":").pop()?.toLowerCase();
      if (name) {
        const index = stack.map((item) => item.name).lastIndexOf(name);
        if (index >= 0) stack.splice(index);
      }
      continue;
    }
    if (value.startsWith("<")) {
      const name = value.match(/^<\s*([\w:.-]+)/)?.[1]?.split(":").pop()?.toLowerCase();
      if (name && !/\/>$/.test(value)) stack.push({ name, id: elementId++ });
      continue;
    }
    if (stack.some((item) => SKIP_MARKUP_TAGS.has(item.name))) continue;

    const owner = [...stack].reverse().find((item) => blockTags.has(item.name));
    const key = owner ? "block:" + owner.id : "text:" + token.index;
    if (!groups.has(key)) groups.set(key, { nodes: [] });
    groups.get(key).nodes.push({
      start: token.index,
      end: token.index + value.length,
      raw: value,
      text: decodeXml(value),
    });
  }

  const activeGroups = [...groups.values()].filter((group) =>
    group.nodes.some((node) => hasLetters(node.text)),
  );
  if (!activeGroups.length) return { markup, translated: 0 };

  const allActiveNodes = activeGroups.flatMap((group) => group.nodes.filter((node) => hasLetters(node.text)));
  const outputs = await translateArray(allActiveNodes.map((node) => node.text), translate, signal);
  let outputIndex = 0;
  const edits = [];
  for (const group of activeGroups) {
    for (const node of group.nodes) {
      if (!hasLetters(node.text)) continue;
      const next = align(node.text, outputs[outputIndex++] ?? "");
      edits.push({ start: node.start, end: node.end, value: encodeXml(next) });
    }
  }

  let output = markup;
  for (const edit of edits.sort((a, b) => b.start - a.start)) {
    output = output.slice(0, edit.start) + edit.value + output.slice(edit.end);
  }
  return { markup: output, translated: activeGroups.length };
}
function archiveEntryOptions(entry, compression = "DEFLATE") {
  return {
    date: entry.date,
    comment: entry.comment,
    unixPermissions: entry.unixPermissions,
    dosPermissions: entry.dosPermissions,
    createFolders: false,
    compression,
  };
}

async function checkExpandedSize(zip) {
  let total = 0;
  for (const entry of Object.values(zip.files)) {
    if (entry.dir) continue;
    const size = Number(entry._data?.uncompressedSize ?? 0);
    total += size;
    if (total > MAX_EXPANDED_BYTES) throw new Error("Распакованный документ превышает безопасный предел 120 МБ.");
  }
}

async function verifyArchiveRoundTrip(bytes, expectedNames) {
  const verified = await JSZip.loadAsync(bytes, { checkCRC32: true });
  const actualNames = Object.keys(verified.files).sort();
  if (actualNames.length !== expectedNames.length ||
      actualNames.some((name, index) => name !== expectedNames[index])) {
    throw new Error("Проверка архива не пройдена: изменился состав файлов.");
  }
  return verified;
}

function translatedFilename(filename) {
  const clean = String(filename || "book").replace(/\.[^.]+$/, "");
  return `${clean}.translated${String(filename).match(/\.[^.]+$/)?.[0] ?? ""}`;
}

/**
 * Translates text in the original DOCX package. All non-text package parts,
 * relationships, styles, images and run properties remain in the archive.
 */
export async function translateDocxArchive(input, translate, options = {}) {
  const signal = options.signal;
  throwIfAborted(signal);
  const bytes = await toBytes(input);
  if (bytes.byteLength < 22 || bytes.byteLength > MAX_SOURCE_BYTES) throw new Error("DOCX должен быть не пустым и не превышать 20 МБ.");
  const zip = await JSZip.loadAsync(bytes, { checkCRC32: true });
  if (zip.file("EncryptionInfo") || zip.file("EncryptedPackage")) throw new Error("DOCX защищён паролем. Снимите защиту и повторите попытку.");
  if (!zip.file("word/document.xml")) throw new Error("В DOCX не найден основной документ.");
  await checkExpandedSize(zip);
  const names = Object.keys(zip.files);
  let translated = 0;
  for (const name of names) {
    const entry = zip.file(name);
    if (!entry || entry.dir || !name.toLowerCase().endsWith(".xml")) continue;
    const isWordPart = /^word\/(document|footnotes|endnotes|comments|header\d+|footer\d+)\.xml$/i.test(name);
    const isDrawingPart = /^word\/(diagrams|charts)\/.+\.xml$/i.test(name);
    if (!isWordPart && !isDrawingPart) continue;
    const source = await entry.async("string");
    const result = await rewriteParagraphXml(source, isDrawingPart ? DRAWING_PARAGRAPH : WORD_PARAGRAPH, isDrawingPart ? "a:t" : "w:t", translate, signal);
    if (result.xml !== source) zip.file(name, result.xml);
    translated += result.translated;
  }
  if (!translated) throw new Error("В DOCX не найден текст для перевода.");
  throwIfAborted(signal);
  const output = await zip.generateAsync({ type: "uint8array", compression: "DEFLATE", compressionOptions: { level: 6 } });
  await verifyArchiveRoundTrip(output, names.slice().sort());
  throwIfAborted(signal);
  return { bytes: output, filename: translatedFilename(input?.name ?? "book.docx"), translatedBlocks: translated };
}

/**
 * Translates visible XLSX text in-place inside the original ZIP package.
 * Shared strings, inline strings, comments and drawing/chart labels are
 * updated; formulas, numeric values, styles, relationships and media are untouched.
 */
export async function translateXlsxArchive(input, translate, options = {}) {
  const signal = options.signal;
  throwIfAborted(signal);
  const bytes = await toBytes(input);
  if (bytes.byteLength < 22 || bytes.byteLength > MAX_SOURCE_BYTES) {
    throw new Error("XLSX должен быть не пустым и не превышать 20 МБ.");
  }
  const zip = await JSZip.loadAsync(bytes, { checkCRC32: true });
  if (zip.file("EncryptionInfo") || zip.file("EncryptedPackage")) {
    throw new Error("XLSX защищён паролем. Снимите защиту и повторите попытку.");
  }
  if (!zip.file("xl/workbook.xml") || !zip.file("xl/_rels/workbook.xml.rels")) {
    throw new Error("В XLSX не найдена структура книги Excel.");
  }
  await checkExpandedSize(zip);
  const names = Object.keys(zip.files);
  let translated = 0;
  for (const name of names) {
    const entry = zip.file(name);
    if (!entry || entry.dir || !name.toLowerCase().endsWith(".xml")) continue;
    let pattern = null;
    let tag = "t";
    let excluded = ["rPh"];
    if (name === "xl/sharedStrings.xml") pattern = /<si\\b[^>]*>[\\s\\S]*?<\\/si\\s*>/gi;
    else if (/^xl\\/worksheets\\/sheet\\d+\\.xml$/i.test(name)) pattern = /<is\\b[^>]*>[\\s\\S]*?<\\/is\\s*>/gi;
    else if (/^xl\\/comments\\d*\\.xml$/i.test(name)) pattern = /<text\\b[^>]*>[\\s\\S]*?<\\/text\\s*>/gi;
    else if (/^xl\\/(drawings|charts)\\/.+\\.xml$/i.test(name)) {
      pattern = DRAWING_PARAGRAPH;
      tag = "a:t";
      excluded = [];
    }
    if (!pattern) continue;
    const source = await entry.async("string");
    const result = await rewriteParagraphXml(source, pattern, tag, translate, signal, excluded);
    if (result.xml !== source) zip.file(name, result.xml);
    translated += result.translated;
  }
  if (!translated) throw new Error("В XLSX не найден текст для перевода.");
  throwIfAborted(signal);
  const output = await zip.generateAsync({ type: "uint8array", compression: "DEFLATE", compressionOptions: { level: 6 } });
  await verifyArchiveRoundTrip(output, names.slice().sort());
  throwIfAborted(signal);
  return {
    bytes: output,
    filename: translatedFilename(input?.name ?? "workbook.xlsx"),
    translatedBlocks: translated,
  };
}

/**
 * Translates EPUB XHTML/HTML/NCX/SVG text while retaining every other package
 * entry, including the cover, images, CSS, fonts, OPF metadata and navigation.
 */
export async function translateEpubArchive(input, translate, options = {}) {
  const signal = options.signal;
  throwIfAborted(signal);
  const bytes = await toBytes(input);
  if (bytes.byteLength < 22 || bytes.byteLength > MAX_SOURCE_BYTES) throw new Error("EPUB должен быть не пустым и не превышать 20 МБ.");
  const sourceZip = await JSZip.loadAsync(bytes, { checkCRC32: true });
  await checkExpandedSize(sourceZip);
  const names = Object.keys(sourceZip.files);
  const mimeEntry = sourceZip.file("mimetype");
  if (!mimeEntry) throw new Error("EPUB не содержит обязательный файл mimetype.");
  const mime = (await mimeEntry.async("string")).trim();
  if (mime !== "application/epub+zip") throw new Error("EPUB содержит некорректный mimetype.");

  const rewritten = new Map();
  let translated = 0;
  for (const name of names) {
    const entry = sourceZip.file(name);
    if (!entry || entry.dir || !/\.(xhtml|html|htm|ncx|svg|opf)$/i.test(name)) continue;
    const source = await entry.async("string");
    const result = await rewriteEpubMarkup(source, translate, signal);
    if (result.markup !== source) rewritten.set(name, result.markup);
    translated += result.translated;
  }
  if (!translated) throw new Error("В EPUB не найден текст для перевода.");

  // EPUB requires the uncompressed mimetype entry to be first in the ZIP.
  const outputZip = new JSZip();
  outputZip.file("mimetype", mime, { compression: "STORE", date: mimeEntry.date, createFolders: false });
  for (const name of names) {
    if (name === "mimetype") continue;
    const entry = sourceZip.files[name];
    if (entry.dir) {
      outputZip.file(name, null, archiveEntryOptions(entry, "STORE"));
      continue;
    }
    const content = rewritten.has(name)
      ? rewritten.get(name)
      : await entry.async("uint8array");
    outputZip.file(name, content, archiveEntryOptions(entry));
  }
  throwIfAborted(signal);
  const output = await outputZip.generateAsync({ type: "uint8array", compression: "DEFLATE", compressionOptions: { level: 6 } });
  const verified = await verifyArchiveRoundTrip(output, names.slice().sort());
  throwIfAborted(signal);
  const verifiedMime = verified.file("mimetype");
  if (!verifiedMime || (await verifiedMime.async("string")).trim() !== "application/epub+zip") {
    throw new Error("Проверка EPUB не прошла: потерян обязательный mimetype.");
  }
  if (Object.keys(verified.files)[0] !== "mimetype") throw new Error("Проверка EPUB не прошла: mimetype должен быть первым файлом.");
  return { bytes: output, filename: translatedFilename(input?.name ?? "book.epub"), translatedBlocks: translated };
}
