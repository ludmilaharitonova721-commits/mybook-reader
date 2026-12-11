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
  const expression = new RegExp(`<${tagName}\\b([^>]*)>([\\s\\S]*?)<\\/${tagName}\\s*>`, "gi");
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


const FB2_SKIP_TAGS = new Set([
  "author", "first-name", "last-name", "middle-name", "nickname", "email",
  "home-page", "genre", "lang", "src-lang", "isbn", "id", "program-used",
  "date", "version", "sequence", "publish-info", "document-info",
  "custom-info", "output", "stylesheet", "binary",
]);

async function rewriteFb2Markup(markup, translate, signal) {
  const tokenPattern = /<!--[\\s\\S]*?-->|<\\?[^?]*\\?>|<!\\[CDATA\\[[\\s\\S]*?\\]\\]>|<[^>]+>|[^<]+/g;
  const blockTags = new Set(["p", "title", "subtitle", "empty-line", "text-author", "annotation", "epigraph", "cite", "poem", "stanza", "v", "section", "table", "tr", "td", "th"]);
  const tokens = [...markup.matchAll(tokenPattern)];
  const stack = [];
  const groups = new Map();
  let elementId = 0;
  for (const token of tokens) {
    const value = token[0];
    if (value.startsWith("<!--") || value.startsWith("<?") || value.startsWith("<![CDATA[")) continue;
    if (value.startsWith("</")) {
      const name = value.match(/^<\\/\\s*([\\w:.-]+)/)?.[1]?.split(":").pop()?.toLowerCase();
      if (name) { const index = stack.map((item) => item.name).lastIndexOf(name); if (index >= 0) stack.splice(index); }
      continue;
    }
    if (value.startsWith("<")) {
      const name = value.match(/^<\\s*([\\w:.-]+)/)?.[1]?.split(":").pop()?.toLowerCase();
      if (name && !/\\/>$/.test(value)) stack.push({ name, id: elementId++ });
      continue;
    }
    if (stack.some((item) => FB2_SKIP_TAGS.has(item.name))) continue;
    const owner = [...stack].reverse().find((item) => blockTags.has(item.name));
    const key = owner ? "block:" + owner.id : "text:" + token.index;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ start: token.index, end: token.index + value.length, text: decodeXml(value) });
  }
  const active = [...groups.values()].filter((nodes) => nodes.some((node) => hasLetters(node.text)));
  const nodes = active.flat().filter((node) => hasLetters(node.text));
  if (!nodes.length) return { markup, translated: 0 };
  const outputs = await translateArray(nodes.map((node) => node.text), translate, signal);
  const edits = nodes.map((node, index) => ({ start: node.start, end: node.end, value: encodeXml(align(node.text, outputs[index])) }));
  let output = markup;
  for (const edit of edits.sort((a, b) => b.start - a.start)) output = output.slice(0, edit.start) + edit.value + output.slice(edit.end);
  return { markup: output, translated: active.length };
}

function extractRtfSpans(input) {
  const skip = new Set(["fonttbl","colortbl","stylesheet","info","pict","object","datastore","themedata","colorschememapping","latentstyles","listtable","listoverridetable","revtbl","rsidtbl","generator","xmlnstbl","filetbl","pntext","pntxta","pntxtb","fldinst","datafield","xmlopen","xmlclose","blipuid","nonshppict","shppict"]);
  const stack = [{ skip: false, uc: 1, cp: "windows-1252" }];
  const current = () => stack[stack.length - 1];
  const spans = [];
  let open = null;
  const flush = () => { if (open && open.decoded) spans.push(open); open = null; };
  const push = (start, end, char) => { if (!open) open = { start, end, decoded: char }; else { open.end = end; open.decoded += char; } };
  const readControl = (index) => {
    if (index >= input.length) return { word: "", num: null, next: index };
    if (!/[A-Za-z]/.test(input[index])) return { word: input[index], num: null, next: index + 1 };
    let end = index + 1;
    while (end < input.length && /[A-Za-z]/.test(input[end])) end++;
    const word = input.slice(index, end).toLowerCase();
    let cursor = end, num = null;
    if (input[cursor] === "-" || /[0-9]/.test(input[cursor] || "")) {
      const start = cursor; if (input[cursor] === "-") cursor++;
      const digits = cursor; while (/[0-9]/.test(input[cursor] || "")) cursor++;
      if (cursor > digits) num = Number(input.slice(start, cursor));
    }
    if (input[cursor] === " ") cursor++;
    return { word, num, next: cursor };
  };
  const destination = (index) => {
    if (input[index] !== "\\\\") return { star: false, word: "" };
    if (input[index + 1] === "*") {
      const control = input[index + 2] === "\\\\" ? readControl(index + 3) : { word: "" };
      return { star: true, word: control.word };
    }
    return { star: false, word: readControl(index + 1).word };
  };
  const decodeByte = (byte, cp) => {
    try { return new TextDecoder(cp).decode(new Uint8Array([byte])); }
    catch { return new TextDecoder("windows-1252").decode(new Uint8Array([byte])); }
  };
  let index = 0;
  while (index < input.length) {
    const char = input[index];
    if (char === "{") {
      flush(); const frame = { ...current() }; const dest = destination(index + 1);
      if (dest.star || skip.has(dest.word)) frame.skip = true;
      stack.push(frame); index++; continue;
    }
    if (char === "}") { flush(); if (stack.length > 1) stack.pop(); index++; continue; }
    if (char === "\\\\") {
      if (input[index + 1] === "'") {
        const byte = Number.parseInt(input.slice(index + 2, index + 4), 16), end = index + 4;
        if (!current().skip && Number.isFinite(byte)) push(index, end, decodeByte(byte, current().cp));
        index = end; continue;
      }
      const control = readControl(index + 1);
      if (control.word === "u" && control.num !== null) {
        const end = Math.min(input.length, control.next + current().uc);
        if (!current().skip) push(index, end, String.fromCharCode(control.num < 0 ? control.num + 65536 : control.num));
        index = end; continue;
      }
      if (["\\\\", "{", "}"].includes(control.word)) { if (!current().skip) push(index, control.next, control.word); index = control.next; continue; }
      if (control.word === "~") { if (!current().skip) push(index, control.next, "\\u00a0"); index = control.next; continue; }
      flush();
      if (control.word === "ansicpg" && control.num) current().cp = control.num === 65001 ? "utf-8" : "windows-" + control.num;
      if (control.word === "uc" && control.num !== null) current().uc = control.num;
      index = control.next; continue;
    }
    if (!current().skip) { const code = input.charCodeAt(index); push(index, index + 1, code < 128 ? char : decodeByte(code, current().cp)); }
    index++;
  }
  flush(); return spans;
}

