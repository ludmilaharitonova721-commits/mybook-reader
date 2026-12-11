import test from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";
import { translateDocxArchive, translateEpubArchive } from "../src/lib/translation/archive-translator.mjs";

function fileFrom(bytes, name) {
  const copy = bytes.slice();
  return {
    name,
    arrayBuffer: async () => copy.buffer.slice(copy.byteOffset, copy.byteOffset + copy.byteLength),
  };
}

async function readZip(bytes) {
  return JSZip.loadAsync(bytes, { checkCRC32: true });
}

function decodeXml(value) {
  return value
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'")
    .replaceAll("&amp;", "&");
}

function textRuns(xml, tag) {
  const pattern = new RegExp("<" + tag + "\\b[^>]*>([\\s\\S]*?)</" + tag + "\\s*>", "gi");
  return [...xml.matchAll(pattern)].map((match) => decodeXml(match[1]));
}

test("DOCX translation keeps the original package, styles, images, tables and headers", async () => {
  const source = new JSZip();
  const documentXml = '<?xml version="1.0" encoding="UTF-8"?>' +
    '<w:document xmlns:w="urn:w"><w:body>' +
    '<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr>' +
    '<w:r><w:rPr><w:b/></w:rPr><w:t>Hello </w:t></w:r>' +
    '<w:r><w:rPr><w:i/></w:rPr><w:t>world</w:t></w:r></w:p>' +
    '<w:tbl><w:tr><w:tc><w:p><w:r><w:t>Cell</w:t></w:r></w:p></w:tc></w:tr></w:tbl>' +
    '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/></w:sectPr></w:body></w:document>';
  const headerXml = '<w:hdr xmlns:w="urn:w"><w:p><w:r><w:t>Header</w:t></w:r></w:p></w:hdr>';
  const stylesXml = '<w:styles><w:style w:styleId="Heading1"><w:name w:val="Heading 1"/></w:style></w:styles>';
  const image = new Uint8Array([0, 1, 2, 3, 250, 251, 252]);
  source.file("word/document.xml", documentXml);
  source.file("word/header1.xml", headerXml);
  source.file("word/styles.xml", stylesXml);
  source.file("word/media/image1.png", image);
  source.file("word/_rels/document.xml.rels", '<Relationships><Relationship Id="rId1" Target="media/image1.png"/></Relationships>');
  const original = await source.generateAsync({ type: "uint8array", compression: "DEFLATE" });
  const before = original.slice();

  const result = await translateDocxArchive(fileFrom(original, "novel.docx"), async (items) => items.map((item) => ({
    "Hello world": "Bonjour tout le monde",
    "Hello ": "Bonjour ",
    world: "tout le monde",
    Cell: "Cellule",
    Header: "Entête",
  })[item] ?? item));

  assert.equal(result.filename, "novel.translated.docx");
  assert.equal(result.translatedBlocks, 3);
  assert.deepEqual(original, before, "the input bytes must remain untouched");

  const output = await readZip(result.bytes);
  const input = await readZip(original);
  assert.deepEqual(Object.keys(output.files).sort(), Object.keys(input.files).sort());

  const translatedDocument = await output.file("word/document.xml").async("string");
  const translatedHeader = await output.file("word/header1.xml").async("string");
  assert.deepEqual(textRuns(translatedDocument, "w:t").slice(0, 2), ["Bonjour ", "tout le monde"]);
  assert.match(translatedDocument, /<w:r><w:rPr><w:b\/><\/w:rPr><w:t[^>]*>Bonjour <\/w:t><\/w:r>/);
  assert.match(translatedDocument, /<w:r><w:rPr><w:i\/><\/w:rPr><w:t[^>]*>tout le monde<\/w:t><\/w:r>/);
  assert.equal(textRuns(translatedDocument, "w:t")[2], "Cellule");
  assert.equal(textRuns(translatedHeader, "w:t").join(""), "Entête");
  assert.match(translatedDocument, /<w:b\/>/);
  assert.match(translatedDocument, /<w:i\/>/);
  assert.match(translatedDocument, /w:val="Heading1"/);
  assert.match(translatedDocument, /<w:sectPr>/);
  assert.equal(await output.file("word/styles.xml").async("string"), stylesXml);
  assert.deepEqual(await output.file("word/media/image1.png").async("uint8array"), image);
  assert.equal(await output.file("word/_rels/document.xml.rels").async("string"),
    await input.file("word/_rels/document.xml.rels").async("string"));
});

