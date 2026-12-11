import JSZip from "jszip";

const MAX_SOURCE_BYTES = 20 * 1024 * 1024;
const MAX_EXPANDED_BYTES = 120 * 1024 * 1024;
const WORD_PARAGRAPH = /<w:p\\b[^>]*>[\\s\\S]*?<\\/w:p>/gi;
const DRAWING_PARAGRAPH = /<a:p\\b[^>]*>[\\s\\S]*?<\\/a:p>/gi;
const SKIP_MARKUP_TAGS = new Set(["script", "style", "code", "pre", "noscript", "binary", "bindata", "meta", "creator", "contributor", "publisher", "language", "identifier", "date", "rights", "type", "format", "relation", "coverage", "source"]);

function toBytes(input) {
  if (input instanceof Uint8Array) return input.slice();
  if (input instanceof ArrayBuffer) return new Uint8Array(input.slice(0));
  if (input && typeof input.arrayBuffer === "function") return input.arrayBuffer().then((buffer) => new Uint8Array(buffer));
  throw new TypeError("Ожидался исходный файл DOCX или EPUB.");
}

function hasLetters(value) {
  return /\\p{L}/u.test(value);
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
  const lead = source.match(/^\\s*/)?.[0] ?? "";
  const trail = source.match(/\\s*$/)?.[0] ?? "";
  return `${lead}${translated.trim()}${trail}`;
}

function distributeRuns(runs, translated) {
  if (runs.length <= 1) return [translated];
  const chars = [...translated];
  const weights = runs.map((run) => [...run].length);
  const total = weights.reduce((sum, weight) => sum + weight, 0) || 1;
  const out = [];
  let cursor = 0;
  for (let index = 0; index < runs.length; index += 1) {
    if (index === runs.length - 1) {
      out.push(chars.slice(cursor).join(""));
      break;
    }
    if (!weights[index]) {
      out.push("");
      continue;
    }
    const desired = Math.min(chars.length, cursor + Math.round((weights[index] / total) * chars.length));
    let cut = desired;
    if (cut > cursor && cut < chars.length) {
      let boundary = -1;
      for (let probe = cut; probe >= Math.max(cursor, cut - 12); probe -= 1) {
        if (/\\s/u.test(chars[probe] ?? "")) { boundary = probe + 1; break; }
      }
      if (boundary < 0) {
        for (let probe = cut; probe <= Math.min(chars.length - 1, cut + 12); probe += 1) {
          if (/\\s/u.test(chars[probe] ?? "")) { boundary = probe + 1; break; }
        }
      }
      if (boundary >= 0) cut = boundary;
    }
    out.push(chars.slice(cursor, cut).join(""));
    cursor = cut;
  }
  return out;
}