function encodeRtfText(value) {
  let output = "";
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    if (char === "\\\\") output += "\\\\\\\\";
    else if (char === "{") output += "\\\\{";
    else if (char === "}") output += "\\\\}";
    else if (char === "\\n") output += "\\\\line ";
    else if (char === "\\t") output += "\\\\tab ";
    else if (code >= 32 && code < 127) output += char;
    else output += "\\\\u" + (code > 32767 ? code - 65536 : code) + "?";
  }
  return output;
}

async function translateRtfBytes(input, translate, signal) {
  const bytes = await toBytes(input);
  if (bytes.byteLength < 8 || bytes.byteLength > MAX_SOURCE_BYTES) throw new Error("RTF должен быть не пустым и не превышать 20 МБ.");
  let source = "";
  for (const byte of bytes) source += String.fromCharCode(byte);
  if (!/^\\s*\\{\\\\rtf/i.test(source)) throw new Error("Файл не распознан как RTF.");
  const spans = extractRtfSpans(source).filter((span) => hasLetters(span.decoded));
  if (!spans.length) throw new Error("В RTF не найден текст для перевода.");
  const outputs = await translateArray(spans.map((span) => span.decoded), translate, signal);
  let output = source;
  for (let index = spans.length - 1; index >= 0; index--) {
    const span = spans[index];
    output = output.slice(0, span.start) + encodeRtfText(align(span.decoded, outputs[index])) + output.slice(span.end);
  }
  const result = new Uint8Array(output.length);
  for (let index = 0; index < output.length; index++) result[index] = output.charCodeAt(index) & 0xff;
  return { bytes: result, filename: translatedFilename(input?.name ?? "book.rtf"), translatedBlocks: spans.length };
}

export async function translateRtfDocument(input, translate, options = {}) {
  throwIfAborted(options.signal);
  return translateRtfBytes(input, translate, options.signal);
}

export async function translateFb2Document(input, translate, options = {}) {
  throwIfAborted(options.signal);
  const bytes = await toBytes(input);
  if (bytes.byteLength < 8 || bytes.byteLength > MAX_SOURCE_BYTES) throw new Error("FB2 должен быть не пустым и не превышать 20 МБ.");
  const source = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  const declaration = source.match(/^\\uFEFF?\\s*<\\?xml[^?]*encoding=["']([^"']+)["']/i)?.[1];
  if (declaration && !/^utf-?8$/i.test(declaration)) throw new Error("Безопасный перевод FB2 пока поддерживает UTF-8. Сохраните копию в UTF-8; оригинал не изменён.");
  if (!/<FictionBook\\b/i.test(source)) throw new Error("Файл не распознан как FB2 FictionBook.");
  const result = await rewriteFb2Markup(source, translate, options.signal);
  if (!result.translated) throw new Error("В FB2 не найден текст для перевода.");
  return { bytes: new TextEncoder().encode(result.markup), filename: translatedFilename(input?.name ?? "book.fb2"), translatedBlocks: result.translated };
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
    if (name === "xl/sharedStrings.xml") pattern = /<si\b[^>]*>[\s\S]*?<\/si\s*>/gi;
    else if (/^xl\/worksheets\/sheet\d+\.xml$/i.test(name)) pattern = /<is\b[^>]*>[\s\S]*?<\/is\s*>/gi;
    else if (/^xl\/comments\d*\.xml$/i.test(name)) pattern = /<text\b[^>]*>[\s\S]*?<\/text\s*>/gi;
    else if (/^xl\/(drawings|charts)\/.+\.xml$/i.test(name)) {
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