test("EPUB translation keeps package resources and places stored mimetype first", async () => {
  const source = new JSZip();
  const chapter = '<?xml version="1.0" encoding="UTF-8"?>' +
    '<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Book title</title>' +
    '<style>.chapter { color: red; }</style></head><body>' +
    '<p>Привет <em>мир!</em></p><p><code>const value = 1;</code></p></body></html>';
  const css = "body { font-family: serif; }";
  const cover = new Uint8Array([9, 8, 7, 6, 5]);
  source.file("mimetype", "application/epub+zip", { compression: "STORE" });
  source.file("META-INF/container.xml", '<container><rootfile full-path="OEBPS/content.opf"/></container>');
  source.file("OEBPS/content.opf", '<package xmlns:dc="urn:dc"><metadata><dc:title>Book title</dc:title><dc:creator>Author Name</dc:creator><dc:language>en</dc:language><meta property="dcterms:modified">2026-12-11T00:00:00Z</meta></metadata></package>');
  source.file("OEBPS/chapter.xhtml", chapter);
  source.file("OEBPS/styles/book.css", css);
  source.file("OEBPS/images/cover.jpg", cover);
  source.file("OEBPS/nav.xhtml", '<html><body><nav><ol><li><a href="chapter.xhtml">Contents</a></li></ol></nav></body></html>');
  const original = await source.generateAsync({ type: "uint8array", compression: "DEFLATE" });
  const before = original.slice();

  const result = await translateEpubArchive(fileFrom(original, "book.epub"), async (items) => items.map((item) => ({
    "Book title": "Titre du livre",
    "Привет мир!": "Hello world!",
    "Привет ": "Hello ",
    "мир!": "world!",
    Contents: "Sommaire",
  })[item] ?? item));

  assert.equal(result.filename, "book.translated.epub");
  assert.equal(result.translatedBlocks, 4);
  assert.deepEqual(original, before, "the input bytes must remain untouched");

  const output = await readZip(result.bytes);
  const input = await readZip(original);
  assert.equal(Object.keys(output.files)[0], "mimetype");
  assert.deepEqual(Object.keys(output.files).sort(), Object.keys(input.files).sort());
  assert.equal((await output.file("mimetype").async("string")).trim(), "application/epub+zip");

  const translatedChapter = await output.file("OEBPS/chapter.xhtml").async("string");
  assert.match(translatedChapter, /<title>Titre du livre<\/title>/);
  assert.match(translatedChapter, /<p>Hello <em>world!<\/em><\/p>/);
  assert.match(translatedChapter, /Hello <em>world!<\/em>/);
  assert.match(translatedChapter, /<code>const value = 1;<\/code>/);
  assert.match(translatedChapter, /\.chapter \{ color: red; \}/);
  assert.equal(await output.file("OEBPS/styles/book.css").async("string"), css);
  assert.deepEqual(await output.file("OEBPS/images/cover.jpg").async("uint8array"), cover);
  assert.match(await output.file("OEBPS/nav.xhtml").async("string"), /Sommaire/);
  const translatedOpf = await output.file("OEBPS/content.opf").async("string");
  assert.match(translatedOpf, /<dc:title>Titre du livre<\/dc:title>/);
  assert.match(translatedOpf, /<dc:creator>Author Name<\/dc:creator>/);
  assert.match(translatedOpf, /<dc:language>en<\/dc:language>/);
  assert.match(translatedOpf, /2026-12-11T00:00:00Z/);
});

test("archive translation rejects incomplete provider output without changing the original", async () => {
  const source = new JSZip();
  source.file("word/document.xml", '<w:document><w:body><w:p><w:r><w:t>Text</w:t></w:r></w:p></w:body></w:document>');
  const original = await source.generateAsync({ type: "uint8array" });
  const before = original.slice();

  await assert.rejects(
    translateDocxArchive(fileFrom(original, "sample.docx"), async () => []),
    /неполный ответ/i,
  );
  assert.deepEqual(original, before);
});