function findTextRuns(paragraph, tagName) {
  const expression = new RegExp(`<${tagName}\\b([^>]*)>([\\s\\S]*?)<\\/${tagName}\\s*>`, "gi");
  return [...paragraph.matchAll(expression)].map((match) => ({
    full: match[0],
    open: match[1] ?? "",
    raw: match[2] ?? "",
    close: `</${tagName}>`,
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

async function rewriteParagraphXml(xml, paragraphRegex, textTag, translate, signal) {
  const paragraphs = [...xml.matchAll(paragraphRegex)];
  const slots = paragraphs.map((match) => {
    const runs = findTextRuns(match[0], textTag);
    const activeRuns = runs.filter((run) => hasLetters(run.text));
    return { match, runs, activeRuns, joined: runs.map((run) => run.text).join("") };
  }).filter((slot) => slot.activeRuns.length && hasLetters(slot.joined));
  if (!slots.length) return { xml, translated: 0 };

  const outputs = await translateArray(slots.map((slot) => slot.joined), translate, signal);
  const edits = [];
  slots.forEach((slot, index) => {
    const full = align(slot.joined, outputs[index]);
    const parts = distributeRuns(slot.activeRuns.map((run) => run.text), full);
    let runIndex = 0;
    let rewritten = slot.match[0].replace(
      new RegExp(`<${textTag}\\b([^>]*)>([\\s\\S]*?)<\\/${textTag}\\s*>`, "gi"),
      (whole, attributes, inner) => {
        const decoded = decodeXml(inner);
        if (!hasLetters(decoded)) return whole;
        const next = parts[runIndex] ?? "";
        runIndex += 1;
        const preserve = /^\\s|\\s$/u.test(next) && !/xml:space\\s*=/.test(attributes)
          ? ` ${attributes} xml:space="preserve"`
          : attributes;
        return `<${textTag}${preserve ? ` ${preserve.trim()}` : ""}>${encodeXml(next)}</${textTag}>`;
      },
    );
    edits.push({ start: slot.match.index, end: slot.match.index + slot.match[0].length, value: rewritten });
  });
  let output = xml;
  for (const edit of edits.sort((a, b) => b.start - a.start)) {
    output = output.slice(0, edit.start) + edit.value + output.slice(edit.end);
  }
  return { xml: output, translated: slots.length };
}

async function rewriteEpubMarkup(markup, translate, signal) {
  const tokenPattern = /<!--[\\s\\S]*?-->|<!\\[CDATA\\[[\\s\\S]*?\\]\\]>|<[^>]+>|[^<]+/g;
  const blockTags = new Set(["p", "h1", "h2", "h3", "h4", "h5", "h6", "li", "blockquote", "title", "figcaption", "td", "th", "caption", "dt", "dd", "summary", "description", "subject"]);
  const tokens = [...markup.matchAll(tokenPattern)];
  const stack = [];
  const groups = new Map();
  let elementId = 0;

  for (const token of tokens) {
    const value = token[0];
    if (value.startsWith("<!--") || value.startsWith("<![CDATA[")) continue;
    if (value.startsWith("</")) {
      const name = value.match(/^<\\/\\s*([\\w:.-]+)/)?.[1]?.split(":").pop()?.toLowerCase();
      if (name) {
        const index = stack.map((item) => item.name).lastIndexOf(name);
        if (index >= 0) stack.splice(index);
      }
      continue;
    }
    if (value.startsWith("<")) {
      const name = value.match(/^<\\s*([\\w:.-]+)/)?.[1]?.split(":").pop()?.toLowerCase();
      if (name && !/\\/>$/.test(value)) stack.push({ name, id: elementId++ });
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

  const outputs = await translateArray(
    activeGroups.map((group) => group.nodes.map((node) => node.text).join("")),
    translate,
    signal,
  );
  const edits = [];
  activeGroups.forEach((group, groupIndex) => {
    const segments = [];
    let pendingWhitespace = "";
    for (const node of group.nodes) {
      if (hasLetters(node.text)) {
        segments.push(pendingWhitespace + node.text);
        pendingWhitespace = "";
      } else {
        pendingWhitespace += node.text;
      }
    }
    if (pendingWhitespace && segments.length) segments[segments.length - 1] += pendingWhitespace;

    const full = align(group.nodes.map((node) => node.text).join(""), outputs[groupIndex]);
    const parts = distributeRuns(segments, full);
    let partIndex = 0;
    for (const node of group.nodes) {
      const next = hasLetters(node.text) ? parts[partIndex++] ?? "" : "";
      edits.push({ start: node.start, end: node.end, value: encodeXml(next) });
    }
  });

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
  const clean = String(filename || "book").replace(/\\.[^.]+$/, "");
  return `${clean}.translated${String(filename).match(/\\.[^.]+$/)?.[0] ?? ""}`;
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
    const isWordPart = /^word\\/(document|footnotes|endnotes|comments|header\\d+|footer\\d+)\\.xml$/i.test(name);
    const isDrawingPart = /^word\\/(diagrams|charts)\\/.+\\.xml$/i.test(name);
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
    if (!entry || entry.dir || !/\\.(xhtml|html|htm|ncx|svg|opf)$/i.test(name)) continue;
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