test("DOCX archive translation refuses encrypted packages", async () => {
  const source = new JSZip();
  source.file("word/document.xml", '<w:document><w:body><w:p><w:r><w:t>Text</w:t></w:r></w:p></w:body></w:document>');
  source.file("EncryptedPackage", new Uint8Array([1, 2, 3]));
  const original = await source.generateAsync({ type: "uint8array" });
  await assert.rejects(
    translateDocxArchive(fileFrom(original, "locked.docx"), async (items) => items),
    /защищён паролем/i,
  );
});


test("stored-book adapter creates a separate translated copy and keeps the original record", async () => {
  const { translateStoredBookArchive } = await import("../src/lib/translation/stored-book-adapter.mjs");
  const source = new JSZip();
  source.file("word/document.xml", '<w:document><w:body><w:p><w:r><w:t>Hello</w:t></w:r></w:p></w:body></w:document>');
  const bytes = await source.generateAsync({ type: "uint8array" });
  const originalBlob = new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
  const originalRecord = {
    id: "original-book-id",
    title: "My book",
    author: "Author",
    fileFormat: "docx",
    content: "Hello",
    progress: 42,
    currentPage: 7,
    coverUrl: "https://example.test/cover.jpg",
  };
  const before = await originalBlob.arrayBuffer();

  const translated = await translateStoredBookArchive(
    originalRecord,
    originalBlob,
    "fr",
    async (items) => items.map((item) => item === "Hello" ? "Bonjour" : item),
  );

  assert.notEqual(translated.id, originalRecord.id);
  assert.equal(translated.title, "My book (fr)");
  assert.equal(translated.translationSourceId, originalRecord.id);
  assert.equal(translated.translationLanguage, "fr");
  assert.equal(translated.fileFormat, "docx");
  assert.equal(translated.progress, 0);
  assert.equal(translated.currentPage, 1);
  assert.equal(translated.content, undefined);
  assert.ok(translated.fileBlob instanceof Blob);
  assert.notEqual(translated.fileBlob, originalBlob);
  assert.deepEqual(await originalBlob.arrayBuffer(), before);
  assert.equal(originalRecord.title, "My book");
  assert.equal(originalRecord.progress, 42);
});


test("stored-book workflow connects archive preservation, recovery pipeline and LibreTranslate batches", async () => {
  const { translateStoredBookWithLibreTranslate } = await import("../src/lib/translation/stored-book-adapter.mjs");
  const source = new JSZip();
  source.file("word/document.xml", '<w:document><w:body><w:p><w:r><w:t>Привет</w:t></w:r></w:p></w:body></w:document>');
  const bytes = await source.generateAsync({ type: "uint8array" });
  const originalBlob = new Blob([bytes]);
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url: String(url), body: init.body ? JSON.parse(init.body) : null });
    if (String(url).endsWith("/languages")) {
      return new Response(JSON.stringify([
        { code: "ru", name: "Russian", targets: ["en"] },
        { code: "en", name: "English", targets: ["ru"] },
      ]), { status: 200 });
    }
    const q = JSON.parse(init.body).q;
    return new Response(JSON.stringify({ translatedText: q.map((item) => item === "Привет" ? "Hello" : item) }), { status: 200 });
  };
  const record = { id: "source-1", title: "Книга", author: "Автор", fileFormat: "docx", progress: 50 };

  const translated = await translateStoredBookWithLibreTranslate(
    record,
    originalBlob,
    "ru",
    "en",
    { baseUrl: "https://api.example.test", fetchImpl },
  );

  assert.equal(calls[0].url, "https://api.example.test/languages");
  assert.equal(calls[1].url, "https://api.example.test/translate");
  assert.deepEqual(calls[1].body.q, ["Привет"]);
  assert.equal(translated.translationLanguage, "en");
  assert.equal(translated.translationSourceId, "source-1");
  const outputZip = await readZip(new Uint8Array(await translated.fileBlob.arrayBuffer()));
  assert.match(await outputZip.file("word/document.xml").async("string"), />Hello</);
  assert.equal(record.progress, 50);
  assert.equal(record.title, "Книга");
});
